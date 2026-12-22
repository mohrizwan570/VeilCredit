// End-to-end verification of VeilCredit on BNB Smart Chain testnet (chain 97).
//
// Runs the full demo flow with one funded testnet wallet:
// mint USDCMock, wrap into cUSDCMock, fund the pool, apply with encrypted
// financials, decrypt the own position, draw, repay, and grant an auditor.
//
// Usage:
//   PRIVATE_KEY=0x... node scripts/e2e-testnet.mjs [auditorAddress]
// The wallet needs a little tBNB for gas. Testnet only, tokens have no value.
// A fresh wallet is required for the apply step, because each borrower can
// apply only once. If the wallet already applied, the script verifies the
// existing position instead of applying again.
import { ZamaSDK } from "@zama-fhe/sdk";
import { bscTestnet as bscTestnetFhe } from "@zama-fhe/sdk/chains";
import { node } from "@zama-fhe/sdk/node";
import { createConfig } from "@zama-fhe/sdk/viem";
import {
  createPublicClient,
  createWalletClient,
  formatUnits,
  http,
  parseAbi,
  parseUnits,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { bscTestnet } from "viem/chains";

const RPC = process.env.BSC_TESTNET_RPC_URL ?? "https://data-seed-prebsc-2-s1.bnbchain.org:8545";
const VEILCREDIT = "0xeC4C10f20124F60B1CD39E889659c2b885e2590f";
const C_USDC_MOCK = "0xbD875FBC6048461f703691793049Da082CeF9e78";
const USDC_MOCK = "0xF468c93b4F9c5Fc72698d0674B7C5c61ceD124DC";
const DECIMALS = 6;
const units = (value) => parseUnits(value, DECIMALS);
const show = (value) =>
  typeof value === "bigint" ? formatUnits(value, DECIMALS) : String(value);

if (!process.env.PRIVATE_KEY) {
  console.error("Set PRIVATE_KEY to a funded BNB Smart Chain testnet wallet key.");
  process.exit(1);
}
const account = privateKeyToAccount(process.env.PRIVATE_KEY);
const auditor = process.argv[2];

const publicClient = createPublicClient({ chain: bscTestnet, transport: http(RPC) });
const walletClient = createWalletClient({ account, chain: bscTestnet, transport: http(RPC) });

const sdk = new ZamaSDK(
  createConfig({
    chains: [bscTestnetFhe],
    publicClient,
    walletClient,
    relayers: { [bscTestnetFhe.id]: node() },
    permitTTL: 1,
    transportKeyPairTTL: 86400,
  }),
);

const veilAbi = parseAbi([
  "function applyForCredit(bytes32,bytes32,bytes32,bytes,bytes,bytes)",
  "function draw(bytes32,bytes)",
  "function repay(bytes32,bytes)",
  "function fundPool(bytes32,bytes)",
  "function grantAuditor(address)",
  "function hasApplication(address) view returns (bool)",
  "function getLimit(address) view returns (bytes32)",
  "function getDrawn(address) view returns (bytes32)",
  "function getOutstanding(address) view returns (bytes32)",
  "function getEligible(address) view returns (bytes32)",
]);
const tokenAbi = parseAbi([
  "function setOperator(address,uint48)",
  "function isOperator(address,address) view returns (bool)",
  "function confidentialBalanceOf(address) view returns (bytes32)",
  "function wrap(address,uint256) returns (bytes32)",
]);
const usdcAbi = parseAbi([
  "function mint(address,uint256)",
  "function approve(address,uint256) returns (bool)",
  "function balanceOf(address) view returns (uint256)",
]);

async function send(label, request) {
  const hash = await walletClient.writeContract({ account, chain: bscTestnet, ...request });
  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  if (receipt.status !== "success") throw new Error(`${label} reverted: ${hash}`);
  console.log(`${label}: ${hash} (block ${receipt.blockNumber}, gas ${receipt.gasUsed})`);
  return hash;
}

async function encryptOne(value) {
  const result = await sdk.encrypt({
    values: [{ value, type: "euint64" }],
    contractAddress: VEILCREDIT,
    userAddress: account.address,
  });
  return { handle: result.encryptedValues[0], proof: result.inputProof };
}

async function decryptPosition(label) {
  const [limit, drawn, outstanding, eligible] = await Promise.all(
    ["getLimit", "getDrawn", "getOutstanding", "getEligible"].map((functionName) =>
      publicClient.readContract({
        address: VEILCREDIT,
        abi: veilAbi,
        functionName,
        args: [account.address],
      }),
    ),
  );
  const values = await sdk.decryption.decryptValues(
    [limit, drawn, outstanding, eligible].map((encryptedValue) => ({
      encryptedValue,
      contractAddress: VEILCREDIT,
    })),
  );
  const position = {
    eligible: values[eligible],
    limit: values[limit],
    drawn: values[drawn],
    outstanding: values[outstanding],
  };
  console.log(
    `${label}: eligible=${show(position.eligible)} limit=${show(position.limit)} ` +
      `drawn=${show(position.drawn)} outstanding=${show(position.outstanding)}`,
  );
  return position;
}

console.log(`Wallet: ${account.address}`);
console.log(`Chain: ${await publicClient.getChainId()}`);
const tbnb = await publicClient.getBalance({ address: account.address });
console.log(`tBNB: ${formatUnits(tbnb, 18)}`);
if (tbnb === 0n) throw new Error("Wallet has no tBNB for gas.");

// 1. Mint public USDCMock and wrap it into encrypted cUSDCMock. Skipped on
// reruns once the wallet already holds a confidential balance handle.
const ZERO_HANDLE = "0x0000000000000000000000000000000000000000000000000000000000000000";
const ownHandle = await publicClient.readContract({
  address: C_USDC_MOCK,
  abi: tokenAbi,
  functionName: "confidentialBalanceOf",
  args: [account.address],
});
if (ownHandle === ZERO_HANDLE) {
  await send("mint USDCMock 20000", {
    address: USDC_MOCK,
    abi: usdcAbi,
    functionName: "mint",
    args: [account.address, units("20000")],
  });
  await send("approve wrapper", {
    address: USDC_MOCK,
    abi: usdcAbi,
    functionName: "approve",
    args: [C_USDC_MOCK, units("20000")],
  });
  await send("wrap into cUSDCMock 20000", {
    address: C_USDC_MOCK,
    abi: tokenAbi,
    functionName: "wrap",
    args: [account.address, units("20000")],
  });
} else {
  console.log("Wallet already holds cUSDCMock, skipping mint and wrap.");
}

// 2. Authorize VeilCredit as token operator and fund the pool once.
const operator = await publicClient.readContract({
  address: C_USDC_MOCK,
  abi: tokenAbi,
  functionName: "isOperator",
  args: [account.address, VEILCREDIT],
});
if (!operator) {
  await send("setOperator VeilCredit 1h", {
    address: C_USDC_MOCK,
    abi: tokenAbi,
    functionName: "setOperator",
    args: [VEILCREDIT, Math.floor(Date.now() / 1000) + 3600],
  });
}
const poolHandle = await publicClient.readContract({
  address: C_USDC_MOCK,
  abi: tokenAbi,
  functionName: "confidentialBalanceOf",
  args: [VEILCREDIT],
});
if (poolHandle === ZERO_HANDLE) {
  const fund = await encryptOne(units("5000"));
  await send("fundPool 5000 (encrypted)", {
    address: VEILCREDIT,
    abi: veilAbi,
    functionName: "fundPool",
    args: [fund.handle, fund.proof],
  });
} else {
  console.log("Pool already funded, skipping fundPool.");
}

// 3. Apply with encrypted financials. Expected limit:
// min(70% of 30000 collateral, 3x (20000 - 8000) net cash flow) = 21000.
const applied = await publicClient.readContract({
  address: VEILCREDIT,
  abi: veilAbi,
  functionName: "hasApplication",
  args: [account.address],
});
if (!applied) {
  const [revenue, obligations, collateral] = await Promise.all([
    encryptOne(units("20000")),
    encryptOne(units("8000")),
    encryptOne(units("30000")),
  ]);
  await send("applyForCredit (encrypted)", {
    address: VEILCREDIT,
    abi: veilAbi,
    functionName: "applyForCredit",
    args: [
      revenue.handle,
      obligations.handle,
      collateral.handle,
      revenue.proof,
      obligations.proof,
      collateral.proof,
    ],
  });
} else {
  console.log("Wallet already applied, verifying the existing position.");
}

// 4. Decrypt the own position with a permit scoped to VeilCredit only.
await sdk.permits.grantPermit([VEILCREDIT]);
const afterApply = await decryptPosition("After apply");
if (!applied && afterApply.limit !== units("21000")) {
  throw new Error(`Expected limit 21000, got ${show(afterApply.limit)}`);
}

// 5. Draw 1000, then repay 500. Amounts stay encrypted onchain.
const draw = await encryptOne(units("1000"));
await send("draw 1000 (encrypted)", {
  address: VEILCREDIT,
  abi: veilAbi,
  functionName: "draw",
  args: [draw.handle, draw.proof],
});
const afterDraw = await decryptPosition("After draw");
if (afterDraw.outstanding !== afterApply.outstanding + units("1000")) {
  throw new Error(`Expected outstanding +1000, got ${show(afterDraw.outstanding)}`);
}

const repay = await encryptOne(units("500"));
await send("repay 500 (encrypted)", {
  address: VEILCREDIT,
  abi: veilAbi,
  functionName: "repay",
  args: [repay.handle, repay.proof],
});
const afterRepay = await decryptPosition("After repay");
if (afterRepay.outstanding !== afterDraw.outstanding - units("500")) {
  throw new Error(`Expected outstanding -500, got ${show(afterRepay.outstanding)}`);
}

// 6. Optional selective auditor disclosure.
if (auditor) {
  await send(`grantAuditor ${auditor}`, {
    address: VEILCREDIT,
    abi: veilAbi,
    functionName: "grantAuditor",
    args: [auditor],
  });
}

console.log("E2E OK: mint, wrap, fund, apply, decrypt, draw and repay verified on chain 97.");
