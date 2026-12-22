// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.27;

import {FHE} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaMultiChainConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {ERC7984} from "@openzeppelin/confidential-contracts/token/ERC7984/ERC7984.sol";

/// @title MockConfidentialUSD
/// @notice TESTNET DEMO MOCK ONLY. A clearly labelled ERC-7984 confidential
///         stablecoin mock with an open mint, used for local tests and as a
///         fallback demo token. It is NOT cUSDT and NOT the official
///         cUSDCMock from the Zama testnet registry. On BNB Smart Chain
///         testnet the preferred VeilCredit pool token is the official
///         cUSDCMock (see docs/RESEARCH.md).
contract MockConfidentialUSD is ERC7984, ZamaMultiChainConfig {
    constructor() ERC7984("Mock Confidential USD (testnet demo)", "mcUSD", "") {}

    /// @notice Open testnet mint. The amount is a public faucet parameter;
    ///         the resulting balance handle stays encrypted.
    function mint(address to, uint64 amount) external {
        _mint(to, FHE.asEuint64(amount));
    }
}
