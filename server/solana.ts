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
        
        const isDCF = logs.logs.some(log => log.includes(this.programId.toBase58()));
        if (!isDCF) {
          console.log(`[DEBUG] Not a DCF transaction. Logs: ${logs.logs.slice(0, 3).join(", ")}...`);
          return;
        }

        console.log(`[SYSTEM] DCF activity detected: ${logs.signature}`);

        const isBet = logs.logs.some(log => 
          log.includes("Instruction: PlaceBet") || 
          log.includes("Bet") || 
          log.toLowerCase().includes("bet") || 
          log.includes("Instruction: Initialize") ||
          log.includes("Instruction: Place")
        );
        
        const isCashout = logs.logs.some(log => 
          log.includes("Instruction: Cashout") || 
          log.includes("Claim") || 
          log.toLowerCase().includes("cashout") || 
          log.includes("Instruction: Settle") ||
          log.includes("Instruction: Claim")
        );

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
          console.log("[ACTION] Cashout detected! Attempting exit...");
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
