import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import type { InsertSettings, Settings } from "@shared/schema";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";

export function useSettings() {
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const query = useQuery<Settings>({
    queryKey: ["/api/settings"],
  });

  const updateMutation = useMutation({
    mutationFn: async (settings: Partial<InsertSettings>) => {
      const res = await apiRequest("POST", "/api/settings", settings);
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/settings"] });
      toast({
        title: "System Update",
        description: "Bot configuration updated successfully.",
        variant: "default",
        className: "border-primary text-primary-foreground bg-primary",
      });
    },
    onError: (error) => {
      toast({
        title: "Update Failed",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  const toggleActiveMutation = useMutation({
    mutationFn: async (isActive: boolean) => {
      // Ensure we send the required fields even for a toggle
      const currentSettings = query.data;
      const res = await apiRequest("POST", "/api/settings", { 
        ...currentSettings,
        isActive 
      });
      return res.json();
    },
    onSuccess: (_, isActive) => {
      queryClient.invalidateQueries({ queryKey: ["/api/settings"] });
      toast({
        title: isActive ? "SYSTEM ONLINE" : "SYSTEM OFFLINE",
        description: isActive ? "Bot is now scanning for target transactions." : "Bot operation suspended.",
        className: isActive 
          ? "border-primary text-primary bg-background border-2" 
          : "border-destructive text-destructive bg-background border-2",
      });
    },
  });

  return {
    settings: query.data,
    isLoading: query.isLoading,
    updateSettings: updateMutation.mutate,
    isUpdating: updateMutation.isPending,
    toggleActive: toggleActiveMutation.mutate,
    isToggling: toggleActiveMutation.isPending,
  };
}
