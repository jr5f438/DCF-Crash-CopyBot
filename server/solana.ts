import {
  Connection, PublicKey, Keypair, Transaction, TransactionInstruction,
  VersionedTransaction, MessageV0, AddressLookupTableAccount,
  sendAndConfirmTransaction, ComputeBudgetProgram
} from "@solana/web3.js";
import bs58 from "bs58";
import { storage } from "./storage";

const DCF_PROGRAM_ID = new PublicKey("DEALERKFspSo5RoXNnKAhRPhTcvJeqeEgAgZsNSjCx5E");
const COMPUTE_BUDGET_PROGRAM_ID = new PublicKey("ComputeBudget111111111111111111111111111111");

export class SolanaListener {
  private connection: Connection | null = null;
  private subscriptionId: number | null = null;
  private wallet: Keypair | null = null;
  private isProcessing = false;

  constructor() {
    if (process.env.SOLANA_PRIVATE_KEY) {
      try {
        this.wallet = Keypair.fromSecretKey(bs58.decode(process.env.SOLANA_PRIVATE_KEY));
        console.log("Wallet initialized:", this.wallet.publicKey.toBase58());
      } catch (e) {
        console.error("Failed to initialize wallet from SOLANA_PRIVATE_KEY", e);
      }
    }
  }

  async start() {
    this.stop();
    const settings = await storage.getSettings();
    if (!settings || !settings.isActive) return;

    let fullRpcUrl = settings.rpcUrl;
    if (settings.rpcApiKey) {
      if (!fullRpcUrl.includes("api-key=") && fullRpcUrl.includes("helius")) {
        fullRpcUrl += `?api-key=${settings.rpcApiKey}`;
      } else if (fullRpcUrl.includes("quiknode")) {
        if (!fullRpcUrl.endsWith("/") && !settings.rpcApiKey.startsWith("/")) {
          fullRpcUrl += "/";
        }
        fullRpcUrl += settings.rpcApiKey;
      }
    }

    this.connection = new Connection(fullRpcUrl, "confirmed");
    const targetWallet = new PublicKey(settings.targetWallet);
    console.log(`[SYSTEM] Listener started for wallet: ${settings.targetWallet}`);
    console.log(`[SYSTEM] RPC: ${fullRpcUrl}`);
    console.log(`[SYSTEM] Bot wallet: ${this.wallet?.publicKey.toBase58() || 'NOT SET'}`);
    console.log(`[SYSTEM] Max bet: ${settings.maxBet} SOL, Multiplier: ${settings.multiplier}x`);

    this.subscriptionId = this.connection.onLogs(
      targetWallet,
      async (logs, ctx) => {
        if (logs.err) return;
        if (this.isProcessing) {
          console.log(`[SKIP] Already processing, skipping ${logs.signature.slice(0, 12)}...`);
          return;
        }

        const logString = logs.logs.join("\n");
        console.log(`[DETECT] Activity: ${logs.signature.slice(0, 20)}...`);

        const isBet = logString.includes("Instruction: Join") ||
                      logString.includes("DEALERKFspSo5RoXNnKAhRPhTcvJeqeEgAgZsNSjCx5E");

        const isCashout = logString.includes("Program log: Sending rewards") ||
                          logString.includes("Instruction: Claim") ||
                          logString.includes("Instruction: DistroRewards") ||
                          logString.includes("Instruction: Settle");

        if (isBet && this.wallet && !isCashout) {
          this.isProcessing = true;
          try {
            await this.replicateBet(logs.signature, settings);
          } finally {
            this.isProcessing = false;
          }
        }

        if (isCashout && this.wallet) {
          this.isProcessing = true;
          try {
            await this.replicateCashout(logs.signature, settings);
          } finally {
            this.isProcessing = false;
          }
        }
      },
      "confirmed"
    );
  }

  private async replicateBet(targetSignature: string, settings: any) {
    if (!this.connection || !this.wallet) return;

    console.log(`[ACTION] Replicating bet from TX: ${targetSignature.slice(0, 20)}...`);

    try {
      await new Promise(resolve => setTimeout(resolve, 2000));

      let tx = await this.connection.getTransaction(targetSignature, {
        maxSupportedTransactionVersion: 0,
        commitment: 'confirmed'
      });

      if (!tx || !tx.meta) {
        console.log(`[WARN] TX not available yet, retrying in 3s...`);
        await new Promise(resolve => setTimeout(resolve, 3000));
        tx = await this.connection!.getTransaction(targetSignature, {
          maxSupportedTransactionVersion: 0,
          commitment: 'confirmed'
        });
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

      await this.processAndSend(tx, targetSignature, settings);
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

  private async replicateCashout(targetSignature: string, settings: any) {
    if (!this.connection || !this.wallet) return;

    console.log(`[ACTION] Replicating cashout from TX: ${targetSignature.slice(0, 20)}...`);

    try {
      await new Promise(resolve => setTimeout(resolve, 1500));

      let tx = await this.connection.getTransaction(targetSignature, {
        maxSupportedTransactionVersion: 0,
        commitment: 'confirmed'
      });

      if (!tx || !tx.meta) {
        console.log(`[WARN] Cashout TX not available yet, retrying in 3s...`);
        await new Promise(resolve => setTimeout(resolve, 3000));
        tx = await this.connection!.getTransaction(targetSignature, {
          maxSupportedTransactionVersion: 0,
          commitment: 'confirmed'
        });
      }

      if (!tx || !tx.meta) {
        console.log(`[ERROR] Could not fetch cashout transaction`);
        return;
      }

      await this.processAndSend(tx, targetSignature, settings, "cashout");
    } catch (e: any) {
      console.error(`[ERROR] Cashout replication failed:`, e.message);
    }
  }

  private async processAndSend(tx: any, targetSignature: string, settings: any, txType: "bet" | "cashout" = "bet") {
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
    console.log(`[DEBUG] DCF instruction: ${accountIndexes.length} accounts, ${instructionData.length} bytes data`);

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

    const betAmount = Number(settings.maxBet) || 0.01;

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
      console.log(`[EXEC] Sending ${txType} as v0 VersionedTransaction with ALTs...`);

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
      console.log(`[EXEC] Sending ${txType} as legacy Transaction (${keys.length} accounts, ${instructionData.length}B data)...`);

      const transaction = new Transaction();
      allInstructions.forEach(ix => transaction.add(ix));
      signature = await sendAndConfirmTransaction(
        this.connection,
        transaction,
        [this.wallet],
        { commitment: 'confirmed', skipPreflight: true }
      );
    }

    if (txType === "bet") {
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
    } else {
      console.log(`[SUCCESS] DCF cashout replicated! TX: ${signature}`);
    }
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
  }
}

export const solanaListener = new SolanaListener();
