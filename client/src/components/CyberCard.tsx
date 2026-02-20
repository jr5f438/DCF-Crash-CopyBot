import { cn } from "@/lib/utils";
import { motion } from "framer-motion";

interface CyberCardProps extends React.HTMLAttributes<HTMLDivElement> {
  children: React.ReactNode;
  glowColor?: "green" | "pink" | "blue" | "none";
}

export function CyberCard({ children, className, glowColor = "none", ...props }: CyberCardProps) {
  const glowClasses = {
    green: "shadow-[0_0_15px_-3px_rgba(0,255,128,0.3)] border-primary/40",
    pink: "shadow-[0_0_15px_-3px_rgba(255,0,128,0.3)] border-accent/40",
    blue: "shadow-[0_0_15px_-3px_rgba(0,200,255,0.3)] border-blue-500/40",
    none: "border-primary/20"
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4 }}
      className={cn(
        "bg-card/90 backdrop-blur-xl rounded-lg p-6 relative overflow-hidden border transition-all duration-300",
        glowClasses[glowColor],
        className
      )}
      {...props}
    >
      <div className="absolute top-0 left-0 w-1 h-full bg-gradient-to-b from-transparent via-primary/50 to-transparent opacity-50" />
      
      {/* Corner accents */}
      <div className="absolute top-0 right-0 w-4 h-4 border-t-2 border-r-2 border-primary/30 rounded-tr-sm" />
      <div className="absolute bottom-0 left-0 w-4 h-4 border-b-2 border-l-2 border-primary/30 rounded-bl-sm" />
      
      {children}
    </motion.div>
  );
}
