# VeilCredit frontend

React and TypeScript demo for VeilCredit on BNB Smart Chain testnet (chain ID 97),
built with `@zama-fhe/sdk` and `@zama-fhe/react-sdk` 3.9.2, wagmi, and viem.
The Zama config uses the official `bscTestnet` preset and the web relayer.

## Run

```bash
npm install
cp .env.example .env   # set VITE_VEILCREDIT_ADDRESS after deploy
npm run dev
npm run build
```

## Flow

1. Connect an injected wallet and switch to BNB Smart Chain testnet.
2. Apply: revenue, obligations, and collateral are encrypted in the browser with
   `useEncrypt`, one input proof per value, bound to the VeilCredit contract and
   the borrower address.
3. Reveal: the decryption permit is requested only on click, covers VeilCredit
   only, and expires in one day (`permitTTL: 1`). Limit, drawn, outstanding, and
   eligibility handles are decrypted with `useDecryptValues`.
4. Draw and repay move ERC-7984 cUSDCMock. Repay and pool funding first need
   VeilCredit set as token operator, one hour at a time from this UI.
5. Grant an auditor selective access to the current limit and outstanding handles.
6. Every transaction links to testnet.bscscan.com, where amounts stay encrypted.

Private state is never shown before the permit click, and the SDK clears
credentials when the connected account changes.
