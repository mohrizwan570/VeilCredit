# VeilCredit

Confidential SME credit line on BNB Smart Chain testnet, built with Zama FHEVM for the Zama Developer Program Season 6 track of the BNB Privacy Hackathon.

A borrower submits revenue, existing obligations and collateral as encrypted inputs. The contract underwrites entirely under encryption:

```text
limit = min(70% of collateral, 3x monthly net cash flow)
```

The borrower can decrypt only their own limit, drawn amount and outstanding balance. Draws above the encrypted limit move zero instead of reverting, so the chain never reveals whether a draw succeeded by amount. An auditor sees the limit and outstanding balance only after the borrower grants selective disclosure.

## Why confidentiality is essential

SME revenue, obligations, collateral, credit limits and draw amounts are competitive intelligence. Publishing them on a public chain would make onchain credit unusable for real businesses. VeilCredit keeps every financial figure encrypted while the underwriting rules stay public and verifiable.

## Status

- Core contract `contracts/VeilCredit.sol`: encrypted application, underwriting, ERC-7984 pool custody, draw, repay, auditor grant. Only the amount the confidential token actually transfers is credited or debited, so over-limit draws and under-funded pools move an encrypted zero instead of reverting or creating unbacked debt.
- Pool token: official cUSDCMock on BNB Smart Chain testnet (`0xbD875FBC6048461f703691793049Da082CeF9e78`, verified onchain 19 Dec 2026: "Confidential USDC (Mock)", 6 decimals). It is not cUSDT. `contracts/mocks/MockConfidentialUSD.sol` is a clearly labelled demo mock for local tests only.
- Tests `test/VeilCredit.ts`: underwriting, real token draw and repay, over-limit and under-funded draws, over-repay cap, third-party ACL denial, auditor disclosure, minimum-limit boundary, extreme-input cap, re-application rejection. 10 tests passing including the template counter.
- Target network: BNB Smart Chain testnet, chain ID 97.
- Frontend `frontend/`: React and TypeScript with `@zama-fhe/sdk` and `@zama-fhe/react-sdk` bscTestnet preset. Connect wallet, mint and wrap test tokens in one step, apply with encrypted inputs, reveal your own position with a short-lived permit, draw, repay, fund the pool, grant an auditor, explorer links per transaction.
- Deployed 21 Dec 2026 on BNB Smart Chain testnet: [`0xeC4C10f20124F60B1CD39E889659c2b885e2590f`](https://testnet.bscscan.com/address/0xeC4C10f20124F60B1CD39E889659c2b885e2590f), source verified on [Sourcify](https://sourcify.dev/server/repo-ui/97/0xeC4C10f20124F60B1CD39E889659c2b885e2590f). The frontend defaults to this address.
- Confidentiality design, access matrix and threat model: `docs/CONFIDENTIALITY.md`.
- Live demo: https://veilcredit-demo-570.netlify.app (BNB Smart Chain testnet, chain ID 97).
- End to end verified on BSC testnet on 22 Dec 2026: pool funded, encrypted application approved with a decrypted limit of 21,000, draw of 1,000, repay of 500, outstanding 500, auditor grant recorded. Transaction hashes are listed in `docs/SUBMISSION.md`.
- Next milestones: 3 minute demo video, X thread, HackQuest submission before the internal target of 14 Jan 2027.

## Develop

```bash
npm install
npm run compile
npm test
```

Node.js 22.23.4 or later is required by the official FHEVM Hardhat template.

## Verify end to end on BSC testnet

With a testnet wallet that holds a little tBNB:

```bash
cd frontend
npm install
PRIVATE_KEY=0x... node scripts/e2e-testnet.mjs [auditorAddress]
```

The script mints USDCMock, wraps it into cUSDCMock, funds the pool, applies
with encrypted financials, decrypts the own position, draws, repays and
optionally grants an auditor, asserting the decrypted limit and outstanding
balance at each step. Use a fresh wallet for the apply step, because each
borrower can apply only once. Never use a mainnet key.

## Deploy to BSC testnet

Set `BSC_TESTNET_RPC_URL` and a testnet-only deployer key through the Hardhat keystore or environment, then:

```bash
npm run deploy:bsc-testnet
```

Never use a mainnet key. See `docs/RESEARCH.md` for verified network addresses and `docs/ROADMAP.md` for the build schedule.
