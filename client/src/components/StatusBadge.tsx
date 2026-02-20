import { cn } from "@/lib/utils";

interface StatusBadgeProps {
  status: "active" | "inactive" | "success" | "failed" | "pending" | "completed";
  className?: string;
}

export function StatusBadge({ status, className }: StatusBadgeProps) {
  const styles: Record<string, string> = {
    active: "bg-primary/10 text-primary border-primary/50 shadow-[0_0_10px_-2px_rgba(0,255,128,0.4)]",
    success: "bg-primary/10 text-primary border-primary/50",
    completed: "bg-primary/10 text-primary border-primary/50",
    inactive: "bg-muted text-muted-foreground border-muted-foreground/30",
    failed: "bg-destructive/10 text-destructive border-destructive/50 shadow-[0_0_10px_-2px_rgba(255,0,0,0.4)]",
    pending: "bg-yellow-500/10 text-yellow-500 border-yellow-500/50 animate-pulse",
  };

  const labels: Record<string, string> = {
    active: "ONLINE",
    inactive: "OFFLINE",
    success: "SUCCESS",
    completed: "COPIED",
    failed: "FAILED",
    pending: "PENDING",
  };

  return (
    <span className={cn(
      "px-3 py-1 rounded text-xs font-bold tracking-wider uppercase border",
      styles[status],
      className
    )}>
      <span className="mr-1.5 inline-block w-1.5 h-1.5 rounded-full bg-current opacity-80" />
      {labels[status]}
    </span>
  );
}
