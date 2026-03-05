import { useState, useEffect } from "react";
import { useSettings } from "@/hooks/use-settings";
import { useTrades, useTradeStats } from "@/hooks/use-trades";
import { CyberCard } from "@/components/CyberCard";
import { StatusBadge } from "@/components/StatusBadge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { 
  Activity, 
  Settings as SettingsIcon, 
  TrendingUp, 
  TrendingDown, 
  DollarSign, 
  Power,
  Copy,
  ExternalLink,
  RefreshCw,
  Wallet,
  Zap,
  Info
} from "lucide-react";
import { format } from "date-fns";
import { motion, AnimatePresence } from "framer-motion";
import { useToast } from "@/hooks/use-toast";
import { WalletDisplay } from "@/components/WalletDisplay";

export default function Dashboard() {
  const { settings, updateSettings, toggleActive, isUpdating, isToggling } = useSettings();
  const { trades, isLoading: tradesLoading, clearTrades, isClearing } = useTrades();
  const { stats } = useTradeStats();
  const { toast } = useToast();

  const [targetWallet, setTargetWallet] = useState("");
  const [rpcUrl, setRpcUrl] = useState("");
  const [rpcApiKey, setRpcApiKey] = useState("");
  const [multiplier, setMultiplier] = useState("1.0");
  const [maxBet, setMaxBet] = useState("1.0");
  const [botPrivateKey, setBotPrivateKey] = useState("");

  useEffect(() => {
    if (settings) {
      setTargetWallet(settings.targetWallet || "");
      setRpcUrl(settings.rpcUrl || "");
      setRpcApiKey(settings.rpcApiKey || "");
      setMultiplier(settings.multiplier || "1.0");
      setMaxBet(settings.maxBet || "1.0");
    }
  }, [settings]);

  const handleSaveSettings = () => {
    const update: any = {
      targetWallet,
      rpcUrl: rpcUrl || "https://api.mainnet-beta.solana.com",
      rpcApiKey,
      multiplier,
      maxBet,
    };
    if (botPrivateKey) {
      update.botPrivateKey = botPrivateKey;
    }
    updateSettings(update);
    setBotPrivateKey("");
  };

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text);
    toast({
      description: "Copied to clipboard",
      duration: 2000,
    });
  };

  return (
    <div className="min-h-screen bg-[url('/bg-grid.svg')] bg-fixed p-4 md:p-8 space-y-8 pb-20">
      {/* Header */}
      <header className="max-w-7xl mx-auto flex flex-col md:flex-row justify-between items-start md:items-center gap-6">
        <div>
          <h1 className="text-4xl md:text-5xl font-black tracking-tighter text-transparent bg-clip-text bg-gradient-to-r from-primary via-white to-secondary animate-pulse">
            DEGEN COPYBOT
          </h1>
          <p className="text-muted-foreground font-mono mt-1 flex items-center gap-2">
            <span className="w-2 h-2 bg-primary rounded-full animate-ping" />
            SOLANA MAINNET DETECTED
          </p>
        </div>

        <div className="flex items-center gap-4">
          <WalletDisplay />
          <div className="hidden md:flex flex-col items-end mr-4">
            <span className="text-xs text-muted-foreground uppercase tracking-widest">System Status</span>
            <span className={`font-mono font-bold ${settings?.isActive ? 'text-primary' : 'text-muted-foreground'}`}>
              {settings?.isActive ? 'OPERATIONAL' : 'STANDBY'}
            </span>
          </div>
          
          <Button
            size="lg"
            variant={settings?.isActive ? "destructive" : "default"}
            className={`
              relative overflow-hidden transition-all duration-300 border-2 font-display tracking-widest
              ${settings?.isActive 
                ? 'bg-transparent text-destructive border-destructive hover:bg-destructive/10' 
                : 'bg-primary text-primary-foreground border-primary hover:bg-primary/90 hover:shadow-[0_0_20px_rgba(0,255,128,0.5)]'
              }
            `}
            onClick={() => toggleActive(!settings?.isActive)}
            disabled={isToggling}
          >
            <Power className="mr-2 h-5 w-5" />
            {settings?.isActive ? 'TERMINATE' : 'INITIALIZE'}
          </Button>
        </div>
      </header>

      {/* Stats Grid */}
      <div className="max-w-7xl mx-auto grid grid-cols-1 md:grid-cols-3 gap-6">
        <CyberCard glowColor="blue">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-muted-foreground text-xs uppercase tracking-widest font-bold">Total Trades</p>
              <h3 className="text-3xl font-bold mt-2 font-mono">{stats.totalTrades}</h3>
            </div>
            <div className="p-3 rounded-lg bg-blue-500/10 border border-blue-500/30">
              <Activity className="h-6 w-6 text-blue-400" />
            </div>
          </div>
          <div className="mt-4 h-1 w-full bg-muted rounded-full overflow-hidden">
            <div className="h-full bg-blue-500 w-full animate-pulse" />
          </div>
        </CyberCard>

        <CyberCard glowColor="green">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-muted-foreground text-xs uppercase tracking-widest font-bold">Success Rate</p>
              <h3 className="text-3xl font-bold mt-2 font-mono flex items-end gap-2">
                {Math.round(stats.winRate)}%
                <span className="text-sm text-primary mb-1">WIN</span>
              </h3>
            </div>
            <div className="p-3 rounded-lg bg-primary/10 border border-primary/30">
              <TrendingUp className="h-6 w-6 text-primary" />
            </div>
          </div>
          <div className="mt-4 h-1 w-full bg-muted rounded-full overflow-hidden">
            <div className="h-full bg-primary" style={{ width: `${stats.winRate}%` }} />
          </div>
        </CyberCard>

        <CyberCard glowColor={Number(stats.totalProfit) >= 0 ? "green" : "pink"}>
          <div className="flex items-start justify-between">
            <div>
              <p className="text-muted-foreground text-xs uppercase tracking-widest font-bold">Net Profit (SOL)</p>
              <h3 className={`text-3xl font-bold mt-2 font-mono ${Number(stats.totalProfit) >= 0 ? 'text-primary' : 'text-accent'}`}>
                {Number(stats.totalProfit) > 0 ? '+' : ''}{Number(stats.totalProfit).toFixed(4)}
              </h3>
            </div>
            <div className={`p-3 rounded-lg border ${Number(stats.totalProfit) >= 0 ? 'bg-primary/10 border-primary/30' : 'bg-accent/10 border-accent/30'}`}>
              <DollarSign className={`h-6 w-6 ${Number(stats.totalProfit) >= 0 ? 'text-primary' : 'text-accent'}`} />
            </div>
          </div>
          <div className="mt-4 flex items-center gap-2 text-xs text-muted-foreground font-mono">
            <Wallet className="w-3 h-3" />
            <span>Last 24h Performance</span>
          </div>
        </CyberCard>
      </div>

      <div className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-3 gap-8">
        {/* Settings Panel */}
        <div className="lg:col-span-1 space-y-6">
          <CyberCard>
            <div className="flex items-center gap-2 mb-6 text-primary">
              <SettingsIcon className="w-5 h-5" />
              <h2 className="text-lg font-bold uppercase tracking-wider">Configuration</h2>
            </div>
            
            <div className="space-y-6">
              <div className="space-y-2">
                <Label htmlFor="target" className="text-xs font-mono uppercase text-muted-foreground">Target Wallet Address</Label>
                <div className="relative">
                  <Input 
                    id="target" 
                    value={targetWallet}
                    onChange={(e) => setTargetWallet(e.target.value)}
                    className="cyber-input font-mono text-xs pr-10"
                    placeholder="Enter SOL address..."
                  />
                  <Wallet className="absolute right-3 top-2.5 w-4 h-4 text-muted-foreground opacity-50" />
                </div>
              </div>

              <div className="space-y-2">
                <Label htmlFor="rpcUrl" className="text-xs font-mono uppercase text-muted-foreground">RPC URL</Label>
                <div className="relative">
                  <Input 
                    id="rpcUrl" 
                    value={rpcUrl}
                    onChange={(e) => setRpcUrl(e.target.value)}
                    className="cyber-input font-mono text-xs pr-10"
                    placeholder="https://api.mainnet-beta.solana.com"
                    data-testid="input-rpc-url"
                  />
                  <Zap className="absolute right-3 top-2.5 w-4 h-4 text-muted-foreground opacity-50" />
                </div>
                <p className="text-xs text-muted-foreground/60">Defaults to public Solana RPC if left empty</p>
              </div>

              <div className="space-y-2">
                <Label htmlFor="rpcKey" className="text-xs font-mono uppercase text-muted-foreground">RPC API Key (Optional)</Label>
                <div className="relative">
                  <Input 
                    id="rpcKey" 
                    type="password"
                    value={rpcApiKey}
                    onChange={(e) => setRpcApiKey(e.target.value)}
                    className="cyber-input font-mono text-xs pr-10"
                    placeholder="Enter Helius/QuickNode API key..."
                    data-testid="input-rpc-api-key"
                  />
                  <Zap className="absolute right-3 top-2.5 w-4 h-4 text-muted-foreground opacity-50" />
                </div>
              </div>

              <div className="space-y-2">
                <Label htmlFor="botKey" className="text-xs font-mono uppercase text-muted-foreground">Bot Trading Wallet (Private Key)</Label>
                <div className="relative">
                  <Input 
                    id="botKey" 
                    type="password"
                    value={botPrivateKey}
                    onChange={(e) => setBotPrivateKey(e.target.value)}
                    className="cyber-input font-mono text-xs pr-10"
                    placeholder={(settings as any)?.hasBotPrivateKey ? "••••••••  (key saved — enter new to replace)" : "Base58 encoded private key..."}
                    data-testid="input-bot-private-key"
                  />
                  <Wallet className="absolute right-3 top-2.5 w-4 h-4 text-muted-foreground opacity-50" />
                </div>
                <p className="text-[10px] text-muted-foreground/70 font-mono">
                  {(settings as any)?.hasBotPrivateKey
                    ? "Trading key is set. Enter a new key to replace it, or leave blank to keep current."
                    : "Paste a base58-encoded Solana private key. The bot will trade from this wallet. Falls back to server env key if empty."}
                </p>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="multiplier" className="text-xs font-mono uppercase text-muted-foreground">Copy Multiplier</Label>
                  <div className="relative">
                    <Input 
                      id="multiplier" 
                      type="number"
                      step="0.1"
                      value={multiplier}
                      onChange={(e) => setMultiplier(e.target.value)}
                      className="cyber-input font-mono"
                      data-testid="input-multiplier"
                    />
                    <span className="absolute right-3 top-2.5 text-xs text-muted-foreground">x</span>
                  </div>
                </div>
                
                <div className="space-y-2">
                  <Label htmlFor="maxBet" className="text-xs font-mono uppercase text-muted-foreground">Max Bet (SOL)</Label>
                  <div className="relative">
                    <Input 
                      id="maxBet" 
                      type="number"
                      step="0.1"
                      value={maxBet}
                      onChange={(e) => setMaxBet(e.target.value)}
                      className="cyber-input font-mono"
                      data-testid="input-max-bet"
                    />
                    <span className="absolute right-3 top-2.5 text-xs text-muted-foreground">SOL</span>
                  </div>
                </div>
              </div>


              <div className="pt-4 border-t border-primary/10">
                <Button 
                  onClick={handleSaveSettings} 
                  disabled={isUpdating}
                  className="w-full bg-primary/10 hover:bg-primary/20 text-primary border border-primary/50 font-display tracking-wider"
                >
                  {isUpdating ? <RefreshCw className="w-4 h-4 animate-spin mr-2" /> : <Zap className="w-4 h-4 mr-2" />}
                  {isUpdating ? 'SYNCING...' : 'UPDATE CONFIG'}
                </Button>
              </div>
            </div>
          </CyberCard>

          <div className="mt-4 rounded-lg border border-primary/20 bg-primary/5 p-4" data-testid="fee-info-section">
            <div className="flex items-center gap-2 text-primary/80 mb-2">
              <Info className="w-4 h-4" />
              <span className="text-sm font-display uppercase tracking-wider">Fee Structure</span>
            </div>
            <div className="space-y-1.5 text-sm text-muted-foreground">
              <div className="flex justify-between" data-testid="fee-bet">
                <span>Bet Fee</span>
                <span className="text-primary/70 font-medium">0.5%</span>
              </div>
              <div className="flex justify-between" data-testid="fee-profit">
                <span>Performance Fee (on profits)</span>
                <span className="text-primary/70 font-medium">3%</span>
              </div>
            </div>
            <p className="text-xs text-muted-foreground/60 mt-2">
              Bet fee applied on each copied trade. Performance fee only charged on profitable cashouts.
            </p>
          </div>
        </div>

        {/* Live Trades Feed */}
        <div className="lg:col-span-2">
          <CyberCard className="min-h-[500px]">
            <div className="flex items-center justify-between mb-6">
              <div className="flex items-center gap-2 text-primary">
                <Activity className="w-5 h-5" />
                <h2 className="text-lg font-bold uppercase tracking-wider">Live Transaction Feed</h2>
              </div>
              <div className="flex items-center gap-3">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => clearTrades()}
                  disabled={isClearing || trades.length === 0}
                  className="text-xs text-muted-foreground hover:text-destructive font-mono"
                  data-testid="button-clear-trades"
                >
                  CLEAR
                </Button>
                <div className="flex items-center gap-2 text-xs text-muted-foreground font-mono">
                  <span className="w-2 h-2 rounded-full bg-primary animate-pulse" />
                  LIVE
                </div>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-primary/20 text-xs text-muted-foreground uppercase font-mono">
                    <th className="py-3 px-4 font-normal">Time</th>
                    <th className="py-3 px-4 font-normal">Status</th>
                    <th className="py-3 px-4 font-normal text-right">Amount</th>
                    <th className="py-3 px-4 font-normal text-right">Mult</th>
                    <th className="py-3 px-4 font-normal text-right">P/L</th>
                    <th className="py-3 px-4 font-normal text-center">TX</th>
                  </tr>
                </thead>
                <tbody className="font-mono text-sm">
                  {tradesLoading ? (
                    <tr>
                      <td colSpan={6} className="py-12 text-center text-muted-foreground">
                        <RefreshCw className="w-6 h-6 animate-spin mx-auto mb-2 opacity-50" />
                        Scanning blockchain...
                      </td>
                    </tr>
                  ) : trades.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-12 text-center text-muted-foreground opacity-50">
                        No transactions recorded yet.
                      </td>
                    </tr>
                  ) : (
                    <AnimatePresence mode="popLayout">
                      {trades.map((trade) => (
                        <motion.tr 
                          key={trade.id}
                          initial={{ opacity: 0, x: -20 }}
                          animate={{ opacity: 1, x: 0 }}
                          exit={{ opacity: 0, x: 20 }}
                          className="border-b border-primary/5 hover:bg-primary/5 transition-colors group"
                        >
                          <td className="py-3 px-4 text-muted-foreground text-xs">
                            {format(new Date(trade.createdAt || new Date()), "HH:mm:ss")}
                          </td>
                          <td className="py-3 px-4">
                            <StatusBadge status={trade.status as any} />
                          </td>
                          <td className="py-3 px-4 text-right font-bold text-foreground">
                            {Number(trade.amount).toFixed(3)} SOL
                          </td>
                          <td className="py-3 px-4 text-right text-muted-foreground">
                            {trade.cashoutMultiplier ? `${trade.cashoutMultiplier}x` : '-'}
                          </td>
                          <td className={`py-3 px-4 text-right font-bold ${
                            Number(trade.profit) > 0 ? 'text-primary' : 
                            Number(trade.profit) < 0 ? 'text-accent' : 'text-muted-foreground'
                          }`}>
                            {Number(trade.profit) > 0 ? '+' : ''}
                            {trade.profit ? Number(trade.profit).toFixed(4) : '-'}
                          </td>
                          <td className="py-3 px-4">
                            <div className="flex items-center justify-center gap-2">
                              {trade.originalTxSignature && (
                                <a
                                  href={`https://solscan.io/tx/${trade.originalTxSignature}`}
                                  target="_blank" 
                                  rel="noopener noreferrer"
                                  className="p-1 hover:text-blue-400 transition-colors text-muted-foreground"
                                  title="View original TX"
                                  data-testid={`link-original-tx-${trade.id}`}
                                >
                                  <Copy className="w-3 h-3" />
                                </a>
                              )}
                              {trade.copiedTxSignature && (
                                <a 
                                  href={`https://solscan.io/tx/${trade.copiedTxSignature}`}
                                  target="_blank" 
                                  rel="noopener noreferrer"
                                  className="p-1 hover:text-primary transition-colors text-muted-foreground"
                                  title="View copied TX on Solscan"
                                  data-testid={`link-copied-tx-${trade.id}`}
                                >
                                  <ExternalLink className="w-3 h-3" />
                                </a>
                              )}
                              {trade.errorMessage && (
                                <span 
                                  className="text-destructive text-[10px] max-w-[120px] truncate" 
                                  title={trade.errorMessage}
                                  data-testid={`text-error-${trade.id}`}
                                >
                                  {trade.errorMessage}
                                </span>
                              )}
                            </div>
                          </td>
                        </motion.tr>
                      ))}
                    </AnimatePresence>
                  )}
                </tbody>
              </table>
            </div>
          </CyberCard>
        </div>
      </div>
    </div>
  );
}
