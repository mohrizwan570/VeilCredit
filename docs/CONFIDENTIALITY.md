# Confidentiality design, matrix and threat model

VeilCredit keeps SME financial data encrypted on BNB Smart Chain testnet
while the credit rules stay public. This document states exactly what is
encrypted, who can decrypt it, what remains public, and where the honest
limits are. Nothing here claims privacy the design does not provide.

## What is encrypted

All amounts use 6-decimal base units and `euint64` handles:

- Application inputs: monthly revenue, existing obligations, collateral.
  They are encrypted in the client with an input proof and are never stored
  as plaintext. The contract only keeps the derived position.
- Credit limit: `min(70% of collateral, 3x monthly net cash flow)`, computed
  under encryption. Below the public minimum of 100, the encrypted limit is
  zero.
- Eligibility flag (`ebool`), total drawn and outstanding balance.
- Pool custody, draws and repayments move ERC-7984 cUSDCMock, so transfer
  amounts and confidential balances stay encrypted end to end.

## Who can decrypt what

| Data | Borrower | Lender or pool funder | Auditor | Public |
| --- | --- | --- | --- | --- |
| Revenue, obligations, collateral | Own inputs only, offchain | No | No | No |
| Credit limit | Yes, own permit | No | Only after borrower grant | No |
| Eligibility | Yes, own permit | No | No | No |
| Drawn and outstanding | Yes, own permit | No | Outstanding only, after grant | No |
| cUSDCMock balance | Own balance only | Own balance only | No | No |
| Pool total | No | No | No | No |

Access control is the FHEVM ACL. Every position handle is allowed to the
contract itself and to the borrower. Nobody else is granted by default.
`grantAuditor` adds one auditor address to the current limit and outstanding
handles only.

Decryption in the frontend uses a permit that is requested on click, scoped
to the VeilCredit contract only, and expires after one day. A permit that
names no contracts would cover every contract, so the app never requests one.

## What stays public

Metadata is not hidden, by design and by the nature of a public chain:

- Wallet addresses of borrower, lender and auditor, and the fact that they
  interacted with VeilCredit.
- Transaction timing, the function called, gas used and event names:
  `ApplicationProcessed`, `PoolFunded`, `DrawProcessed`, `RepayProcessed`,
  `AuditorGranted`. Events carry addresses only, never amounts.
- The public rules: the underwriting formula, the minimum limit, the input
  cap, and the contract source.
- Public USDCMock mint, approve and wrap amounts before wrapping. Once
  wrapped into cUSDCMock, amounts and balances are encrypted. A user who
  wants to hide the wrap size should wrap a round amount larger than the
  credit they expect to use.

## Leak resistance in the contract

- Encrypted conditions never control `if`, `require` or `revert`. Outcomes
  are chosen with `FHE.select`. An over-limit draw, an under-funded pool and
  an over-obligated application all succeed as transactions and move or set
  an encrypted zero, so success or failure reveals nothing about the amount.
- Only the amount the confidential token actually transfers is credited as
  outstanding or debited on repay. The contract cannot create unbacked debt
  or forgive debt that was not repaid.
- Inputs are capped at 1e15 base units before any multiplication, so
  encrypted arithmetic cannot wrap around `euint64` and produce a false
  large limit.
- One application per borrower. Re-applying cannot erase an outstanding
  balance.
- No value is made publicly decryptable. There is no public decryption path
  for limits, balances or eligibility.

## Threat model and honest limits

- **Competitor or chain analyst.** Sees addresses, timing and function
  names, but no revenue, obligations, collateral, limit, draw or repay
  amount. Residual risk: address reuse links a business identity to its
  borrowing activity, and timing correlation can hint at cash-flow stress.
  A production version should encourage fresh addresses per facility.
- **Lender.** Funds the pool without learning any borrower limit or
  outstanding balance. Residual risk: the lender knows its own funding
  amount and can watch draw timing. Aggregate pool reporting for lenders is
  future work and must use encrypted aggregation, not per-borrower data.
- **Auditor.** Sees only the limit and outstanding handles the borrower
  granted. FHEVM ACL grants cannot be revoked for a handle that was already
  shared. Handles created by later draws or repayments are new and stay
  private unless the borrower grants again. The UI states this before the
  grant transaction.
- **Borrower cheating.** Inputs are self-reported. Encryption proves the
  computation, not the truth of revenue or collateral. A production version
  needs attested inputs, for example signed accounting data or tokenized
  receivables locked as collateral, before real funds rely on the limit.
- **Operator approval.** Repay and pool funding require VeilCredit as a
  token operator. The frontend sets a one-hour expiry, and the contract can
  only pull up to the encrypted outstanding balance or the encrypted funding
  amount the user submitted. Users should still keep operator windows short.
- **Permit and transport key.** Whoever holds a decryption permit together
  with its transport private key can decrypt what the permit covers until it
  expires. Permits are scoped to VeilCredit and expire in one day.
- **Relayer and protocol trust.** Input proofs and user decryption go through
  the Zama relayer and KMS threshold network. Availability of decryption
  depends on that infrastructure. The contract itself never sees plaintext.
- **Testnet scope.** This deployment is BNB Smart Chain testnet with
  cUSDCMock, which has no financial value. It is not cUSDT and not a mainnet
  product. Mainnet readiness still needs attested inputs, aggregate lender
  reporting, liquidation or default handling, an independent audit, and the
  Zama Protocol live on BNB Smart Chain mainnet.

## Verification

- Unit tests cover underwriting, boundary limits, over-limit and
  under-funded draws, over-repay, third-party ACL denial, auditor
  disclosure, extreme inputs and re-application rejection.
- `frontend/scripts/e2e-testnet.mjs` runs the full flow on chain 97: mint,
  wrap, fund, apply, decrypt own position, draw, repay and auditor grant,
  asserting the decrypted limit and outstanding balance at each step.
