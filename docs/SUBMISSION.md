# VeilCredit submission pack

Zama Developer Program Season 6, Zama track of the BNB Privacy Hackathon.
Internal submit target: 14 Jan 2027 23:59 WIB. Official deadline: 15 Jan 2027
23:59 UTC, which is 16 Jan 2027 06:59 WIB.

## Required links

- Codebase: https://github.com/mohrizwan570/VeilCredit
- App website: https://veilcredit-demo-570.netlify.app
- X post introducing the product: pending thread draft ready with video, demo and codebase links, publish attempt 25 Dec 2026 hit the X daily tweet limit, retry next day, tag @zama and @BNBCHAIN, use #ZamaDeveloperProgram.
- Video pitch, 3 minutes: https://youtu.be/v0ObTZYjW-A.

## Contract

- VeilCredit on BNB Smart Chain testnet, chain ID 97:
  0xeC4C10f20124F60B1CD39E889659c2b885e2590f
- Explorer: https://testnet.bscscan.com/address/0xeC4C10f20124F60B1CD39E889659c2b885e2590f
- Source verified on Sourcify:
  https://sourcify.dev/server/repo-ui/97/0xeC4C10f20124F60B1CD39E889659c2b885e2590f
- Pool token, official cUSDCMock, 6 decimals:
  0xbD875FBC6048461f703691793049Da082CeF9e78

## End to end proof, 22 Dec 2026, BSC testnet

Demo borrower wallet applied with encrypted revenue, obligations and
collateral. Decrypted own position: eligible, limit 21,000.

- Fund pool 5,000: 0xdce6743e9f31510d91c8d222f217723535d22e42b0af1ecdcd601b8b57cfc7ac
- Apply: 0x0c357072c99886517d361bf0eafac45d8f070222573f8116f3a65c837911ff05
- Draw 1,000: 0x50d95644863bb731a9dba5fb465c540a8385492ad965394ca40c221a226ce124
- Repay 500, outstanding 500: 0x2f9527b6e75efb6bccb91a70c325bce671472298ead304fdf8068f40be28a494
- Grant auditor: 0x2fc338281eeac32639524095bbe06d8172cfab7c4622672422284d4739dc8fc3

Amounts above are the demo inputs known to the borrower. Onchain, the
financial figures, limit, draw and outstanding balance stay encrypted.

## Judging criteria, where to look

- Use case: README, why confidentiality is essential for SME credit.
- Confidentiality design: docs/CONFIDENTIALITY.md, access matrix, public
  metadata, revert leakage resistance, threat model.
- Functionality: live demo plus the end to end proof above, 10 tests passing.
- UX: one step test token setup, encrypted apply, reveal own position with a
  short lived permit, draw, repay, auditor grant, explorer link per step.
- Mainnet readiness: honest limits in docs/CONFIDENTIALITY.md, no mainnet
  funds, testnet mock token clearly labelled, cUSDCMock is not cUSDT.

## Remaining checklist

1. Record the 3 minute video: problem, encrypted apply, reveal own limit,
   draw and repay, explorer without plaintext amounts, auditor disclosure: done 25 Dec 2026 video published.
2. Publish the X thread linking demo, codebase and video: publish thread retry after limit resets.
3. Submit on HackQuest with the four required links, verify status.
4. Monitor judging, finalists, winners, reward and distribution.
