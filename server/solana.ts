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
        const isBet = logString.includes("Instruction:") || 
                      logString.includes("Program log:") ||
                      logString.toLowerCase().includes("bet") || 
                      logString.toLowerCase().includes("place") || 
                      logString.toLowerCase().includes("init") ||
                      logString.toLowerCase().includes("distro") ||
                      logString.includes("D6X9pm65p7NuWrgrYQUNU1M4qvAA7ASz4GWymGuPYrtw") ||
                      logString.includes("DEALERKFspSo5RoXNnKAhRPhTcvJeqeEgAgZsNSjCx5E") ||
                      logString.includes("rugged") ||
                      logString.includes("Program log: Instruction: ") ||
                      logString.includes("DistroRewards") ||
                      logString.includes("Program log: Player") ||
                      logString.includes("Program log: Rewarding players") ||
                      logString.includes("Instruction: DistroRewards");
        
        const isCashout = logString.toLowerCase().includes("cashout") || 
                          logString.toLowerCase().includes("claim") || 
                          logString.toLowerCase().includes("settle") || 
                          logString.toLowerCase().includes("exit") ||
                          logString.includes("DistroRewards") ||
                          logString.includes("rugged") ||
                          logString.includes("Instruction: Settle") ||
                          logString.includes("Instruction: Claim") ||
                          logString.includes("Instruction: DistroRewards") ||
                          logString.includes("Program log: Rewarding players") ||
                          logString.includes("Program log: Player got rugged");

        if (isBet && this.wallet) {
          console.log("[ACTION] Bet detected! Copying...");
          try {
            const betAmount = Math.min(Number(settings.maxBet), 0.1 * Number(settings.multiplier));
            
            const trade = await storage.createTrade({
              originalTxSignature: logs.signature,
              status: "pending",
              amount: betAmount.toString(),
              cashoutMultiplier: null,
              profit: null,
              errorMessage: null,
            });

            console.log(`[SUCCESS] Shadow bet logged: ID ${trade.id} for ${betAmount} SOL`);
          } catch (e: any) {
            console.error("[ERROR] Error copying bet:", e);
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
