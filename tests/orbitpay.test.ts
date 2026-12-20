import assert from "node:assert/strict";
import test from "node:test";
import { auditHtmlDocument } from "../src/audit.ts";
import { verifyPaymentEvidence } from "../src/stellar.ts";

const MERCHANT = "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF";
const BUYER = "GBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB4Y7";

test("auditHtmlDocument scores complete page 100 and flags gaps on bare shell", () => {
  const bare = auditHtmlDocument("https://bare.example", "<html><head></head><body></body></html>", false);
  assert.ok(bare.score < 30);

  const full = auditHtmlDocument(
    "https://good.example",
    `<!doctype html><html><head><title>Good</title><meta name="description" content="Ok"><link rel="canonical" href="https://good.example"><script type="application/ld+json">{}</script></head><body><main><p>Readable server-rendered body content with enough characters for search and AI crawlers to index properly.</p></main></body></html>`,
    true
  );
  assert.equal(full.score, 100);
});

test("verifyPaymentEvidence enforces destination, asset, amount, memo, and replay protection", () => {
  const used = new Set<string>();
  const expected = { merchantAccountId: MERCHANT, minAmountXlm: "0.5000000", expectedMemo: "AUDIT:abc12345" };
  const validEvidence = {
    successful: true,
    memo: "AUDIT:abc12345",
    destination: MERCHANT,
    assetType: "native",
    amount: "0.5000000",
    sourceAccount: BUYER
  };

  assert.equal(verifyPaymentEvidence("tx_ok", validEvidence, expected, used).valid, true);
  used.add("tx_ok");
  assert.equal(verifyPaymentEvidence("tx_ok", validEvidence, expected, used).valid, false, "replay must fail");

  assert.equal(verifyPaymentEvidence("tx_memo", { ...validEvidence, memo: "AUDIT:wrong" }, expected, used).valid, false);
  assert.equal(verifyPaymentEvidence("tx_amt", { ...validEvidence, amount: "0.1000000" }, expected, used).valid, false);
  assert.equal(verifyPaymentEvidence("tx_dest", { ...validEvidence, destination: BUYER }, expected, used).valid, false);
  assert.equal(verifyPaymentEvidence("tx_asset", { ...validEvidence, assetType: "credit_alphanum4" }, expected, used).valid, false);
});
