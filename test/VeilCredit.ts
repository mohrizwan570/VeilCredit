import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { network } from 'hardhat';

const UNIT = 1_000_000n;
const OPERATOR_UNTIL = 4_102_444_800; // 2100-01-01, test operator expiry

void describe('VeilCredit', async function () {
  const connection = await network.create();
  const { fhevm, viem } = connection;
  const [lender, borrower, auditor, stranger] = await viem.getWalletClients();

  async function deploy() {
    const token = await viem.deployContract('MockConfidentialUSD');
    const credit = await viem.deployContract('VeilCredit', [token.address]);
    return { token, credit };
  }

  async function encrypt(value: bigint, contractAddress: string, userAddress: string) {
    return fhevm.helpers.encryptUint64({ value, contractAddress, userAddress });
  }

  async function decrypt(handle: `0x${string}`, contractAddress: string, userAddress: string) {
    return fhevm.helpers.decryptUint64({ euint64: handle, contractAddress, userAddress });
  }

  async function apply(
    credit: Awaited<ReturnType<typeof deploy>>['credit'],
    revenue: bigint,
    obligations: bigint,
    collateral: bigint,
  ) {
    const r = await encrypt(revenue, credit.address, borrower.account.address);
    const o = await encrypt(obligations, credit.address, borrower.account.address);
    const c = await encrypt(collateral, credit.address, borrower.account.address);
    await credit.write.applyForCredit(
      [r.externalEuint64, o.externalEuint64, c.externalEuint64, r.inputProof, o.inputProof, c.inputProof],
      { account: borrower.account },
    );
  }

  async function fundPool(
    token: Awaited<ReturnType<typeof deploy>>['token'],
    credit: Awaited<ReturnType<typeof deploy>>['credit'],
    amount: bigint,
  ) {
    await token.write.mint([lender.account.address, amount]);
    await token.write.setOperator([credit.address, OPERATOR_UNTIL], { account: lender.account });
    const enc = await encrypt(amount, credit.address, lender.account.address);
    await credit.write.fundPool([enc.externalEuint64, enc.inputProof], { account: lender.account });
  }

  async function tokenBalance(token: Awaited<ReturnType<typeof deploy>>['token'], holder: `0x${string}`) {
    const handle = await token.read.confidentialBalanceOf([holder]);
    return decrypt(handle, token.address, holder);
  }

  void it('underwrites, draws real confidential tokens and repays', async function () {
    const { token, credit } = await deploy();
    await fundPool(token, credit, 50_000n * UNIT);

    // Revenue 10,000, obligations 4,000, collateral 20,000.
    // Net cash flow 6,000 x3 = 18,000 cap. Collateral cap 70% = 14,000.
    await apply(credit, 10_000n * UNIT, 4_000n * UNIT, 20_000n * UNIT);

    assert.equal(await credit.read.hasApplication([borrower.account.address]), true);
    assert.equal(
      await decrypt(await credit.read.getLimit([borrower.account.address]), credit.address, borrower.account.address),
      14_000n * UNIT,
    );
    assert.equal(
      await fhevm.helpers.decryptBool({
        ebool: await credit.read.getEligible([borrower.account.address]),
        contractAddress: credit.address,
        userAddress: borrower.account.address,
      }),
      true,
    );

    const drawAmount = await encrypt(5_000n * UNIT, credit.address, borrower.account.address);
    await credit.write.draw([drawAmount.externalEuint64, drawAmount.inputProof], {
      account: borrower.account,
    });
    assert.equal(await tokenBalance(token, borrower.account.address), 5_000n * UNIT);
    assert.equal(
      await decrypt(
        await credit.read.getOutstanding([borrower.account.address]),
        credit.address,
        borrower.account.address,
      ),
      5_000n * UNIT,
    );

    // Over-limit draw moves zero instead of reverting.
    const tooMuch = await encrypt(20_000n * UNIT, credit.address, borrower.account.address);
    await credit.write.draw([tooMuch.externalEuint64, tooMuch.inputProof], {
      account: borrower.account,
    });
    assert.equal(await tokenBalance(token, borrower.account.address), 5_000n * UNIT);
    assert.equal(
      await decrypt(
        await credit.read.getOutstanding([borrower.account.address]),
        credit.address,
        borrower.account.address,
      ),
      5_000n * UNIT,
    );

    // Repay pulls tokens back; over-repay is capped at the outstanding.
    await token.write.setOperator([credit.address, OPERATOR_UNTIL], { account: borrower.account });
    const repayAmount = await encrypt(2_000n * UNIT, credit.address, borrower.account.address);
    await credit.write.repay([repayAmount.externalEuint64, repayAmount.inputProof], {
      account: borrower.account,
    });
    assert.equal(await tokenBalance(token, borrower.account.address), 3_000n * UNIT);
    assert.equal(
      await decrypt(
        await credit.read.getOutstanding([borrower.account.address]),
        credit.address,
        borrower.account.address,
      ),
      3_000n * UNIT,
    );

    const overRepay = await encrypt(99_000n * UNIT, credit.address, borrower.account.address);
    await credit.write.repay([overRepay.externalEuint64, overRepay.inputProof], {
      account: borrower.account,
    });
    assert.equal(await tokenBalance(token, borrower.account.address), 0n);
    assert.equal(
      await decrypt(
        await credit.read.getOutstanding([borrower.account.address]),
        credit.address,
        borrower.account.address,
      ),
      0n,
    );
  });

  void it('gives an over-obligated applicant a zero limit', async function () {
    const { credit } = await deploy();
    await apply(credit, 1_000n * UNIT, 9_000n * UNIT, 20_000n * UNIT);
    assert.equal(
      await decrypt(await credit.read.getLimit([borrower.account.address]), credit.address, borrower.account.address),
      0n,
    );
  });

  void it('draws zero from an under-funded pool without creating debt', async function () {
    const { credit } = await deploy();
    await apply(credit, 10_000n * UNIT, 4_000n * UNIT, 20_000n * UNIT);
    const drawAmount = await encrypt(1_000n * UNIT, credit.address, borrower.account.address);
    await credit.write.draw([drawAmount.externalEuint64, drawAmount.inputProof], {
      account: borrower.account,
    });
    assert.equal(
      await decrypt(
        await credit.read.getOutstanding([borrower.account.address]),
        credit.address,
        borrower.account.address,
      ),
      0n,
    );
    assert.equal(
      await decrypt(await credit.read.getDrawn([borrower.account.address]), credit.address, borrower.account.address),
      0n,
    );
  });

  void it('keeps the limit private from third parties, discloses to a granted auditor', async function () {
    const { credit } = await deploy();
    await apply(credit, 10_000n * UNIT, 4_000n * UNIT, 20_000n * UNIT);
    const limitHandle = await credit.read.getLimit([borrower.account.address]);

    await assert.rejects(decrypt(limitHandle, credit.address, stranger.account.address));
    await assert.rejects(decrypt(limitHandle, credit.address, auditor.account.address));

    await credit.write.grantAuditor([auditor.account.address], { account: borrower.account });
    assert.equal(await decrypt(limitHandle, credit.address, auditor.account.address), 14_000n * UNIT);
    // The stranger still cannot read it after the auditor grant.
    await assert.rejects(decrypt(limitHandle, credit.address, stranger.account.address));
  });

  void it('applies the minimum-limit boundary exactly', async function () {
    const atMin = await deploy();
    // 70% of 142,857,143 base units floors to exactly MIN_LIMIT (100.000000).
    await apply(atMin.credit, 100n * UNIT, 0n, 142_857_143n);
    assert.equal(
      await decrypt(
        await atMin.credit.read.getLimit([borrower.account.address]),
        atMin.credit.address,
        borrower.account.address,
      ),
      100_000_000n,
    );

    const belowMin = await deploy();
    await apply(belowMin.credit, 100n * UNIT, 0n, 142_857_142n);
    assert.equal(
      await decrypt(
        await belowMin.credit.read.getLimit([borrower.account.address]),
        belowMin.credit.address,
        borrower.account.address,
      ),
      0n,
    );
    assert.equal(
      await fhevm.helpers.decryptBool({
        ebool: await belowMin.credit.read.getEligible([borrower.account.address]),
        contractAddress: belowMin.credit.address,
        userAddress: borrower.account.address,
      }),
      false,
    );
  });

  void it('caps extreme inputs instead of overflowing euint64', async function () {
    const { credit } = await deploy();
    const max = 2n ** 64n - 1n;
    await apply(credit, max, 0n, max);
    // Inputs cap at 1e15; limit = min(70% of 1e15, 3 x 1e15) = 7e14.
    assert.equal(
      await decrypt(await credit.read.getLimit([borrower.account.address]), credit.address, borrower.account.address),
      700_000_000_000_000n,
    );
  });

  void it('rejects re-application, draw without application and zero auditor', async function () {
    const { credit } = await deploy();
    const drawAmount = await encrypt(1n * UNIT, credit.address, borrower.account.address);
    await assert.rejects(
      credit.write.draw([drawAmount.externalEuint64, drawAmount.inputProof], {
        account: borrower.account,
      }),
    );

    await apply(credit, 10_000n * UNIT, 4_000n * UNIT, 20_000n * UNIT);
    await assert.rejects(apply(credit, 10_000n * UNIT, 0n, 20_000n * UNIT));
    await assert.rejects(
      credit.write.grantAuditor(['0x0000000000000000000000000000000000000000'], {
        account: borrower.account,
      }),
    );
  });
});
