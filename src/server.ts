import crypto from "node:crypto";
import http from "node:http";
import { auditLiveUrl } from "./audit.ts";
import {
  DEFAULT_AUDIT_PRICE_XLM,
  fetchTestnetPaymentEvidence,
  verifyPaymentEvidence
} from "./stellar.ts";

interface QuoteRecord {
  jobId: string;
  targetUrl: string;
  memo: string;
  priceXlm: string;
  merchantAccountId: string;
  createdAt: string;
}

const merchantAccountId =
  process.env.STELLAR_MERCHANT_ACCOUNT?.trim() || "G_SET_STELLAR_MERCHANT_ACCOUNT";
const priceXlm = process.env.AUDIT_PRICE_XLM?.trim() || DEFAULT_AUDIT_PRICE_XLM;
const port = Number(process.env.PORT || "8787");

const quotes = new Map<string, QuoteRecord>();
const usedTxHashes = new Set<string>();

function sendJson(res: http.ServerResponse, status: number, payload: unknown): void {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(payload, null, 2));
}

async function readJsonBody(req: http.IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  const text = Buffer.concat(chunks).toString("utf8");
  return text ? (JSON.parse(text) as Record<string, unknown>) : {};
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url ?? "/", `http://127.0.0.1:${port}`);

    if (req.method === "GET" && url.pathname === "/health") {
      return sendJson(res, 200, {
        service: "orbitpay-audit",
        network: "Stellar Testnet",
        merchantAccountId,
        priceXlm
      });
    }

    if (req.method === "POST" && url.pathname === "/quote") {
      const body = await readJsonBody(req);
      const targetUrl = String(body.url ?? "").trim();
      if (!targetUrl) {
        return sendJson(res, 400, { error: "Missing required field: url" });
      }
      const jobId = crypto.randomBytes(4).toString("hex");
      const quote: QuoteRecord = {
        jobId,
        targetUrl,
        memo: `AUDIT:${jobId}`,
        priceXlm,
        merchantAccountId,
        createdAt: new Date().toISOString()
      };
      quotes.set(jobId, quote);
      return sendJson(res, 402, {
        status: "payment_required",
        network: "Test SDF Network ; September 2015",
        asset: "XLM (native)",
        ...quote
      });
    }

    if (req.method === "POST" && url.pathname === "/audit/fulfill") {
      const body = await readJsonBody(req);
      const jobId = String(body.jobId ?? "").trim();
      const txHash = String(body.txHash ?? "").trim();
      const quote = quotes.get(jobId);

      if (!quote) {
        return sendJson(res, 404, { error: `Unknown jobId: ${jobId}` });
      }
      if (!txHash) {
        return sendJson(res, 400, { error: "Missing required field: txHash" });
      }

      const evidence = await fetchTestnetPaymentEvidence(txHash);
      const verdict = verifyPaymentEvidence(
        txHash,
        evidence,
        {
          merchantAccountId: quote.merchantAccountId,
          minAmountXlm: quote.priceXlm,
          expectedMemo: quote.memo
        },
        usedTxHashes
      );

      if (!verdict.valid) {
        return sendJson(res, 402, { error: "Payment verification failed", verdict });
      }

      usedTxHashes.add(txHash);
      const report = await auditLiveUrl(quote.targetUrl);
      return sendJson(res, 200, {
        receipt: {
          jobId,
          txHash,
          ledger: evidence.ledger,
          paidAmountXlm: evidence.amount,
          memo: evidence.memo,
          verifiedOn: "https://horizon-testnet.stellar.org/transactions/" + txHash
        },
        report
      });
    }

    sendJson(res, 404, { error: "Not found" });
  } catch (err) {
    sendJson(res, 500, { error: err instanceof Error ? err.message : String(err) });
  }
});

server.listen(port, "127.0.0.1", () => {
  console.log(`OrbitPay-Audit listening on http://127.0.0.1:${port} (Stellar Testnet)`);
});
