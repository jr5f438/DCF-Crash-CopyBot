import { Connection, PublicKey } from "@solana/web3.js";
import { storage } from "./storage";

export class SolanaListener {
  private connection: Connection;
  private programId: PublicKey;
  private subscriptionId: number | null = null;

  constructor(rpcUrl: string) {
    this.connection = new Connection(rpcUrl, "confirmed");
    this.programId = new PublicKey("D6X9pm65p7NuWrgrYQUNU1M4qvAA7ASz4GWymGuPYrtw");
  }

  async start() {
    const settings = await storage.getSettings();
    if (!settings || !settings.isActive) return;

    const targetWallet = new PublicKey(settings.targetWallet);
    console.log(`Starting listener for wallet: ${settings.targetWallet}`);

    this.subscriptionId = this.connection.onLogs(
      targetWallet,
      async (logs, ctx) => {
        // Filter for Degen Coin Flip program interactions
        if (logs.err) return;
        
        const isDCF = logs.logs.some(log => log.includes(this.programId.toBase58()));
        if (!isDCF) return;

        console.log(`New activity detected for target wallet: ${logs.signature}`);

        // Logic to parse logs for "Bet" or "Cashout"
        const isBet = logs.logs.some(log => log.includes("Instruction: PlaceBet") || log.includes("Bet"));
        const isCashout = logs.logs.some(log => log.includes("Instruction: Cashout") || log.includes("Claim"));

        if (isBet) {
          console.log("Bet detected! Copying...");
          // In a real app, fetch transaction details and execute identical bet
          await storage.createTrade({
            originalTxSignature: logs.signature,
            status: "pending",
            amount: "0.1", // Placeholder
            cashoutMultiplier: null,
            profit: null,
            errorMessage: null,
          });
        }

        if (isCashout) {
          console.log("Cashout detected! Copying...");
          // Logic to find the corresponding pending trade and execute cashout
        }
      },
      "confirmed"
    );
  }

  stop() {
    if (this.subscriptionId !== null) {
      this.connection.removeOnLogsListener(this.subscriptionId);
      this.subscriptionId = null;
    }
  }
}

export const solanaListener = new SolanaListener("https://api.mainnet-beta.solana.com");
