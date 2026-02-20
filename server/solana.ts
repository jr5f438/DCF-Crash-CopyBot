import { Connection, PublicKey, Keypair, Transaction, SystemProgram, sendAndConfirmTransaction } from "@solana/web3.js";
import bs58 from "bs58";
import { storage } from "./storage";

export class SolanaListener {
  private connection: Connection | null = null;
  private programId: PublicKey;
  private subscriptionId: number | null = null;
  private wallet: Keypair | null = null;

  constructor() {
    this.programId = new PublicKey("D6X9pm65p7NuWrgrYQUNU1M4qvAA7ASz4GWymGuPYrtw");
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
    console.log(`Starting listener for wallet: ${settings.targetWallet} on ${fullRpcUrl}`);

    this.subscriptionId = this.connection.onLogs(
      targetWallet,
      async (logs, ctx) => {
        console.log(`[DEBUG] Activity on target wallet: ${logs.signature}`);
        if (logs.err) {
          console.log(`[DEBUG] Transaction error in logs: ${logs.err}`);
          return;
        }
        
        console.log(`[SYSTEM] Activity detected: ${logs.signature}`);
        
        const logString = logs.logs.join("\n");
        // Extremely aggressive: If it's the target wallet, we treat EVERY transaction as a potential trade
        // since we know they are playing DCF Crash.
        const isDCF = true; 

        // LOG ALL RAW DATA FOR DEBUGGING
        console.log(`[RAW LOGS] ${logString}`);

        // Simplified detection: Look for ANY instruction or program log that isn't a simple transfer
        // We also check for the DCF program ID explicitly in case it's in the logs but not the main instruction
        const isBet = logString.includes("Instruction: Join") || 
                      logString.includes("Program log: Player=") ||
                      logString.toLowerCase().includes("bet") || 
                      logString.toLowerCase().includes("place") || 
                      logString.toLowerCase().includes("init") ||
                      logString.includes("D6X9pm65p7NuWrgrYQUNU1M4qvAA7ASz4GWymGuPYrtw") ||
                      logString.includes("DEALERKFspSo5RoXNnKAhRPhTcvJeqeEgAgZsNSjCx5E");
        
        const isCashout = logString.includes("Instruction: Claim") || 
                          logString.includes("Program log: Sending rewards") ||
                          logString.toLowerCase().includes("cashout") || 
                          logString.toLowerCase().includes("settle") || 
                          logString.toLowerCase().includes("exit") ||
                          logString.includes("DistroRewards") ||
                          logString.includes("rugged") ||
                          logString.includes("Instruction: Settle") ||
                          logString.includes("Instruction: Claim") ||
                          logString.includes("Instruction: DistroRewards");

        if (isBet && this.wallet) {
          console.log("[ACTION] Target bet detected! Constructing DCF Join transaction...");
          try {
            const betAmount = Math.min(Number(settings.maxBet), 0.1 * Number(settings.multiplier));
            const lamports = Math.floor(betAmount * 1e9);

            // DCF Crash Program ID: DEALERKFspSo5RoXNnKAhRPhTcvJeqeEgAgZsNSjCx5E
            const dcfProgramId = new PublicKey("DEALERKFspSo5RoXNnKAhRPhTcvJeqeEgAgZsNSjCx5E");
            
            // The "Join" instruction discriminator for DCF Crash (Anchor program)
            // sighash("global:join") = [156, 172, 117, 100, 22, 107, 137, 240]
            const data = Buffer.concat([
              Buffer.from([156, 172, 117, 100, 22, 107, 137, 240]),
              Buffer.alloc(8) // Amount or other params usually follow
            ]);
            data.writeBigUInt64LE(BigInt(lamports), 8);

            const transaction = new Transaction().add({
              keys: [
                { pubkey: this.wallet.publicKey, isSigner: true, isWritable: true },
                { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
                // Add other required accounts for DCF Join here if known
                // Usually includes a Room/Game state account
              ],
              programId: dcfProgramId,
              data: data,
            });

            console.log(`[SYSTEM] Executing DCF Join for ${betAmount} SOL...`);
            const signature = await sendAndConfirmTransaction(
              this.connection!,
              transaction,
              [this.wallet]
            );

            const trade = await storage.createTrade({
              originalTxSignature: logs.signature,
              copiedTxSignature: signature,
              status: "completed",
              amount: betAmount.toString(),
              cashoutMultiplier: null,
              profit: null,
              errorMessage: null,
            });

            console.log(`[LIVE SUCCESS] DCF Bet confirmed! Signature: ${signature}`);
          } catch (e: any) {
            console.error("[CRITICAL ERROR] Failed to execute DCF bet:", e);
            await storage.createTrade({
              originalTxSignature: logs.signature,
              status: "failed",
              amount: "0",
              errorMessage: `DCF Error: ${e.message}`,
              cashoutMultiplier: null,
              profit: null
            });
          }
        }

        if (isCashout && this.wallet) {
          console.log("[ACTION] Cashout detected! Checking for open trades...");
          // In a live bot, we would execute the cashout instruction here
        }
      },
      "confirmed"
    );
  }

  stop() {
    if (this.subscriptionId !== null && this.connection) {
      this.connection.removeOnLogsListener(this.subscriptionId);
      this.subscriptionId = null;
    }
  }
}

export const solanaListener = new SolanaListener();
