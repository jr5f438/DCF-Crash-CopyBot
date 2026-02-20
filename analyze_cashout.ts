import { Connection, PublicKey } from "@solana/web3.js";

const DCF_PROGRAM_ID = new PublicKey("DEALERKFspSo5RoXNnKAhRPhTcvJeqeEgAgZsNSjCx5E");
const TARGET_WALLET = new PublicKey("Bydq55sVv1n6fowUaqQiA4MDUm9Qq8yG1TVwzs3SsLQD");
const BOT_WALLET = new PublicKey("3MgEoz3h7tDwpgdftP8JMRMqu23GzxuF4SALQqYKGNaz");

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
  
  // Get recent transactions for target wallet
  console.log("Fetching recent signatures...");
  const sigs = await conn.getSignaturesForAddress(TARGET_WALLET, { limit: 15 });
  
  for (const sig of sigs) {
    await new Promise(r => setTimeout(r, 500));
    
    const tx = await conn.getTransaction(sig.signature, { maxSupportedTransactionVersion: 0, commitment: 'confirmed' });
    if (!tx || !tx.meta) continue;
    
    const msg = tx.transaction.message;
    const allKeys = resolveKeys(msg, tx.meta);
    const dcfIdx = allKeys.findIndex(k => k.equals(DCF_PROGRAM_ID));
    if (dcfIdx === -1) continue;
    
    const compiledIxs = (msg as any).compiledInstructions || (msg as any).instructions;
    const logs = tx.meta?.logMessages || [];
    const logStr = logs.join(" ");
    
    const isJoin = logStr.includes("Instruction: Join");
    const isClaim = logStr.includes("Instruction: Claim");
    const isDistro = logStr.includes("Instruction: DistroRewards");
    const isSettle = logStr.includes("Instruction: Settle");
    const hasSendingRewards = logStr.includes("Sending rewards");
    
    let txType = "UNKNOWN";
    if (isJoin) txType = "JOIN";
    if (isClaim) txType = "CLAIM";
    if (isDistro) txType = "DISTRO_REWARDS";
    if (isSettle) txType = "SETTLE";
    
    console.log(`\n===== TX: ${sig.signature.slice(0, 40)}... =====`);
    console.log(`Type: ${txType} | SendingRewards: ${hasSendingRewards} | Error: ${tx.meta?.err ? JSON.stringify(tx.meta.err) : 'none'}`);
    
    const header = (msg as any).header || {};
    console.log(`Header: numRequiredSignatures=${header.numRequiredSignatures}, numReadonlySigned=${header.numReadonlySignedAccounts}, numReadonlyUnsigned=${header.numReadonlyUnsignedAccounts}`);
    
    for (const ix of compiledIxs) {
      const progIdx = ix.programIdIndex;
      if (progIdx !== dcfIdx) continue;
      
      const accountIdxs = ix.accounts || ix.accountKeyIndexes || [];
      let data: Buffer;
      if (typeof ix.data === 'string') {
        data = Buffer.from(ix.data, 'base64');
      } else {
        data = Buffer.from(ix.data);
      }
      
      console.log(`DCF Instruction: ${accountIdxs.length} accounts, ${data.length} bytes`);
      console.log(`Discriminator: ${data.subarray(0, 8).toString('hex')}`);
      console.log(`Full data hex: ${data.toString('hex')}`);
      
      for (let i = 0; i < accountIdxs.length; i++) {
        const key = allKeys[accountIdxs[i]];
        const isTarget = key.equals(TARGET_WALLET);
        const isBot = key.equals(BOT_WALLET);
        const isDealer = key.toBase58() === "DEALVwKJrYswMvZAwPP5DpaN7epa6VXn16ondftGY1cB";
        const isSigner = accountIdxs[i] < header.numRequiredSignatures;
        let label = "";
        if (isTarget) label = " <-- TARGET WALLET";
        if (isBot) label = " <-- BOT WALLET";
        if (isDealer) label = " <-- DEALER AUTHORITY";
        if (key.toBase58() === "11111111111111111111111111111111") label = " <-- SYSTEM PROGRAM";
        console.log(`  Account[${i}]: ${key.toBase58()} (idx:${accountIdxs[i]}, signer:${isSigner})${label}`);
      }
    }
    
    // Print relevant logs
    for (const log of logs) {
      if (log.includes("Player=") || log.includes("Sending rewards") || log.includes("Instruction:") || log.includes("Claim") || log.includes("Distro") || log.includes("Settle")) {
        console.log(`  LOG: ${log}`);
      }
    }
  }
}

main().catch(console.error);
