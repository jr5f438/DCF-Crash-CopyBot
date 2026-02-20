import { useQuery, useMutation } from "@tanstack/react-query";
import { queryClient, apiRequest } from "@/lib/queryClient";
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
    refetchInterval: 5000,
  });

  const clearMutation = useMutation({
    mutationFn: async () => {
      await apiRequest("DELETE", "/api/trades");
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/trades"] });
      queryClient.invalidateQueries({ queryKey: ["/api/trades/stats"] });
    },
  });

  return {
    trades: query.data || [],
    isLoading: query.isLoading,
    error: query.error,
    clearTrades: clearMutation.mutate,
    isClearing: clearMutation.isPending,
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
