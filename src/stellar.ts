import {
  Asset,
  BASE_FEE,
  Horizon,
  Keypair,
  Memo,
  Networks,
  Operation,
  TransactionBuilder
} from "@stellar/stellar-sdk";

export const TESTNET_HORIZON_URL = "https://horizon-testnet.stellar.org";
export const FRIENDBOT_URL = "https://friendbot.stellar.org";
export const DEFAULT_AUDIT_PRICE_XLM = "0.5000000";

export interface PaymentExpectation {
  merchantAccountId: string;
  minAmountXlm: string;
  expectedMemo: string;
}

export interface PaymentEvidence {
  successful: boolean;
  memo: string | null;
  destination: string;
  assetType: string;
  amount: string;
  sourceAccount: string;
  ledger?: number;
  createdAt?: string;
}

export interface VerificationResult {
  valid: boolean;
  reason?: string;
  txHash: string;
}

export function verifyPaymentEvidence(
  txHash: string,
  evidence: PaymentEvidence,
  expected: PaymentExpectation,
  usedTxHashes: Set<string>
): VerificationResult {
  if (usedTxHashes.has(txHash)) {
    return { valid: false, txHash, reason: "Transaction hash was already redeemed (replay rejected)." };
  }
  if (!evidence.successful) {
    return { valid: false, txHash, reason: "Transaction did not succeed on ledger." };
  }
  if (evidence.destination !== expected.merchantAccountId) {
    return { valid: false, txHash, reason: `Payment destination mismatch (${evidence.destination}).` };
  }
  if (evidence.assetType !== "native") {
    return { valid: false, txHash, reason: `Unsupported asset type (${evidence.assetType}); expected native XLM.` };
  }
  if (Number(evidence.amount) < Number(expected.minAmountXlm)) {
    return {
      valid: false,
      txHash,
      reason: `Payment amount ${evidence.amount} XLM is below required ${expected.minAmountXlm} XLM.`
    };
  }
  if ((evidence.memo ?? "").trim() !== expected.expectedMemo.trim()) {
    return {
      valid: false,
      txHash,
      reason: `Memo mismatch: got "${evidence.memo ?? ""}", expected "${expected.expectedMemo}".`
    };
  }
  return { valid: true, txHash };
}

export async function fundWithFriendbot(publicKey: string): Promise<void> {
  const url = `${FRIENDBOT_URL}?addr=${encodeURIComponent(publicKey)}`;
  const res = await fetch(url, { signal: AbortSignal.timeout(20_000) });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Friendbot funding failed (${res.status}): ${body.slice(0, 200)}`);
  }
}

export async function sendTestnetAuditPayment(params: {
  buyerKeypair: Keypair;
  merchantPublicKey: string;
  amountXlm: string;
  memoText: string;
}): Promise<{ txHash: string; ledger: number }> {
  const server = new Horizon.Server(TESTNET_HORIZON_URL);
  const buyerAccount = await server.loadAccount(params.buyerKeypair.publicKey());

  const tx = new TransactionBuilder(buyerAccount, {
    fee: BASE_FEE,
    networkPassphrase: Networks.TESTNET
  })
    .addOperation(
      Operation.payment({
        destination: params.merchantPublicKey,
        asset: Asset.native(),
        amount: params.amountXlm
      })
    )
    .addMemo(Memo.text(params.memoText.slice(0, 28)))
    .setTimeout(60)
    .build();

  tx.sign(params.buyerKeypair);
  const result = await server.submitTransaction(tx);
  return { txHash: result.hash, ledger: result.ledger };
}

export async function fetchTestnetPaymentEvidence(txHash: string): Promise<PaymentEvidence> {
  const server = new Horizon.Server(TESTNET_HORIZON_URL);
  const txRecord = await server.transactions().transaction(txHash).call();
  const ops = await server.operations().forTransaction(txHash).call();
  const paymentOp = ops.records.find((op) => op.type === "payment") as
    | { to: string; asset_type: string; amount: string; from: string }
    | undefined;

  if (!paymentOp) {
    throw new Error(`No payment operation found in transaction ${txHash}`);
  }

  return {
    successful: Boolean(txRecord.successful),
    memo: txRecord.memo ?? null,
    destination: paymentOp.to,
    assetType: paymentOp.asset_type,
    amount: paymentOp.amount,
    sourceAccount: paymentOp.from,
    ledger: txRecord.ledger_attr,
    createdAt: txRecord.created_at
  };
}
