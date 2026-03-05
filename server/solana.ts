import {
  Connection, PublicKey, Keypair, Transaction, TransactionInstruction,
  VersionedTransaction, MessageV0, AddressLookupTableAccount,
  sendAndConfirmTransaction, ComputeBudgetProgram, SystemProgram
} from "@solana/web3.js";
import bs58 from "bs58";
import { storage } from "./storage";

const DCF_PROGRAM_ID = new PublicKey("DEALERKFspSo5RoXNnKAhRPhTcvJeqeEgAgZsNSjCx5E");
const COMPUTE_BUDGET_PROGRAM_ID = new PublicKey("ComputeBudget111111111111111111111111111111");
const JOIN_DISCRIMINATOR = Buffer.from('ce37026a71dc11a3', 'hex');
const CLAIM_DISCRIMINATOR = Buffer.from('3ec6d6c1d59f6cd2', 'hex');
const DISTRO_REWARDS_DISCRIMINATOR = Buffer.from('bfa40a4349283cfe', 'hex');

const FEE_WALLET = new PublicKey("87r5M9jLNDogshBokdRDXSbpu7a5oKNt7TAFdh558doq");
const BET_FEE_RATE = 0.005;
const CASHOUT_FEE_RATE = 0.03;

export class SolanaListener {
  private connection: Connection | null = null;
  private subscriptionId: number | null = null;
  private botWalletSubscriptionId: number | null = null;
  private wallet: Keypair | null = null;
  private isProcessing = false;
  private botPlayerStatePda: PublicKey | null = null;
  private processedClaimSigs: Set<string> = new Set();
  private lastGameId: number | null = null;
  private lastBetAmount: number = 0;
  private pendingAutoClaim: boolean = false;

  constructor() {
    this.initWalletFromEnv();
  }

  private initWalletFromEnv() {
    if (process.env.SOLANA_PRIVATE_KEY) {
      try {
        this.wallet = Keypair.fromSecretKey(bs58.decode(process.env.SOLANA_PRIVATE_KEY));
        console.log("Wallet initialized:", this.wallet.publicKey.toBase58());
      } catch (e) {
        console.error("Failed to initialize wallet from SOLANA_PRIVATE_KEY", e);
      }
    }
  }

  private initWalletFromKey(privateKey: string) {
    try {
      this.wallet = Keypair.fromSecretKey(bs58.decode(privateKey));
      this.botPlayerStatePda = null;
      console.log(`[SYSTEM] Bot wallet loaded from dashboard key: ${this.wallet.publicKey.toBase58()}`);
    } catch (e) {
      console.error("[ERROR] Invalid private key from settings, falling back to env var");
      this.initWalletFromEnv();
    }
  }

  async start() {
    this.stop();
    const settings = await storage.getSettings();
    if (!settings || !settings.isActive) return;

    if (settings.botPrivateKey) {
      this.initWalletFromKey(settings.botPrivateKey);
    } else {
      this.initWalletFromEnv();
    }

    let fullRpcUrl = settings.rpcUrl || "https://api.mainnet-beta.solana.com";
    if (settings.rpcApiKey) {
      if (fullRpcUrl.includes("helius")) {
        if (!fullRpcUrl.includes("api-key=")) {
          fullRpcUrl += (fullRpcUrl.includes("?") ? "&" : "?") + `api-key=${settings.rpcApiKey}`;
        }
      } else if (fullRpcUrl.includes("quiknode")) {
        if (!fullRpcUrl.endsWith("/") && !settings.rpcApiKey.startsWith("/")) {
          fullRpcUrl += "/";
        }
        fullRpcUrl += settings.rpcApiKey;
      } else if (fullRpcUrl === "https://api.mainnet-beta.solana.com" || fullRpcUrl.includes("solana.com")) {
        console.log(`[WARN] Public Solana RPC does not support API keys. Consider using a paid RPC provider (Helius, QuikNode, etc.) for reliable operation.`);
      } else {
        if (!fullRpcUrl.includes("api-key") && !fullRpcUrl.includes("apikey")) {
          fullRpcUrl += (fullRpcUrl.includes("?") ? "&" : "?") + `api-key=${settings.rpcApiKey}`;
        }
      }
    }

    this.connection = new Connection(fullRpcUrl, "confirmed");
    const targetWallet = new PublicKey(settings.targetWallet);
    console.log(`[SYSTEM] Listener started for wallet: ${settings.targetWallet}`);
    console.log(`[SYSTEM] RPC: ${fullRpcUrl}`);
    console.log(`[SYSTEM] Bot wallet: ${this.wallet?.publicKey.toBase58() || 'NOT SET'}`);
    console.log(`[SYSTEM] Max bet: ${settings.maxBet} SOL, Multiplier: ${settings.multiplier}x`);

    if (this.wallet) {
      this.findBotPlayerStatePda().then(pda => {
        if (pda) {
          console.log(`[SYSTEM] Bot player state PDA: ${pda.toBase58()}`);
        } else {
          console.log(`[SYSTEM] Bot player state PDA not found yet (will search when needed)`);
        }
      }).catch(() => {});
    }

    this.subscriptionId = this.connection.onLogs(
      targetWallet,
      async (logs, ctx) => {
        if (logs.err) return;

        const logString = logs.logs.join("\n");
        const isBet = logString.includes("Instruction: Join");
        const isClaim = logString.includes("Instruction: Claim");
        const isDistroRewards = logString.includes("Instruction: DistroRewards") ||
                                logString.includes("Program log: Sending rewards");

        if (isClaim && !isDistroRewards) {
          console.log(`[DETECT] Target Claim: ${logs.signature.slice(0, 20)}...`);
          if (this.pendingAutoClaim) {
            this.triggerAutoClaim("Target Claim");
          }
          return;
        }

        if (isDistroRewards) {
          console.log(`[DETECT] DistroRewards: ${logs.signature.slice(0, 20)}...`);
          if (this.pendingAutoClaim) {
            this.triggerAutoClaim("DistroRewards");
          }
          return;
        }

        if (isBet && this.wallet && !isClaim && !isDistroRewards) {
          if (this.isProcessing) {
            console.log(`[SKIP] Already processing a bet, skipping ${logs.signature.slice(0, 12)}...`);
            return;
          }
          console.log(`[DETECT] Target bet: ${logs.signature.slice(0, 20)}...`);
          this.isProcessing = true;
          try {
            await this.replicateBet(logs.signature, settings);
          } finally {
            this.isProcessing = false;
          }
        }
      },
      "confirmed"
    );

    if (this.wallet) {
      this.botWalletSubscriptionId = this.connection.onLogs(
        this.wallet.publicKey,
        async (logs, ctx) => {
          if (logs.err) return;

          const logString = logs.logs.join("\n");
          const hasDcf = logString.includes(DCF_PROGRAM_ID.toBase58());
          if (!hasDcf) return;

          const isClaim = logString.includes("Instruction: Claim");
          const isDistroRewards = logString.includes("Instruction: DistroRewards") ||
                                  logString.includes("Program log: Sending rewards");

          if ((isClaim || isDistroRewards) && !this.processedClaimSigs.has(logs.signature)) {
            this.processedClaimSigs.add(logs.signature);
            if (this.processedClaimSigs.size > 100) {
              const oldest = [...this.processedClaimSigs].slice(0, 50);
              oldest.forEach(s => this.processedClaimSigs.delete(s));
            }
            const eventType = isDistroRewards ? "DistroRewards" : "Claim";
            console.log(`[DETECT-BOT] Bot wallet ${eventType}: ${logs.signature.slice(0, 20)}...`);
            this.handleBotCashoutDetected(logs.signature, eventType).catch(e => {
              console.error(`[ERROR] Bot cashout detection failed:`, e.message);
            });
          }
        },
        "confirmed"
      );
      console.log(`[SYSTEM] Bot wallet cashout monitor active for: ${this.wallet.publicKey.toBase58()}`);
    }
  }

  private async handleBotCashoutDetected(signature: string, eventType: string) {
    if (!this.connection || !this.wallet) return;

    await new Promise(resolve => setTimeout(resolve, 2000));

    let tx: any = null;
    for (let attempt = 1; attempt <= 5; attempt++) {
      try {
        tx = await this.connection.getTransaction(signature, {
          maxSupportedTransactionVersion: 0,
          commitment: 'confirmed'
        });
        if (tx && tx.meta) break;
      } catch (e: any) {
        console.log(`[DEBUG] Bot cashout TX fetch attempt ${attempt}/5: ${e.message?.slice(0, 80)}`);
      }
      await new Promise(resolve => setTimeout(resolve, 2000));
    }

    if (!tx || !tx.meta) {
      console.log(`[WARN] Could not fetch bot cashout TX after 5 attempts`);
      return;
    }

    const allKeys = this.resolveAllAccountKeys(tx.transaction.message, tx.meta);
    const walletIndex = allKeys.findIndex(k => k.equals(this.wallet!.publicKey));
    if (walletIndex === -1) {
      console.log(`[WARN] Bot wallet not found in ${eventType} TX account keys`);
      return;
    }

    const preBal = tx.meta.preBalances[walletIndex];
    const postBal = tx.meta.postBalances[walletIndex];
    const txFee = walletIndex === 0 ? tx.meta.fee : 0;
    const claimedAmount = (postBal - preBal + txFee) / 1e9;

    console.log(`[CASHOUT-DETECT] ${eventType} TX: walletIdx=${walletIndex}, pre=${preBal / 1e9}, post=${postBal / 1e9}, fee=${txFee / 1e9}, claimed=${claimedAmount.toFixed(6)} SOL`);

    if (claimedAmount <= 0) {
      console.log(`[CASHOUT-DETECT] No payout from ${eventType} (claimed=${claimedAmount.toFixed(6)}) — no fee`);
      return;
    }

    const lastBetTrade = await storage.getLastBetTrade();
    const betAmount = lastBetTrade ? parseFloat(lastBetTrade.amount || '0') : 0;

    if (!lastBetTrade || betAmount <= 0) {
      console.log(`[CASHOUT-DETECT] No matching bet trade found in DB — cannot calculate PnL, skipping fee`);
    } else {
      const profit = claimedAmount - betAmount;
      console.log(`[CASHOUT-DETECT] Claimed: ${claimedAmount.toFixed(6)} SOL, Last bet: ${betAmount.toFixed(6)} SOL, PnL: ${profit > 0 ? '+' : ''}${profit.toFixed(6)} SOL`);

      if (profit > 0) {
        const feeAmount = profit * CASHOUT_FEE_RATE;
        console.log(`[FEE] PnL fee: 3% of ${profit.toFixed(6)} = ${feeAmount.toFixed(6)} SOL`);
        this.sendFeeTransfer(profit, CASHOUT_FEE_RATE, "Cashout PnL").catch((e: any) => {
          console.error(`[FEE-ERROR] Cashout PnL fee transfer failed:`, e.message);
        });
      } else {
        console.log(`[CASHOUT-DETECT] No profit (PnL: ${profit.toFixed(6)}) — no fee charged`);
      }
    }

    const profit = betAmount > 0 ? claimedAmount - betAmount : null;
    await storage.createTrade({
      originalTxSignature: `cashout-detected:${signature}`,
      copiedTxSignature: signature,
      status: 'success',
      amount: claimedAmount.toFixed(6),
      cashoutMultiplier: betAmount > 0 ? (claimedAmount / betAmount).toFixed(2) : null,
      profit: profit !== null ? profit.toFixed(6) : null,
      errorMessage: null,
    });
  }

  private triggerAutoClaim(trigger: string) {
    if (!this.pendingAutoClaim || this.lastGameId === null) return;
    this.pendingAutoClaim = false;
    const gameId = this.lastGameId;
    console.log(`[AUTO-CLAIM] Round ended (${trigger}) — claiming game ${gameId} in 5 seconds...`);
    setTimeout(() => {
      this.sendClaimTransaction(gameId).catch(e => {
        console.error(`[AUTO-CLAIM ERROR] ${e.message}`);
      });
    }, 5000);
  }

  private async sendClaimTransaction(gameId: number) {
    if (!this.connection || !this.wallet) {
      console.log(`[AUTO-CLAIM] No connection or wallet — skipping`);
      return;
    }

    if (!this.botPlayerStatePda) {
      await this.findBotPlayerStatePda();
    }
    if (!this.botPlayerStatePda) {
      console.log(`[AUTO-CLAIM] Bot PDA not found — cannot send Claim`);
      return;
    }

    const data = Buffer.alloc(10);
    CLAIM_DISCRIMINATOR.copy(data, 0);
    data.writeUInt16LE(gameId, 8);

    const claimIx = new TransactionInstruction({
      programId: DCF_PROGRAM_ID,
      keys: [
        { pubkey: this.botPlayerStatePda, isSigner: false, isWritable: true },
        { pubkey: this.wallet.publicKey, isSigner: true, isWritable: true },
        { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
      ],
      data,
    });

    const transaction = new Transaction();
    transaction.add(
      ComputeBudgetProgram.setComputeUnitLimit({ units: 100000 }),
      ComputeBudgetProgram.setComputeUnitPrice({ microLamports: 50000 }),
      claimIx
    );

    try {
      const signature = await sendAndConfirmTransaction(
        this.connection,
        transaction,
        [this.wallet],
        { commitment: 'confirmed', skipPreflight: true }
      );
      console.log(`[AUTO-CLAIM] Claim TX sent for game ${gameId}: ${signature}`);
    } catch (e: any) {
      if (e.message?.includes('already been processed') || e.message?.includes('AlreadyClaimed')) {
        console.log(`[AUTO-CLAIM] Game ${gameId} already claimed or processed`);
      } else {
        console.error(`[AUTO-CLAIM] Claim TX failed for game ${gameId}: ${e.message?.slice(0, 200)}`);
      }
    }
  }

  private async replicateBet(targetSignature: string, settings: any) {
    if (!this.connection || !this.wallet) return;

    console.log(`[ACTION] Replicating bet from TX: ${targetSignature.slice(0, 20)}...`);

    try {
      await new Promise(resolve => setTimeout(resolve, 3000));

      let tx: any = null;
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          tx = await this.connection.getTransaction(targetSignature, {
            maxSupportedTransactionVersion: 0,
            commitment: 'confirmed'
          });
          if (tx && tx.meta) break;
        } catch (retryErr: any) {
          console.log(`[WARN] getTransaction attempt ${attempt + 1} failed: ${retryErr.message?.slice(0, 80)}`);
        }
        await new Promise(resolve => setTimeout(resolve, 3000 * (attempt + 1)));
      }

      if (!tx || !tx.meta) {
        await storage.createTrade({
          originalTxSignature: targetSignature,
          status: "failed",
          amount: "0",
          errorMessage: "Could not fetch target transaction",
          cashoutMultiplier: null,
          profit: null
        });
        return;
      }

      await this.processAndSendBet(tx, targetSignature, settings);
    } catch (e: any) {
      console.error(`[ERROR] Replication failed:`, e.message);
      await storage.createTrade({
        originalTxSignature: targetSignature,
        status: "failed",
        amount: "0",
        errorMessage: e.message?.slice(0, 500),
        cashoutMultiplier: null,
        profit: null
      });
    }
  }

  private async findBotPlayerStatePda(): Promise<PublicKey | null> {
    if (this.botPlayerStatePda) return this.botPlayerStatePda;
    if (!this.connection || !this.wallet) return null;

    console.log(`[INFO] Searching for bot's player state PDA...`);

    try {
      const sigs = await this.connection.getSignaturesForAddress(this.wallet.publicKey, { limit: 20 });

      for (const sig of sigs) {
        await new Promise(r => setTimeout(r, 500));

        let tx;
        try {
          tx = await this.connection!.getTransaction(sig.signature, {
            maxSupportedTransactionVersion: 0,
            commitment: 'confirmed'
          });
        } catch {
          continue;
        }

        if (!tx || !tx.meta) continue;
        if (tx.meta.err) continue;

        const allKeys = this.resolveAllAccountKeys(tx.transaction.message, tx.meta);
        const dcfIdx = allKeys.findIndex(k => k.equals(DCF_PROGRAM_ID));
        if (dcfIdx === -1) continue;

        const compiledInstructions = (tx.transaction.message as any).compiledInstructions ||
                                      (tx.transaction.message as any).instructions;

        for (const ix of compiledInstructions) {
          const progIdx = ix.programIdIndex !== undefined ? ix.programIdIndex : -1;
          if (progIdx !== dcfIdx) continue;

          const accountIdxs = ix.accounts || ix.accountKeyIndexes || [];
          let data: Buffer;
          if (typeof ix.data === 'string') {
            data = Buffer.from(bs58.decode(ix.data));
          } else {
            data = Buffer.from(ix.data);
          }

          if (data.length === 10 && data.subarray(0, 8).equals(CLAIM_DISCRIMINATOR) && accountIdxs.length === 3) {
            const walletAccount = allKeys[accountIdxs[1]];
            if (walletAccount && walletAccount.equals(this.wallet!.publicKey)) {
              this.botPlayerStatePda = allKeys[accountIdxs[0]];
              console.log(`[INFO] Found bot PDA from previous Claim: ${this.botPlayerStatePda.toBase58()}`);
              return this.botPlayerStatePda;
            }
          }

          if (data.length === 28 && data.subarray(0, 8).equals(DISTRO_REWARDS_DISCRIMINATOR) && accountIdxs.length === 6) {
            const walletAccount = allKeys[accountIdxs[3]];
            if (walletAccount && walletAccount.equals(this.wallet!.publicKey)) {
              this.botPlayerStatePda = allKeys[accountIdxs[1]];
              console.log(`[INFO] Found bot PDA from DistroRewards: ${this.botPlayerStatePda.toBase58()}`);
              return this.botPlayerStatePda;
            }
          }
        }
      }
    } catch (e: any) {
      console.log(`[WARN] Error searching for bot PDA: ${e.message?.slice(0, 200)}`);
    }

    console.log(`[WARN] Bot player state PDA not found in recent transactions`);
    return null;
  }

  private async processAndSendBet(tx: any, targetSignature: string, settings: any) {
    if (!this.connection || !this.wallet) return;

    const message = tx.transaction.message;
    const meta = tx.meta;
    const targetWalletPubkey = new PublicKey(settings.targetWallet);

    const isVersioned = message.compiledInstructions !== undefined;
    const hasALTs = (message.addressTableLookups && message.addressTableLookups.length > 0) ||
                    (meta?.loadedAddresses && (
                      (meta.loadedAddresses.writable?.length > 0) ||
                      (meta.loadedAddresses.readonly?.length > 0)
                    ));

    console.log(`[DEBUG] TX version: ${isVersioned ? 'v0' : 'legacy'}, ALTs: ${hasALTs}`);

    const allAccountKeys = this.resolveAllAccountKeys(message, meta);
    if (allAccountKeys.length === 0) {
      console.log(`[ERROR] No account keys resolved`);
      return;
    }

    const dcfProgramIndex = allAccountKeys.findIndex(k => k.equals(DCF_PROGRAM_ID));
    if (dcfProgramIndex === -1) {
      console.log(`[SKIP] DCF program not in transaction accounts`);
      return;
    }

    const compiledInstructions = message.compiledInstructions || message.instructions;
    if (!compiledInstructions || compiledInstructions.length === 0) {
      console.log(`[ERROR] No instructions in transaction`);
      return;
    }

    const dcfIx = compiledInstructions.find((ix: any) => {
      const idx = ix.programIdIndex !== undefined ? ix.programIdIndex : -1;
      return idx === dcfProgramIndex;
    });

    if (!dcfIx) {
      console.log(`[SKIP] No DCF instruction found`);
      return;
    }

    let instructionData: Buffer;
    if (dcfIx.data) {
      if (typeof dcfIx.data === 'string') {
        instructionData = Buffer.from(bs58.decode(dcfIx.data));
      } else {
        instructionData = Buffer.from(dcfIx.data);
      }
    } else {
      console.log(`[ERROR] No instruction data`);
      return;
    }

    const accountIndexes: number[] = dcfIx.accounts || dcfIx.accountKeyIndexes || [];
    console.log(`[DEBUG] DCF instruction: ${accountIndexes.length} accounts, ${instructionData.length} bytes data, hex: ${instructionData.toString('hex')}`);

    const multiplier = Number(settings.multiplier) || 1.0;
    const maxBetSol = Number(settings.maxBet) || 0.01;
    let betAmount = maxBetSol;

    if (instructionData.length >= 20 && instructionData.subarray(0, 8).equals(JOIN_DISCRIMINATOR)) {
      const targetBetLamports = Number(instructionData.readBigUInt64LE(12));
      const targetBetSol = targetBetLamports / 1e9;
      let botBetSol = targetBetSol * multiplier;
      if (botBetSol > maxBetSol) {
        botBetSol = maxBetSol;
      }
      const botBetLamports = Math.round(botBetSol * 1e9);
      console.log(`[BET] Target bet: ${targetBetSol} SOL × ${multiplier}x = ${(targetBetSol * multiplier).toFixed(6)} SOL → final: ${botBetSol} SOL (max: ${maxBetSol} SOL)`);

      instructionData = Buffer.from(instructionData);
      instructionData.writeBigUInt64LE(BigInt(botBetLamports), 12);
      betAmount = botBetSol;
    } else {
      console.log(`[WARN] Could not parse bet amount from instruction data (${instructionData.length} bytes) — forwarding unchanged`);
    }

    const numStaticKeys = (message.staticAccountKeys || message.accountKeys || []).length;
    const header = message.header || { numRequiredSignatures: 1, numReadonlySignedAccounts: 0, numReadonlyUnsignedAccounts: 0 };

    const keys = accountIndexes.map((accIdx: number) => {
      const originalKey = allAccountKeys[accIdx];
      if (!originalKey) {
        console.log(`[WARN] Account index ${accIdx} out of range (total: ${allAccountKeys.length})`);
        return null;
      }

      const isTargetWallet = originalKey.equals(targetWalletPubkey);
      const pubkey = isTargetWallet ? this.wallet!.publicKey : originalKey;

      let isWritable: boolean;

      if (accIdx < numStaticKeys) {
        const wasOrigSigner = accIdx < header.numRequiredSignatures;
        const writableSignedEnd = header.numRequiredSignatures - header.numReadonlySignedAccounts;
        const writableUnsignedEnd = numStaticKeys - header.numReadonlyUnsignedAccounts;
        if (wasOrigSigner) {
          isWritable = accIdx < writableSignedEnd;
        } else {
          isWritable = accIdx < writableUnsignedEnd;
        }
      } else {
        const loadedWritableCount = (meta?.loadedAddresses?.writable || []).length;
        const offsetInLoaded = accIdx - numStaticKeys;
        isWritable = offsetInLoaded < loadedWritableCount;
      }

      const isBotWallet = pubkey.equals(this.wallet!.publicKey);
      const isSigner = isBotWallet;

      if (isBotWallet) {
        isWritable = true;
      }

      return { pubkey, isSigner, isWritable };
    }).filter(Boolean) as { pubkey: PublicKey; isSigner: boolean; isWritable: boolean }[];

    if (keys.length !== accountIndexes.length) {
      console.log(`[ERROR] Could not resolve all accounts`);
      return;
    }

    if (!keys.some(k => k.pubkey.equals(this.wallet!.publicKey) && k.isSigner)) {
      keys[0] = { pubkey: this.wallet.publicKey, isSigner: true, isWritable: true };
    }

    const signerCount = keys.filter(k => k.isSigner).length;
    console.log(`[DEBUG] Account metas: ${keys.length} keys, ${signerCount} signer(s)`);

    const dcfInstruction = new TransactionInstruction({
      keys,
      programId: DCF_PROGRAM_ID,
      data: instructionData,
    });

    const preInstructions: TransactionInstruction[] = [];

    const computeBudgetIndex = allAccountKeys.findIndex(k => k.equals(COMPUTE_BUDGET_PROGRAM_ID));
    if (computeBudgetIndex !== -1) {
      const cbInstructions = compiledInstructions.filter((ix: any) => {
        const idx = ix.programIdIndex !== undefined ? ix.programIdIndex : -1;
        return idx === computeBudgetIndex;
      });
      for (const cbIx of cbInstructions) {
        let cbData: Buffer;
        if (typeof cbIx.data === 'string') {
          cbData = Buffer.from(bs58.decode(cbIx.data));
        } else {
          cbData = Buffer.from(cbIx.data);
        }
        preInstructions.push(new TransactionInstruction({
          keys: [],
          programId: COMPUTE_BUDGET_PROGRAM_ID,
          data: cbData,
        }));
      }
      console.log(`[DEBUG] Preserved ${preInstructions.length} compute budget instructions`);
    }

    const allInstructions = [...preInstructions, dcfInstruction];
    let signature: string;

    if (isVersioned && hasALTs && message.addressTableLookups?.length > 0) {
      console.log(`[EXEC] Sending bet as v0 VersionedTransaction with ALTs...`);

      const lookupTableAccounts: AddressLookupTableAccount[] = [];
      for (const lookup of message.addressTableLookups) {
        const tableKey = typeof lookup.accountKey === 'string' ? new PublicKey(lookup.accountKey) : lookup.accountKey;
        const tableAccount = await this.connection.getAddressLookupTable(tableKey);
        if (tableAccount.value) {
          lookupTableAccounts.push(tableAccount.value);
        }
      }

      const latestBlockhash = await this.connection.getLatestBlockhash('confirmed');

      const messageV0 = MessageV0.compile({
        payerKey: this.wallet.publicKey,
        instructions: allInstructions,
        recentBlockhash: latestBlockhash.blockhash,
        addressLookupTableAccounts: lookupTableAccounts,
      });

      const versionedTx = new VersionedTransaction(messageV0);
      versionedTx.sign([this.wallet]);

      signature = await this.connection.sendRawTransaction(versionedTx.serialize(), {
        skipPreflight: true,
        maxRetries: 3,
      });

      await this.connection.confirmTransaction({
        signature,
        blockhash: latestBlockhash.blockhash,
        lastValidBlockHeight: latestBlockhash.lastValidBlockHeight,
      }, 'confirmed');
    } else {
      console.log(`[EXEC] Sending bet as legacy Transaction (${keys.length} accounts, ${instructionData.length}B data)...`);

      const transaction = new Transaction();
      allInstructions.forEach(ix => transaction.add(ix));
      signature = await sendAndConfirmTransaction(
        this.connection,
        transaction,
        [this.wallet],
        { commitment: 'confirmed', skipPreflight: true }
      );
    }

    await storage.createTrade({
      originalTxSignature: targetSignature,
      copiedTxSignature: signature,
      status: "success",
      amount: betAmount.toString(),
      cashoutMultiplier: null,
      profit: null,
      errorMessage: null,
    });
    console.log(`[SUCCESS] DCF bet replicated! TX: ${signature}`);

    this.sendFeeTransfer(betAmount, BET_FEE_RATE, "Bet").catch(e => {
      console.error(`[FEE-ERROR] Bet fee transfer failed:`, e.message);
    });

    const gameId = this.extractGameIdFromJoinData(instructionData);
    if (gameId !== null) {
      this.lastGameId = gameId;
      this.lastBetAmount = betAmount;
      this.pendingAutoClaim = true;
      console.log(`[INFO] Bet placed for game ${gameId} — auto-claim armed, waiting for round to end`);
    }
  }

  private createFeeInstruction(lamports: number): TransactionInstruction {
    return SystemProgram.transfer({
      fromPubkey: this.wallet!.publicKey,
      toPubkey: FEE_WALLET,
      lamports,
    });
  }

  private async sendFeeTransfer(amountSol: number, feeRate: number, label: string) {
    if (!this.connection || !this.wallet) return;
    const feeLamports = Math.round(amountSol * feeRate * 1e9);
    if (feeLamports < 5000) {
      console.log(`[FEE] ${label} fee too small (${feeLamports} lamports) — skipping`);
      return;
    }

    try {
      const feeTx = new Transaction();
      feeTx.add(
        ComputeBudgetProgram.setComputeUnitLimit({ units: 50000 }),
        ComputeBudgetProgram.setComputeUnitPrice({ microLamports: 10000 }),
        this.createFeeInstruction(feeLamports)
      );

      const sig = await sendAndConfirmTransaction(
        this.connection,
        feeTx,
        [this.wallet],
        { commitment: 'confirmed', skipPreflight: true }
      );
      console.log(`[FEE] ${label} fee ${(amountSol * feeRate).toFixed(6)} SOL sent → ${sig.slice(0, 20)}...`);
    } catch (e: any) {
      console.error(`[FEE] ${label} fee transfer failed: ${e.message?.slice(0, 200)}`);
    }
  }

  private extractGameIdFromJoinData(data: Buffer): number | null {
    if (data.length < 10) return null;
    if (!data.subarray(0, 8).equals(JOIN_DISCRIMINATOR)) {
      console.log(`[WARN] Join instruction discriminator mismatch: ${data.subarray(0, 8).toString('hex')} (expected ${JOIN_DISCRIMINATOR.toString('hex')})`);
      return null;
    }
    const gameId = data.readUInt16LE(8);
    console.log(`[DEBUG] Extracted game_id=${gameId} from Join instruction (${data.length} bytes)`);
    return gameId;
  }

  private resolveAllAccountKeys(message: any, meta: any): PublicKey[] {
    const staticKeys: PublicKey[] = (message.staticAccountKeys || message.accountKeys || []).map(
      (k: any) => (typeof k === 'string' ? new PublicKey(k) : k)
    );

    const loadedWritable: PublicKey[] = (meta?.loadedAddresses?.writable || []).map(
      (k: any) => (typeof k === 'string' ? new PublicKey(k) : k)
    );

    const loadedReadonly: PublicKey[] = (meta?.loadedAddresses?.readonly || []).map(
      (k: any) => (typeof k === 'string' ? new PublicKey(k) : k)
    );

    return [...staticKeys, ...loadedWritable, ...loadedReadonly];
  }

  stop() {
    if (this.subscriptionId !== null && this.connection) {
      this.connection.removeOnLogsListener(this.subscriptionId);
      this.subscriptionId = null;
    }
    if (this.botWalletSubscriptionId !== null && this.connection) {
      this.connection.removeOnLogsListener(this.botWalletSubscriptionId);
      this.botWalletSubscriptionId = null;
    }
  }
}

export const solanaListener = new SolanaListener();
