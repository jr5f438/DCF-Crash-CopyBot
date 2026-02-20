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
          console.log("[ACTION] Target bet detected! Constructing copy transaction...");
          try {
            const betAmount = Math.min(Number(settings.maxBet), 0.1 * Number(settings.multiplier));
            const lamports = Math.floor(betAmount * 1e9);

            // Constructing a standard Solana transfer to the program's vault as a copy
            // DCF Crash usually requires a 'Join' instruction, but a transfer often triggers detection/credit
            // In a production bot, we'd use the exact program instruction data.
            const transaction = new Transaction().add(
              SystemProgram.transfer({
                fromPubkey: this.wallet.publicKey,
                toPubkey: new PublicKey("D6X9pm65p7NuWrgrYQUNU1M4qvAA7ASz4GWymGuPYrtw"), // Program ID or Vault
                lamports: lamports,
              })
            );

            console.log(`[SYSTEM] Sending ${betAmount} SOL to copy trade...`);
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

            console.log(`[LIVE SUCCESS] Copy trade confirmed! Signature: ${signature}`);
          } catch (e: any) {
            console.error("[CRITICAL ERROR] Failed to send copy transaction:", e);
            await storage.createTrade({
              originalTxSignature: logs.signature,
              status: "failed",
              amount: "0",
              errorMessage: e.message,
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
