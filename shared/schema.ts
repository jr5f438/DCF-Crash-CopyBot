import { pgTable, text, serial, boolean, timestamp, numeric, integer } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";

export const settings = pgTable("settings", {
  id: serial("id").primaryKey(),
  targetWallet: text("target_wallet").notNull(),
  rpcUrl: text("rpc_url").notNull().default("https://api.mainnet-beta.solana.com"),
  rpcApiKey: text("rpc_api_key"),
  isActive: boolean("is_active").default(false),
  multiplier: numeric("multiplier").notNull().default("1.0"),
  maxBet: numeric("max_bet").notNull().default("1.0"),
  autoCashoutDelay: integer("auto_cashout_delay").notNull().default(5),
  botPrivateKey: text("bot_private_key"),
});

export const trades = pgTable("trades", {
  id: serial("id").primaryKey(),
  originalTxSignature: text("original_tx_signature").notNull(),
  copiedTxSignature: text("copied_tx_signature"),
  status: text("status").notNull(), // 'success', 'failed', 'pending'
  amount: numeric("amount").notNull(),
  cashoutMultiplier: numeric("cashout_multiplier"),
  profit: numeric("profit"),
  errorMessage: text("error_message"),
  createdAt: timestamp("created_at").defaultNow(),
});

export const insertSettingsSchema = createInsertSchema(settings).omit({ id: true });
export const insertTradeSchema = createInsertSchema(trades).omit({ id: true, createdAt: true });

export type Settings = typeof settings.$inferSelect;
export type InsertSettings = z.infer<typeof insertSettingsSchema>;
export type Trade = typeof trades.$inferSelect;
export type InsertTrade = z.infer<typeof insertTradeSchema>;
