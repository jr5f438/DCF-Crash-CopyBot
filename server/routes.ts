import type { Express } from "express";
import { createServer, type Server } from "http";
import { storage } from "./storage";
import { api } from "@shared/routes";
import { z } from "zod";

import { solanaListener } from "./solana";

export async function registerRoutes(
  httpServer: Server,
  app: Express
): Promise<Server> {
  
  // Start the listener when the app starts
  solanaListener.start().catch(console.error);

  app.get(api.settings.get.path, async (req, res) => {
    const config = await storage.getSettings();
    if (!config) {
      // Return default config
      return res.json({
        id: 1,
        targetWallet: "8W76fpt2SVGqyCSmrEuBimz3BX4ozViNXViLxEbMNyg1",
        rpcUrl: "https://api.mainnet-beta.solana.com",
        rpcApiKey: null,
        isActive: false,
        multiplier: "1.0",
        maxBet: "1.0",
        autoCashoutDelay: 5,
      });
    }
    res.json(config);
  });

  app.post(api.settings.update.path, async (req, res) => {
    try {
      const input = api.settings.update.input.parse(req.body);
      const updated = await storage.updateSettings(input);
      
      // Restart listener with new settings
      solanaListener.start().catch(console.error);
      
      res.status(200).json(updated);
    } catch (err) {
      if (err instanceof z.ZodError) {
        return res.status(400).json({
          message: err.errors[0].message,
          field: err.errors[0].path.join('.'),
        });
      }
      console.error("Settings update error:", err);
      res.status(500).json({ message: "Internal server error" });
    }
  });

  app.get(api.trades.list.path, async (req, res) => {
    const allTrades = await storage.getTrades();
    res.json(allTrades);
  });

  app.get(api.trades.stats.path, async (req, res) => {
    const allTrades = await storage.getTrades();
    const successfulTrades = allTrades.filter(t => t.status === 'success' || t.status === 'completed').length;
    const totalProfit = allTrades.reduce((sum, t) => sum + (Number(t.profit) || 0), 0);
    
    const winRate = allTrades.length > 0 ? (successfulTrades / allTrades.length) * 100 : 0;
    res.json({
      totalTrades: allTrades.length,
      successfulTrades,
      totalProfit: totalProfit.toFixed(2),
      winRate,
    });
  });

  app.delete("/api/trades", async (req, res) => {
    await storage.clearTrades();
    res.json({ message: "Trade history cleared" });
  });

  return httpServer;
}
