import { buildModule } from '@nomicfoundation/hardhat-ignition/modules';

// Official cUSDCMock from the Zama testnet registry (BNB Smart Chain
// testnet, chain 97). Override with --parameters if the registry changes.
// See docs/RESEARCH.md. This is not cUSDT.
const OFFICIAL_CUSDC_MOCK = '0xbD875FBC6048461f703691793049Da082CeF9e78';

export default buildModule('VeilCreditModule', (m) => {
  const token = m.getParameter('token', OFFICIAL_CUSDC_MOCK);
  const veilCredit = m.contract('VeilCredit', [token]);

  return { veilCredit };
});
