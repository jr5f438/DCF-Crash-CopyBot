import { useQuery } from "@tanstack/react-query";
import type { Trade } from "@shared/schema";

export interface TradeStats {
  totalTrades: number;
  successfulTrades: number;
  totalProfit: string;
  winRate: number;
}

export function useTrades() {
  const query = useQuery<Trade[]>({
    queryKey: ["/api/trades"],
    refetchInterval: 5000, // Poll every 5s
  });

  return {
    trades: query.data || [],
    isLoading: query.isLoading,
    error: query.error,
  };
}

export function useTradeStats() {
  const query = useQuery<TradeStats>({
    queryKey: ["/api/trades/stats"],
    refetchInterval: 5000,
  });

  return {
    stats: query.data || { totalTrades: 0, successfulTrades: 0, totalProfit: "0", winRate: 0 },
    isLoading: query.isLoading,
  };
}
