import { db } from "./db";
import { settings, trades, type Settings, type InsertSettings, type Trade, type InsertTrade } from "@shared/schema";
import { eq, desc, notLike } from "drizzle-orm";

export interface IStorage {
  getSettings(): Promise<Settings | undefined>;
  updateSettings(update: InsertSettings): Promise<Settings>;
  getTrades(): Promise<Trade[]>;
  createTrade(trade: InsertTrade): Promise<Trade>;
  clearTrades(): Promise<void>;
  getLastBetTrade(): Promise<Trade | undefined>;
}

export class DatabaseStorage implements IStorage {
  async getSettings(): Promise<Settings | undefined> {
    const [setting] = await db.select().from(settings).limit(1);
    return setting;
  }

  async updateSettings(update: InsertSettings): Promise<Settings> {
    const existing = await this.getSettings();
    if (existing) {
      const [updated] = await db.update(settings).set(update).where(eq(settings.id, existing.id)).returning();
      return updated;
    } else {
      const [created] = await db.insert(settings).values(update).returning();
      return created;
    }
  }

  async getTrades(): Promise<Trade[]> {
    return await db.select().from(trades).orderBy(desc(trades.createdAt));
  }

  async createTrade(trade: InsertTrade): Promise<Trade> {
    const [created] = await db.insert(trades).values(trade).returning();
    return created;
  }

  async clearTrades(): Promise<void> {
    await db.delete(trades);
  }

  async getLastBetTrade(): Promise<Trade | undefined> {
    const [trade] = await db.select().from(trades)
      .where(notLike(trades.originalTxSignature, 'cashout%'))
      .orderBy(desc(trades.createdAt))
      .limit(1);
    return trade;
  }
}

export const storage = new DatabaseStorage();
