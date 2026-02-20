import { Connection, PublicKey } from "@solana/web3.js";

const DCF_PROGRAM_ID = new PublicKey("DEALERKFspSo5RoXNnKAhRPhTcvJeqeEgAgZsNSjCx5E");
const BOT_WALLET = new PublicKey("3MgEoz3h7tDwpgdftP8JMRMqu23GzxuF4SALQqYKGNaz");
const TARGET_WALLET = new PublicKey("Bydq55sVv1n6fowUaqQiA4MDUm9Qq8yG1TVwzs3SsLQD");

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

async function main() {
  const conn = new Connection("https://api.mainnet-beta.solana.com", "confirmed");
  
  // Check bot wallet's recent transactions
  console.log("=== BOT WALLET RECENT TXs ===");
  const sigs = await conn.getSignaturesForAddress(BOT_WALLET, { limit: 15 });
  
  for (const sig of sigs) {
    await new Promise(r => setTimeout(r, 600));
    const tx = await conn.getTransaction(sig.signature, { maxSupportedTransactionVersion: 0, commitment: 'confirmed' });
    if (!tx || !tx.meta) continue;
    
    const allKeys = resolveKeys(tx.transaction.message, tx.meta);
    const dcfIdx = allKeys.findIndex(k => k.equals(DCF_PROGRAM_ID));
    
    const logs = tx.meta.logMessages || [];
    const logStr = logs.join(" ");
    
    console.log(`\nTX: ${sig.signature.slice(0, 40)}...`);
    console.log(`Time: ${sig.blockTime ? new Date(sig.blockTime * 1000).toISOString() : 'unknown'}`);
    console.log(`DCF involved: ${dcfIdx !== -1}`);
    console.log(`Error: ${tx.meta.err ? JSON.stringify(tx.meta.err) : 'none'}`);
    
    if (dcfIdx !== -1) {
      const compiledIxs = (tx.transaction.message as any).compiledInstructions || (tx.transaction.message as any).instructions;
      for (const ix of compiledIxs) {
        if (ix.programIdIndex === dcfIdx) {
          const accountIdxs = ix.accounts || ix.accountKeyIndexes || [];
          let data: Buffer;
          if (typeof ix.data === 'string') data = Buffer.from(ix.data, 'base64');
          else data = Buffer.from(ix.data);
          
          const disc = data.subarray(0, 8).toString('hex');
          console.log(`  DCF IX: ${accountIdxs.length} accounts, disc=${disc}`);
          
          for (let i = 0; i < accountIdxs.length; i++) {
            const key = allKeys[accountIdxs[i]];
            let label = "";
            if (key.equals(BOT_WALLET)) label = " <-- BOT";
            if (key.equals(TARGET_WALLET)) label = " <-- TARGET";
            console.log(`    [${i}] ${key.toBase58()}${label}`);
          }
        }
      }
    }
    
    // Show relevant log lines
    for (const log of logs) {
      if (log.includes("Player=") || log.includes("Claim") || log.includes("DistroRewards") || log.includes("Sending rewards")) {
        console.log(`  LOG: ${log}`);
      }
    }
  }
  
  // Also try getProgramAccounts to find DCF accounts referencing bot wallet
  console.log("\n=== SEARCHING DCF PROGRAM ACCOUNTS FOR BOT WALLET ===");
  try {
    const accounts = await conn.getProgramAccounts(DCF_PROGRAM_ID, {
      filters: [
        { memcmp: { offset: 8, bytes: BOT_WALLET.toBase58() } }
      ]
    });
    console.log(`Found ${accounts.length} accounts with bot wallet at offset 8`);
    for (const acc of accounts) {
      console.log(`  Account: ${acc.pubkey.toBase58()}, data: ${acc.account.data.length} bytes`);
    }
  } catch(e: any) {
    console.log(`getProgramAccounts failed: ${e.message?.slice(0, 100)}`);
  }
  
  // Try other offsets
  for (const offset of [0, 16, 32, 40]) {
    try {
      const accounts = await conn.getProgramAccounts(DCF_PROGRAM_ID, {
        filters: [
          { memcmp: { offset, bytes: BOT_WALLET.toBase58() } }
        ]
      });
      if (accounts.length > 0) {
        console.log(`Found ${accounts.length} accounts with bot wallet at offset ${offset}`);
        for (const acc of accounts) {
          console.log(`  Account: ${acc.pubkey.toBase58()}, data: ${acc.account.data.length} bytes`);
        }
      }
    } catch(e: any) {
      console.log(`getProgramAccounts (offset ${offset}) failed: ${e.message?.slice(0, 100)}`);
    }
    await new Promise(r => setTimeout(r, 500));
  }
}

main().catch(console.error);
