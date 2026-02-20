import { Connection, PublicKey } from "@solana/web3.js";

const DCF_PROGRAM_ID = new PublicKey("DEALERKFspSo5RoXNnKAhRPhTcvJeqeEgAgZsNSjCx5E");

async function main() {
  const conn = new Connection("https://api.mainnet-beta.solana.com", "confirmed");
  
  // Target's bet TX (original)
  const targetBetSig = "3nC3EGy5JQ5mFFAzjgB8TpeGPHzqWgrYR7pJf6e2qLoUqM2C5oM6mAbjH1V4BzQdr32SSjVbMQLqMmaFwfqYnEyF";
  // Bot's bet TX (copied)
  const botBetSig = "58TDzsewpw9ah9oM1hWMdMnuEQTQs5azh7yEETLxNe12d1iZfhfciuS2zrBNf4vCH335vpepeNmUB6WrZsVs5nc3";
  // Target's cashout TX (the one we need to replicate)
  const targetCashoutSig = "2UZMf6ge8iopcTdAMB79"; // This is truncated, we'll find it
  
  // First, let's look at the most recent trades from the DB to get full sigs
  // Let's just analyze the bet TXs we know
  
  console.log("=== TARGET BET TX ===");
  const targetBetTx = await conn.getTransaction(targetBetSig, { maxSupportedTransactionVersion: 0, commitment: 'confirmed' });
  if (targetBetTx) {
    const msg = targetBetTx.transaction.message;
    const allKeys = resolveKeys(msg, targetBetTx.meta);
    const compiledIxs = (msg as any).compiledInstructions || (msg as any).instructions;
    const dcfIdx = allKeys.findIndex(k => k.equals(DCF_PROGRAM_ID));
    
    for (const ix of compiledIxs) {
      const progIdx = ix.programIdIndex;
      if (progIdx === dcfIdx) {
        const accountIdxs = ix.accounts || ix.accountKeyIndexes || [];
        console.log(`DCF instruction: ${accountIdxs.length} accounts`);
        const data = typeof ix.data === 'string' ? Buffer.from(ix.data, 'base64') : Buffer.from(ix.data);
        console.log(`Data (${data.length} bytes): ${data.toString('hex')}`);
        console.log(`Data discriminator (first 8): ${data.subarray(0, 8).toString('hex')}`);
        for (let i = 0; i < accountIdxs.length; i++) {
          const key = allKeys[accountIdxs[i]];
          console.log(`  Account[${i}]: ${key.toBase58()} (idx: ${accountIdxs[i]})`);
        }
      }
    }
    console.log("\nLogs:", targetBetTx.meta?.logMessages?.join("\n"));
  }
  
  console.log("\n=== BOT BET TX ===");
  const botBetTx = await conn.getTransaction(botBetSig, { maxSupportedTransactionVersion: 0, commitment: 'confirmed' });
  if (botBetTx) {
    const msg = botBetTx.transaction.message;
    const allKeys = resolveKeys(msg, botBetTx.meta);
    const compiledIxs = (msg as any).compiledInstructions || (msg as any).instructions;
    const dcfIdx = allKeys.findIndex(k => k.equals(DCF_PROGRAM_ID));
    
    for (const ix of compiledIxs) {
      const progIdx = ix.programIdIndex;
      if (progIdx === dcfIdx) {
        const accountIdxs = ix.accounts || ix.accountKeyIndexes || [];
        console.log(`DCF instruction: ${accountIdxs.length} accounts`);
        const data = typeof ix.data === 'string' ? Buffer.from(ix.data, 'base64') : Buffer.from(ix.data);
        console.log(`Data (${data.length} bytes): ${data.toString('hex')}`);
        console.log(`Data discriminator (first 8): ${data.subarray(0, 8).toString('hex')}`);
        for (let i = 0; i < accountIdxs.length; i++) {
          const key = allKeys[accountIdxs[i]];
          console.log(`  Account[${i}]: ${key.toBase58()} (idx: ${accountIdxs[i]})`);
        }
      }
    }
    console.log("\nLogs:", botBetTx.meta?.logMessages?.join("\n"));
  }
  
  // Now let's find the cashout TX. We need to look at target's recent transactions
  console.log("\n=== RECENT TARGET WALLET TXs ===");
  const targetWallet = new PublicKey("Bydq55sVv1n6fowUaqQiA4MDUm9Qq8yG1TVwzs3SsLQD");
  const recentSigs = await conn.getSignaturesForAddress(targetWallet, { limit: 10 });
  for (const sig of recentSigs) {
    const tx = await conn.getTransaction(sig.signature, { maxSupportedTransactionVersion: 0, commitment: 'confirmed' });
    if (!tx) continue;
    const msg = tx.transaction.message;
    const allKeys = resolveKeys(msg, tx.meta);
    const dcfIdx = allKeys.findIndex(k => k.equals(DCF_PROGRAM_ID));
    if (dcfIdx === -1) continue;
    
    const compiledIxs = (msg as any).compiledInstructions || (msg as any).instructions;
    const logs = tx.meta?.logMessages?.join(" ") || "";
    const isJoin = logs.includes("Instruction: Join");
    const isCashout = logs.includes("Sending rewards") || logs.includes("Instruction: Claim") || 
                      logs.includes("Instruction: DistroRewards") || logs.includes("Instruction: Settle");
    
    console.log(`\nTX: ${sig.signature.slice(0, 30)}...`);
    console.log(`Type: ${isJoin ? 'JOIN' : isCashout ? 'CASHOUT' : 'OTHER'}`);
    
    for (const ix of compiledIxs) {
      const progIdx = ix.programIdIndex;
      if (progIdx === dcfIdx) {
        const accountIdxs = ix.accounts || ix.accountKeyIndexes || [];
        const data = typeof ix.data === 'string' ? Buffer.from(ix.data, 'base64') : Buffer.from(ix.data);
        console.log(`  DCF instruction: ${accountIdxs.length} accounts, ${data.length} bytes`);
        console.log(`  Discriminator: ${data.subarray(0, 8).toString('hex')}`);
        for (let i = 0; i < accountIdxs.length; i++) {
          const key = allKeys[accountIdxs[i]];
          console.log(`    Account[${i}]: ${key.toBase58()}`);
        }
      }
    }
    console.log(`  Logs snippet: ${logs.slice(0, 200)}`);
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
