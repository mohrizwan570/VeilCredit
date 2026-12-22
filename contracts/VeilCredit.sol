// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {FHE, ebool, euint64, externalEuint64} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaMultiChainConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {IERC7984} from "@openzeppelin/confidential-contracts/interfaces/IERC7984.sol";

/// @title VeilCredit
/// @notice Confidential SME credit line. Revenue, obligations, collateral,
///         credit limit, drawn amount and outstanding balance stay encrypted.
///         Draws and repayments move real ERC-7984 confidential tokens
///         (official cUSDCMock on BNB Smart Chain testnet, or the clearly
///         labelled demo mock in local tests).
/// @dev Amounts use 6-decimal base units, matching ERC-7984 confidential
///      stablecoins. Encrypted conditions never control `if`/`require`/
///      `revert`: outcomes are chosen with FHE.select and over-limit or
///      under-funded draws move an encrypted zero instead of reverting, so
///      the result does not leak through transaction success or failure.
///      Public metadata (addresses, timing, function called, events) is not
///      hidden and is documented as such.
contract VeilCredit is ZamaMultiChainConfig {
    struct Position {
        euint64 limit;
        euint64 drawn;
        euint64 outstanding;
        ebool eligible;
        bool exists;
    }

    /// @notice Minimum encrypted limit, in base units, for eligibility.
    uint64 public constant MIN_LIMIT = 100_000_000; // 100.000000

    /// @notice Inputs are capped at 1e15 base units (1,000,000,000.000000)
    ///         before any multiplication, so encrypted arithmetic cannot
    ///         wrap around euint64.
    uint64 public constant MAX_INPUT = 1_000_000_000_000_000;

    /// @notice ERC-7984 confidential token held by the lending pool.
    IERC7984 public immutable token;

    mapping(address => Position) private _positions;

    event ApplicationProcessed(address indexed borrower);
    event PoolFunded(address indexed lender);
    event DrawProcessed(address indexed borrower);
    event RepayProcessed(address indexed borrower);
    event AuditorGranted(address indexed borrower, address indexed auditor);

    constructor(address token_) {
        require(token_ != address(0), "zero token");
        token = IERC7984(token_);
    }

    /// @notice Fund the lending pool with confidential tokens.
    /// @dev The lender must first call `token.setOperator(address(this), until)`.
    ///      Only the amount the token actually moves enters the pool; an
    ///      under-funded transfer moves an encrypted zero.
    function fundPool(externalEuint64 amountInput, bytes calldata inputProof) external {
        euint64 amount = FHE.fromExternal(amountInput, inputProof);
        FHE.allowTransient(amount, address(token));
        token.confidentialTransferFrom(msg.sender, address(this), amount);
        emit PoolFunded(msg.sender);
    }

    /// @notice Submit an encrypted credit application. One application per
    ///         borrower: re-applying cannot erase an outstanding balance.
    /// @dev Limit = min(70% of collateral, 3x monthly net cash flow).
    ///      Net cash flow is floored at zero with FHE.select, so an
    ///      over-obligated applicant gets a zero limit without any
    ///      plaintext branch leaking the outcome.
    function applyForCredit(
        externalEuint64 revenueInput,
        externalEuint64 obligationsInput,
        externalEuint64 collateralInput,
        bytes calldata revenueProof,
        bytes calldata obligationsProof,
        bytes calldata collateralProof
    ) external {
        Position storage position = _positions[msg.sender];
        require(!position.exists, "already applied");

        euint64 cap = FHE.asEuint64(MAX_INPUT);
        euint64 revenue = FHE.min(FHE.fromExternal(revenueInput, revenueProof), cap);
        euint64 obligations = FHE.min(FHE.fromExternal(obligationsInput, obligationsProof), cap);
        euint64 collateral = FHE.min(FHE.fromExternal(collateralInput, collateralProof), cap);

        euint64 zero = FHE.asEuint64(0);
        ebool solvent = FHE.ge(revenue, obligations);
        euint64 netCashFlow = FHE.select(solvent, FHE.sub(revenue, obligations), zero);

        euint64 collateralCap = FHE.mulDiv(collateral, 70, 100);
        euint64 cashFlowCap = FHE.mul(netCashFlow, FHE.asEuint64(3));
        euint64 rawLimit = FHE.min(collateralCap, cashFlowCap);

        ebool eligible = FHE.ge(rawLimit, FHE.asEuint64(MIN_LIMIT));
        euint64 limit = FHE.select(eligible, rawLimit, zero);

        position.limit = limit;
        position.drawn = zero;
        position.outstanding = zero;
        position.eligible = eligible;
        position.exists = true;

        _allowPosition(position, msg.sender);
        emit ApplicationProcessed(msg.sender);
    }

    /// @notice Draw confidential tokens against the encrypted limit.
    /// @dev The requested amount is first clamped by the encrypted limit
    ///      check, then the pool token moves what it can. Only the amount
    ///      the token actually transfers is credited as outstanding, so an
    ///      over-limit request or an under-funded pool moves zero instead
    ///      of reverting or creating unbacked debt.
    function draw(externalEuint64 amountInput, bytes calldata inputProof) external {
        Position storage position = _positions[msg.sender];
        require(position.exists, "no application");

        euint64 amount = FHE.fromExternal(amountInput, inputProof);
        euint64 newOutstanding = FHE.add(position.outstanding, amount);
        ebool withinLimit = FHE.le(newOutstanding, position.limit);
        euint64 requested = FHE.select(withinLimit, amount, FHE.asEuint64(0));

        FHE.allowTransient(requested, address(token));
        euint64 moved = token.confidentialTransfer(msg.sender, requested);

        position.drawn = FHE.add(position.drawn, moved);
        position.outstanding = FHE.add(position.outstanding, moved);

        _allowPosition(position, msg.sender);
        emit DrawProcessed(msg.sender);
    }

    /// @notice Repay confidential tokens up to the encrypted outstanding
    ///         balance. The borrower must first set this contract as an
    ///         operator on the token. Only the amount actually pulled
    ///         reduces the outstanding balance.
    function repay(externalEuint64 amountInput, bytes calldata inputProof) external {
        Position storage position = _positions[msg.sender];
        require(position.exists, "no application");

        euint64 amount = FHE.fromExternal(amountInput, inputProof);
        euint64 due = FHE.min(amount, position.outstanding);

        FHE.allowTransient(due, address(token));
        euint64 paid = token.confidentialTransferFrom(msg.sender, address(this), due);

        position.outstanding = FHE.sub(position.outstanding, paid);

        _allowPosition(position, msg.sender);
        emit RepayProcessed(msg.sender);
    }

    /// @notice Selectively disclose the current limit and outstanding
    ///         balance handles to an auditor chosen by the borrower.
    /// @dev FHEVM ACL grants cannot be revoked for a handle that was
    ///      already shared. Handles created by later draws or repayments
    ///      are new and are not shared unless the borrower grants again.
    function grantAuditor(address auditor) external {
        Position storage position = _positions[msg.sender];
        require(position.exists, "no application");
        require(auditor != address(0), "zero auditor");

        FHE.allow(position.limit, auditor);
        FHE.allow(position.outstanding, auditor);
        emit AuditorGranted(msg.sender, auditor);
    }

    function hasApplication(address borrower) external view returns (bool) {
        return _positions[borrower].exists;
    }

    function getLimit(address borrower) external view returns (euint64) {
        return _positions[borrower].limit;
    }

    function getDrawn(address borrower) external view returns (euint64) {
        return _positions[borrower].drawn;
    }

    function getOutstanding(address borrower) external view returns (euint64) {
        return _positions[borrower].outstanding;
    }

    function getEligible(address borrower) external view returns (ebool) {
        return _positions[borrower].eligible;
    }

    function _allowPosition(Position storage position, address borrower) private {
        FHE.allowThis(position.limit);
        FHE.allowThis(position.drawn);
        FHE.allowThis(position.outstanding);
        FHE.allowThis(position.eligible);
        FHE.allow(position.limit, borrower);
        FHE.allow(position.drawn, borrower);
        FHE.allow(position.outstanding, borrower);
        FHE.allow(position.eligible, borrower);
    }
}
