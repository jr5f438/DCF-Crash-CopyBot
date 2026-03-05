# replit.md

## Overview

This is a **Solana copy-trading bot** with a cyberpunk-themed dashboard. The application monitors a target wallet on the Solana blockchain for transactions on a specific program (DCF/Dealer), then replicates those trades using the bot's own wallet with configurable multiplier and max bet settings. The dashboard provides real-time trade monitoring, stats, and bot configuration.

## User Preferences

Preferred communication style: Simple, everyday language.

## System Architecture

### Frontend Architecture
- **Framework**: React 18 with TypeScript, bundled with Vite
- **Routing**: Wouter (lightweight client-side router) — single page app with Dashboard as the main route
- **State Management**: TanStack React Query for server state; local React state for form inputs
- **UI Components**: shadcn/ui (new-york style) built on Radix UI primitives, with Tailwind CSS
- **Styling**: Dark cyberpunk aesthetic using CSS custom properties (HSL color system), custom fonts (Orbitron for display, Rajdhani for body), neon glow effects
- **Animations**: Framer Motion for card entrance animations and transitions
- **Wallet Connection**: Solana wallet adapter (Phantom, Solflare, Backpack) for display-only mode — shows connected wallet address and SOL balance in the header. Bot auto-trading continues via server-side `SOLANA_PRIVATE_KEY`. Components: `WalletProvider.tsx` (context), `WalletDisplay.tsx` (UI). Buffer polyfill added in `main.tsx`.
- **Path aliases**: `@/` maps to `client/src/`, `@shared/` maps to `shared/`

### Backend Architecture
- **Framework**: Express.js running on Node with TypeScript (tsx for dev, esbuild for production)
- **HTTP Server**: Standard Node `http.createServer` wrapping Express
- **API Pattern**: REST endpoints defined in `shared/routes.ts` with Zod schemas for validation. Routes are:
  - `GET /api/settings` — fetch bot configuration
  - `POST /api/settings` — update bot configuration
  - `GET /api/trades` — list all trades (polled every 5 seconds by frontend)
  - `GET /api/trades/stats` — aggregated trade statistics
  - `DELETE /api/trades` — clear trade history
- **Dev Server**: Vite dev server integrated as Express middleware (HMR via `/vite-hmr`)
- **Production**: Client built to `dist/public`, server built to `dist/index.cjs` via esbuild

### Solana Integration (`server/solana.ts`)
- **SolanaListener class**: Subscribes to on-chain logs for a target wallet using `@solana/web3.js` WebSocket subscriptions
- **Program monitored**: `DEALERKFspSo5RoXNnKAhRPhTcvJeqeEgAgZsNSjCx5E` (DCF program)
- **Bot wallet**: Loaded from dashboard-configured private key (stored in `bot_private_key` DB column), falling back to `SOLANA_PRIVATE_KEY` environment variable. Key is validated server-side before saving. Never returned in API responses (only `hasBotPrivateKey` boolean is exposed).
- **Copy mechanism**: 
  - **Bet (Join) only**: Detects target's Join instructions, reconstructs with bot's wallet, applies multiplier/max bet. Extracts game_id from Join data bytes[8..10] (validated by JOIN_DISCRIMINATOR `ce37026a71dc11a3`).
  - **Auto-Claim**: After placing a bet, the bot arms an auto-claim. When the round ends (target Claim or DistroRewards detected), it waits 5 seconds then sends a Claim transaction for the bot's game_id. Uses the bot's PDA and CLAIM_DISCRIMINATOR.
  - **Cashout PnL Detection**: A second `onLogs` subscription monitors the bot wallet for Claim/DistroRewards TXs. When the user manually claims, the bot reads the TX's pre/post balances to calculate the payout, looks up the last bet amount from the trades DB, computes PnL, and sends a 1% fee if profitable.
  - **Bot PDA**: `3kVTzXbbHRDqRSstQgJGa29J9wQvCFkaWFyAbJvErKKX` (discovered from historical TXs, cached in memory)
- **Fee system**: 0.5% fee on bet transactions, 3% fee on cashout profit (PnL-only, no fee if no profit). Fees go to `87r5M9jLNDogshBokdRDXSbpu7a5oKNt7TAFdh558doq`.
- **RPC support**: Configurable RPC URL with API key support for Helius, QuikNode, and generic providers
- **Lifecycle**: Starts/stops based on `isActive` setting; restarts when settings change

### Data Storage
- **Database**: PostgreSQL via `DATABASE_URL` environment variable
- **ORM**: Drizzle ORM with `drizzle-zod` for schema-to-validation integration
- **Schema** (in `shared/schema.ts`):
  - `settings` table: id, target_wallet, rpc_url, rpc_api_key, is_active, multiplier, max_bet, auto_cashout_delay, bot_private_key
  - `trades` table: id, original_tx_signature, copied_tx_signature, status (success/failed/pending), amount, cashout_multiplier, profit, error_message, created_at
- **Migrations**: Managed via `drizzle-kit push` (schema push approach, not migration files)
- **Storage layer**: `DatabaseStorage` class in `server/storage.ts` implements `IStorage` interface

### Key Design Decisions
1. **Shared schema between client and server** — The `shared/` directory contains both the database schema and API route definitions with Zod validation, ensuring type safety across the stack
2. **Polling over WebSockets for trades** — Frontend polls `/api/trades` every 5 seconds rather than using WebSockets, keeping the client simple
3. **Settings-driven architecture** — The Solana listener reads configuration from the database, allowing runtime reconfiguration without restarts
4. **Single-page dashboard** — All functionality (status toggle, settings form, trade feed, stats) lives on one Dashboard page

## External Dependencies

### Required Services
- **PostgreSQL Database**: Required. Connection via `DATABASE_URL` environment variable. Used for storing bot settings and trade history.
- **Solana RPC Node**: Configurable via the dashboard settings. Defaults to `https://api.mainnet-beta.solana.com`. Supports Helius and QuikNode with API key authentication.

### Required Environment Variables
- `DATABASE_URL` — PostgreSQL connection string (mandatory, app crashes without it)
- `SOLANA_PRIVATE_KEY` — Base58-encoded Solana wallet private key for the bot (optional but needed for actual trade copying)

### Key NPM Dependencies
- `@solana/web3.js` — Solana blockchain interaction
- `bs58` — Base58 encoding/decoding for Solana keys
- `drizzle-orm` / `drizzle-kit` — Database ORM and migration tooling
- `express` — HTTP server
- `@tanstack/react-query` — Client-side data fetching/caching
- `framer-motion` — UI animations
- `wouter` — Client-side routing
- `zod` / `drizzle-zod` — Runtime validation
- `connect-pg-simple` — PostgreSQL session store (available but sessions not actively used)