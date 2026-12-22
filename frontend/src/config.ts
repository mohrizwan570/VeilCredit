import { createConfig as createZamaConfig } from "@zama-fhe/react-sdk/wagmi";
import { bscTestnet as bscTestnetFhe } from "@zama-fhe/sdk/chains";
import { web } from "@zama-fhe/sdk/web";
import { http, type Address } from "viem";
import { bscTestnet } from "viem/chains";
import { createConfig, injected } from "wagmi";

export const wagmiConfig = createConfig({
  chains: [bscTestnet],
  connectors: [injected()],
  transports: {
    [bscTestnet.id]: http("https://data-seed-prebsc-2-s1.bnbchain.org:8545"),
  },
});

export const zamaConfig = createZamaConfig({
  chains: [bscTestnetFhe],
  wagmiConfig,
  relayers: { [bscTestnetFhe.id]: web() },
  // Short-lived decryption permits, scoped per grant to VeilCredit only.
  permitTTL: 1,
  transportKeyPairTTL: 86400,
});

// Deployed on BNB Smart Chain testnet (chain 97) on 21 Dec 2026.
// Override with VITE_VEILCREDIT_ADDRESS for a redeploy.
const rawContract =
  (import.meta.env.VITE_VEILCREDIT_ADDRESS as string | undefined) ??
  "0xeC4C10f20124F60B1CD39E889659c2b885e2590f";
export const VEILCREDIT_ADDRESS: Address | undefined =
  rawContract && /^0x[0-9a-fA-F]{40}$/.test(rawContract) ? (rawContract as Address) : undefined;

export const TOKEN_ADDRESS = (import.meta.env.VITE_TOKEN_ADDRESS ??
  "0xbD875FBC6048461f703691793049Da082CeF9e78") as Address;

// Public USDCMock under cUSDCMock, from the official testnet registry.
// Verified onchain 22 Dec 2026: underlying() of cUSDCMock returns this
// address, rate 1, both 6 decimals, mint open for demo funding.
export const UNDERLYING_ADDRESS = (import.meta.env.VITE_UNDERLYING_ADDRESS ??
  "0xF468c93b4F9c5Fc72698d0674B7C5c61ceD124DC") as Address;

export const EXPLORER = "https://testnet.bscscan.com";
