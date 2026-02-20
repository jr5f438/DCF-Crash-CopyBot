import { Connection, PublicKey } from "@solana/web3.js";

const DCF_PROGRAM_ID = new PublicKey("DEALERKFspSo5RoXNnKAhRPhTcvJeqeEgAgZsNSjCx5E");
const TARGET_WALLET = new PublicKey("Bydq55sVv1n6fowUaqQiA4MDUm9Qq8yG1TVwzs3SsLQD");
const TARGET_BET_STATE = new PublicKey("Dthehzj694CVXeRQLyFMkAgXFRBRwy1eZ29h5Lcee8v5");

async function main() {
  const gameId = 2;
  const gameIdBuf2 = Buffer.alloc(2);
  gameIdBuf2.writeUInt16LE(gameId);
  const gameIdBuf4 = Buffer.alloc(4);
  gameIdBuf4.writeUInt32LE(gameId);
  const gameIdBuf8 = Buffer.alloc(8);
  gameIdBuf8.writeBigUInt64LE(BigInt(gameId));
  
  const seeds = [
    { name: "player,wallet", seeds: [Buffer.from("player"), TARGET_WALLET.toBuffer()] },
    { name: "bet,wallet", seeds: [Buffer.from("bet"), TARGET_WALLET.toBuffer()] },
    { name: "player,game2,wallet", seeds: [Buffer.from("player"), gameIdBuf2, TARGET_WALLET.toBuffer()] },
    { name: "player,game4,wallet", seeds: [Buffer.from("player"), gameIdBuf4, TARGET_WALLET.toBuffer()] },
    { name: "player,game8,wallet", seeds: [Buffer.from("player"), gameIdBuf8, TARGET_WALLET.toBuffer()] },
    { name: "wallet,game2", seeds: [TARGET_WALLET.toBuffer(), gameIdBuf2] },
    { name: "wallet,game4", seeds: [TARGET_WALLET.toBuffer(), gameIdBuf4] },
    { name: "wallet,game8", seeds: [TARGET_WALLET.toBuffer(), gameIdBuf8] },
    { name: "bet,game2,wallet", seeds: [Buffer.from("bet"), gameIdBuf2, TARGET_WALLET.toBuffer()] },
    { name: "bet,game4,wallet", seeds: [Buffer.from("bet"), gameIdBuf4, TARGET_WALLET.toBuffer()] },
    { name: "bet,game8,wallet", seeds: [Buffer.from("bet"), gameIdBuf8, TARGET_WALLET.toBuffer()] },
    { name: "player_bet,wallet", seeds: [Buffer.from("player_bet"), TARGET_WALLET.toBuffer()] },
    { name: "claim,wallet", seeds: [Buffer.from("claim"), TARGET_WALLET.toBuffer()] },
    { name: "wallet", seeds: [TARGET_WALLET.toBuffer()] },
    { name: "game2,wallet", seeds: [gameIdBuf2, TARGET_WALLET.toBuffer()] },
    { name: "game4,wallet", seeds: [gameIdBuf4, TARGET_WALLET.toBuffer()] },
    { name: "game8,wallet", seeds: [gameIdBuf8, TARGET_WALLET.toBuffer()] },
    { name: "crash,wallet", seeds: [Buffer.from("crash"), TARGET_WALLET.toBuffer()] },
    { name: "crash,game2,wallet", seeds: [Buffer.from("crash"), gameIdBuf2, TARGET_WALLET.toBuffer()] },
    { name: "crash,game4,wallet", seeds: [Buffer.from("crash"), gameIdBuf4, TARGET_WALLET.toBuffer()] },
    { name: "player,wallet,game2", seeds: [Buffer.from("player"), TARGET_WALLET.toBuffer(), gameIdBuf2] },
    { name: "player,wallet,game4", seeds: [Buffer.from("player"), TARGET_WALLET.toBuffer(), gameIdBuf4] },
    { name: "player,wallet,game8", seeds: [Buffer.from("player"), TARGET_WALLET.toBuffer(), gameIdBuf8] },
    { name: "wallet,player", seeds: [TARGET_WALLET.toBuffer(), Buffer.from("player")] },
    { name: "state,wallet", seeds: [Buffer.from("state"), TARGET_WALLET.toBuffer()] },
    { name: "user,wallet", seeds: [Buffer.from("user"), TARGET_WALLET.toBuffer()] },
    { name: "account,wallet", seeds: [Buffer.from("account"), TARGET_WALLET.toBuffer()] },
    { name: "deposit,wallet", seeds: [Buffer.from("deposit"), TARGET_WALLET.toBuffer()] },
    { name: "escrow,wallet", seeds: [Buffer.from("escrow"), TARGET_WALLET.toBuffer()] },
    { name: "balance,wallet", seeds: [Buffer.from("balance"), TARGET_WALLET.toBuffer()] },
  ];
  
  console.log(`Looking for PDA: ${TARGET_BET_STATE.toBase58()}`);
  console.log();
  
  for (const { name, seeds: s } of seeds) {
    try {
      const [pda, bump] = PublicKey.findProgramAddressSync(s, DCF_PROGRAM_ID);
      const match = pda.equals(TARGET_BET_STATE);
      if (match) {
        console.log(`*** MATCH FOUND! ***`);
        console.log(`Seeds: ${name}`);
        console.log(`PDA: ${pda.toBase58()}`);
        console.log(`Bump: ${bump}`);
        return;
      }
    } catch (e) {}
  }
  
  // Also try with "Crash" account type seeds  
  const gameAccount = new PublicKey("9PKoSP4k2uzkCCWMi1x6iUzPPBsK5RZbVpEaz1CS2Vnk");
  const roundAccount = new PublicKey("7b1VfRjNoCn7gPEQ7HFAg8wtjaLkrVrZTQNvkEdmrwsj");
  
  const moreSeeds = [
    { name: "game_acc,wallet", seeds: [gameAccount.toBuffer(), TARGET_WALLET.toBuffer()] },
    { name: "round_acc,wallet", seeds: [roundAccount.toBuffer(), TARGET_WALLET.toBuffer()] },
    { name: "wallet,game_acc", seeds: [TARGET_WALLET.toBuffer(), gameAccount.toBuffer()] },
    { name: "wallet,round_acc", seeds: [TARGET_WALLET.toBuffer(), roundAccount.toBuffer()] },
    { name: "player,game_acc,wallet", seeds: [Buffer.from("player"), gameAccount.toBuffer(), TARGET_WALLET.toBuffer()] },
    { name: "player,round_acc,wallet", seeds: [Buffer.from("player"), roundAccount.toBuffer(), TARGET_WALLET.toBuffer()] },
    { name: "bet,game_acc,wallet", seeds: [Buffer.from("bet"), gameAccount.toBuffer(), TARGET_WALLET.toBuffer()] },
    { name: "bet,round_acc,wallet", seeds: [Buffer.from("bet"), roundAccount.toBuffer(), TARGET_WALLET.toBuffer()] },
  ];
  
  for (const { name, seeds: s } of moreSeeds) {
    try {
      const [pda, bump] = PublicKey.findProgramAddressSync(s, DCF_PROGRAM_ID);
      const match = pda.equals(TARGET_BET_STATE);
      if (match) {
        console.log(`*** MATCH FOUND! ***`);
        console.log(`Seeds: ${name}`);
        console.log(`PDA: ${pda.toBase58()}`);
        console.log(`Bump: ${bump}`);
        return;
      }
    } catch (e) {}
  }
  
  console.log("No PDA match found with common seed patterns.");
  console.log("\nTrying to find PDA by checking bot's bet TX inner instructions...");
  
  const conn = new Connection("https://api.mainnet-beta.solana.com", "confirmed");
  const botBetSig = "58TDzsewpw9ah9oM1hWMdMnuEQTQs5azh7yEETLxNe12d1iZfhfciuS2zrBNf4vCH335vpepeNmUB6WrZsVs5nc3";
  
  const tx = await conn.getTransaction(botBetSig, { maxSupportedTransactionVersion: 0, commitment: 'confirmed' });
  if (tx && tx.meta) {
    const allKeys = resolveKeys(tx.transaction.message, tx.meta);
    console.log("\nAll accounts in bot's bet TX:");
    for (let i = 0; i < allKeys.length; i++) {
      const preBal = tx.meta.preBalances[i];
      const postBal = tx.meta.postBalances[i];
      const diff = postBal - preBal;
      const isNew = preBal === 0 && postBal > 0;
      console.log(`  [${i}] ${allKeys[i].toBase58()} | pre:${preBal} post:${postBal} diff:${diff}${isNew ? ' <-- NEW ACCOUNT' : ''}`);
    }
    
    console.log("\nInner instructions:");
    if (tx.meta.innerInstructions) {
      for (const inner of tx.meta.innerInstructions) {
        console.log(`  Instruction group ${inner.index}:`);
        for (const ix of inner.instructions) {
          const progKey = allKeys[(ix as any).programIdIndex];
          const accs = ((ix as any).accounts || []).map((a: number) => allKeys[a]?.toBase58());
          console.log(`    Program: ${progKey.toBase58().slice(0, 20)}... accounts: ${JSON.stringify(accs)}`);
        }
      }
    }
  }
}

function resolveKeys(message: any, meta: any): PublicKey[] {
  const staticKeys: PublicKey[] = (message.staticAccountKeys || message.accountKeys || []).map(
    (k: any) => (typeof k === 'string' ? new PublicKey(k) : k)
  );
  const loadedWritable: PublicKey[] = (meta?.loadedAddresses?.writable || []).map(
    (k: any) => (typeof k === 'string' ? new PublicKey(k) : k)
  );
  const loadedReadonly: PublicKey[] = (meta?.loadedAddresses?.readonly || []).map(
    (k: any) => (typeof k === 'string' ? new PublicKey(k) : k)
  );
  return [...staticKeys, ...loadedWritable, ...loadedReadonly];
}

main().catch(console.error);
