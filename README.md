# OrbitPay-Audit

> Pay-per-audit AI Agent workflow settled with verifiable micro-payments on **Stellar Testnet** — built for **Stellar Hacks: Full Orbit** (deadline: `2026-12-29 20:00 UTC`).

Autonomous agents frequently need quick, deterministic site-readiness checks (`title`, `meta description`, `canonical`, JSON-LD, unsafe `target="_blank"`, raw HTML shell size, `robots.txt`) without creating SaaS accounts or storing credit cards. **OrbitPay-Audit** implements a clean HTTP `402 Payment Required` pay-per-call flow settled directly on **Stellar Testnet**:

```mermaid
sequenceDiagram
  participant Client as AI Agent Client
  participant API as OrbitPay-Audit Server
  participant Stellar as Stellar Testnet (Horizon)
  Client->>API: POST /quote { url }
  API-->>Client: 402 Payment Required { jobId, merchantAccountId, 0.5 XLM, memo: "AUDIT:<jobId>" }
  Client->>Stellar: Submit native XLM payment with memo
  Stellar-->>Client: txHash + ledger
  Client->>API: POST /audit/fulfill { jobId, txHash }
  API->>Stellar: Verify tx success, destination, asset, amount, memo & replay lock
  API-->>Client: 200 OK { on-chain receipt, deterministic JSON audit report }
```

## Live Stellar Testnet Verification Proof

Executed via `npm run demo:testnet` using ephemeral Friendbot-funded Testnet accounts (zero real funds; zero secret keys stored on disk — full JSON in [`testnet_proof.json`](./testnet_proof.json)):

- **Network:** `Test SDF Network ; September 2015` (Stellar Testnet)
- **Merchant Account ID:** `GD5IQ2I7WJ2VE5PDBBOLY7OYB667BLWACXLGNXNN3DE3QK3ET4YLH2CR`
- **Buyer Account ID:** `GAYKEENZ2IBP4LC5TLANTUOXY4BEWKOBYE5RDPSBYMWWL4E3SGBEDM66`
- **Transaction Hash:** `ab41f4daa022e3559be2a73372267c86ae603e810134a3d5dcf909d3e206441a`
- **Ledger:** `6346132`
- **Memo:** `AUDIT:32e1bb95`
- **Payment:** `0.5000000 XLM` (native)
- **Horizon API:** https://horizon-testnet.stellar.org/transactions/ab41f4daa022e3559be2a73372267c86ae603e810134a3d5dcf909d3e206441a
- **Explorer:** https://stellar.expert/explorer/testnet/tx/ab41f4daa022e3559be2a73372267c86ae603e810134a3d5dcf909d3e206441a

## Quickstart

Requires **Node.js >= 22.0.0** (tested on Node v24.22.3).

```bash
npm install
npm test
npm run demo:testnet   # creates fresh Friendbot Testnet accounts, pays 0.5 XLM, verifies on Horizon, writes testnet_proof.json
```

Run the HTTP pay-per-audit server:

```bash
STELLAR_MERCHANT_ACCOUNT=GD5IQ2I7WJ2VE5PDBBOLY7OYB667BLWACXLGNXNN3DE3QK3ET4YLH2CR npm start
```

## Delivery Plan Toward `2026-12-29 20:00 UTC`

- **2026-12-20 (Done):** Core HTTP 402 quote/verify/fulfill API, unit tests (`2/2 PASS`), live Stellar Testnet payment + Horizon verification proof (`testnet_proof.json`).
- **2026-12-25–26:** Add persistent quote/receipt ledger (SQLite/JSON) so server restarts preserve replay protection + add interactive web test page or CLI buyer script.
- **2026-12-27–28:** Optional Soroban Testnet receipt-registry contract (if Rust/Soroban toolchain available on a higher-disk machine) + record short demo clip.
- **2026-12-29 (Before 20:00 UTC):** Push public GitHub repo, verify live URL / explorer link, submit on DoraHacks with payout XLM address.

## What Is Honest / Not Yet Done

- Current quotes and replay-protection set (`usedTxHashes`) live in memory; restarting `src/server.ts` resets them (scheduled for persistent store before submission).
- Settlement uses native Testnet XLM payment verification via Horizon; no Soroban smart contract is deployed yet.
