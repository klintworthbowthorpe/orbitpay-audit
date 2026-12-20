import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { Keypair } from "@stellar/stellar-sdk";
import { auditHtmlDocument } from "../src/audit.ts";
import {
  DEFAULT_AUDIT_PRICE_XLM,
  fetchTestnetPaymentEvidence,
  fundWithFriendbot,
  sendTestnetAuditPayment,
  verifyPaymentEvidence
} from "../src/stellar.ts";

async function main(): Promise<void> {
  // Ephemeral testnet-only keypairs; secrets stay in memory and are never written to disk.
  const merchant = Keypair.random();
  const buyer = Keypair.random();
  const jobId = crypto.randomBytes(4).toString("hex");
  const memo = `AUDIT:${jobId}`;

  console.log("1. Funding ephemeral Stellar Testnet merchant & buyer accounts via Friendbot...");
  await Promise.all([
    fundWithFriendbot(merchant.publicKey()),
    fundWithFriendbot(buyer.publicKey())
  ]);

  console.log(`2. Sending ${DEFAULT_AUDIT_PRICE_XLM} XLM Testnet payment with memo "${memo}"...`);
  const tx = await sendTestnetAuditPayment({
    buyerKeypair: buyer,
    merchantPublicKey: merchant.publicKey(),
    amountXlm: DEFAULT_AUDIT_PRICE_XLM,
    memoText: memo
  });

  console.log(`3. Verifying tx ${tx.txHash} on Horizon Testnet...`);
  const evidence = await fetchTestnetPaymentEvidence(tx.txHash);
  const used = new Set<string>();
  const verification = verifyPaymentEvidence(
    tx.txHash,
    evidence,
    {
      merchantAccountId: merchant.publicKey(),
      minAmountXlm: DEFAULT_AUDIT_PRICE_XLM,
      expectedMemo: memo
    },
    used
  );

  if (!verification.valid) {
    throw new Error(`Verification failed: ${verification.reason}`);
  }
  used.add(tx.txHash);

  const sampleHtml = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>Sample Agent Client</title>
  <meta name="description" content="Demo site audited via OrbitPay-Audit on Stellar Testnet.">
</head>
<body>
  <main><h1>Sample Site</h1><p>This sample page checks raw HTML readiness, structured data, and link safety.</p></main>
</body>
</html>`;
  const report = auditHtmlDocument("https://demo-client.example.com/", sampleHtml, true);

  const proof = {
    network: "Stellar Testnet (Test SDF Network ; September 2015)",
    jobId,
    memo,
    priceXlm: DEFAULT_AUDIT_PRICE_XLM,
    merchantAccountId: merchant.publicKey(),
    buyerAccountId: buyer.publicKey(),
    txHash: tx.txHash,
    ledger: evidence.ledger ?? tx.ledger,
    createdAt: evidence.createdAt ?? new Date().toISOString(),
    horizonUrl: `https://horizon-testnet.stellar.org/transactions/${tx.txHash}`,
    explorerUrl: `https://stellar.expert/explorer/testnet/tx/${tx.txHash}`,
    verification,
    sampleAuditScore: report.score,
    sampleAuditReport: report
  };

  const outPath = path.resolve("testnet_proof.json");
  fs.writeFileSync(outPath, JSON.stringify(proof, null, 2), "utf8");
  console.log("\n=== LIVE STELLAR TESTNET PROOF SAVED ===");
  console.log(JSON.stringify({
    merchantAccountId: proof.merchantAccountId,
    buyerAccountId: proof.buyerAccountId,
    txHash: proof.txHash,
    ledger: proof.ledger,
    explorerUrl: proof.explorerUrl,
    sampleAuditScore: proof.sampleAuditScore,
    proofFile: outPath
  }, null, 2));
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
