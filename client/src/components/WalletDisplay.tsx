import { useEffect, useState } from "react";
import { useWallet, useConnection } from "@solana/wallet-adapter-react";
import { useWalletModal } from "@solana/wallet-adapter-react-ui";
import { LAMPORTS_PER_SOL } from "@solana/web3.js";
import { Wallet, LogOut, Copy, ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";

export function WalletDisplay() {
  const { publicKey, connected, disconnect, wallet } = useWallet();
  const { setVisible } = useWalletModal();
  const { connection } = useConnection();
  const { toast } = useToast();
  const [balance, setBalance] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!publicKey || !connected) {
      setBalance(null);
      return;
    }

    let cancelled = false;

    const fetchBalance = async () => {
      try {
        setLoading(true);
        const bal = await connection.getBalance(publicKey);
        if (!cancelled) {
          setBalance(bal / LAMPORTS_PER_SOL);
          setLoading(false);
        }
      } catch {
        if (!cancelled) {
          setBalance(null);
          setLoading(false);
        }
      }
    };

    fetchBalance();
    const interval = setInterval(fetchBalance, 30000);

    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [publicKey, connected, connection]);

  const shortenAddress = (addr: string) =>
    `${addr.slice(0, 4)}...${addr.slice(-4)}`;

  const copyAddress = () => {
    if (publicKey) {
      navigator.clipboard.writeText(publicKey.toBase58());
      toast({ description: "Address copied to clipboard", duration: 2000 });
    }
  };

  if (!connected || !publicKey) {
    return (
      <Button
        onClick={() => setVisible(true)}
        className="bg-secondary/20 hover:bg-secondary/30 text-secondary border border-secondary/50 font-display tracking-wider text-xs"
        size="sm"
        data-testid="button-connect-wallet"
      >
        <Wallet className="w-4 h-4 mr-2" />
        CONNECT WALLET
      </Button>
    );
  }

  return (
    <div className="flex items-center gap-3 bg-card/80 border border-primary/20 rounded-lg px-4 py-2" data-testid="wallet-display">
      {wallet?.adapter.icon && (
        <img src={wallet.adapter.icon} alt="" className="w-5 h-5 rounded-sm" />
      )}
      <div className="flex flex-col">
        <div className="flex items-center gap-2">
          <span className="font-mono text-xs text-foreground" data-testid="text-wallet-address">
            {shortenAddress(publicKey.toBase58())}
          </span>
          <button
            onClick={copyAddress}
            className="text-muted-foreground hover:text-primary transition-colors"
            data-testid="button-copy-address"
          >
            <Copy className="w-3 h-3" />
          </button>
          <a
            href={`https://solscan.io/account/${publicKey.toBase58()}`}
            target="_blank"
            rel="noopener noreferrer"
            className="text-muted-foreground hover:text-primary transition-colors"
            data-testid="link-view-wallet"
          >
            <ExternalLink className="w-3 h-3" />
          </a>
        </div>
        <span className="font-mono text-xs text-primary" data-testid="text-wallet-balance">
          {loading ? "..." : balance !== null ? `${balance.toFixed(4)} SOL` : "—"}
        </span>
      </div>
      <button
        onClick={disconnect}
        className="ml-2 text-muted-foreground hover:text-destructive transition-colors"
        title="Disconnect wallet"
        data-testid="button-disconnect-wallet"
      >
        <LogOut className="w-4 h-4" />
      </button>
    </div>
  );
}
