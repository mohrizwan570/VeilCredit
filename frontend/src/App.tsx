import {
  useDecryptValues,
  useEncrypt,
  useGrantPermit,
  useHasPermit,
} from "@zama-fhe/react-sdk";
import { useMemo, useState } from "react";
import { formatUnits, isAddress, parseUnits, type Address, type Hex } from "viem";
import { bscTestnet } from "viem/chains";
import {
  useAccount,
  useConnect,
  useDisconnect,
  usePublicClient,
  useReadContract,
  useSwitchChain,
  useWaitForTransactionReceipt,
  useWriteContract,
} from "wagmi";
import { erc7984Abi, usdcMockAbi, veilCreditAbi } from "./abi";
import { EXPLORER, TOKEN_ADDRESS, UNDERLYING_ADDRESS, VEILCREDIT_ADDRESS } from "./config";

const DECIMALS = 6;

function short(address?: string) {
  return address ? `${address.slice(0, 6)}...${address.slice(-4)}` : "";
}

function amount(value: string): bigint {
  return parseUnits(value || "0", DECIMALS);
}

function show(value: unknown): string {
  if (value === undefined || value === null) return "encrypted";
  if (typeof value === "boolean") return value ? "yes" : "no";
  if (typeof value === "bigint") return formatUnits(value, DECIMALS);
  return String(value);
}

export function App() {
  const { address, chainId, isConnected } = useAccount();
  const { connect, connectors, isPending: connecting } = useConnect();
  const { disconnect } = useDisconnect();
  const { switchChain, isPending: switching } = useSwitchChain();
  const { writeContractAsync } = useWriteContract();
  const publicClient = usePublicClient({ chainId: bscTestnet.id });
  const encrypt = useEncrypt();
  const grantPermit = useGrantPermit();

  const [revenue, setRevenue] = useState("20000");
  const [obligations, setObligations] = useState("8000");
  const [collateral, setCollateral] = useState("30000");
  const [drawAmount, setDrawAmount] = useState("1000");
  const [repayAmount, setRepayAmount] = useState("500");
  const [fundAmount, setFundAmount] = useState("5000");
  const [auditor, setAuditor] = useState("");
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [txHash, setTxHash] = useState<Hex | undefined>();
  const [reveal, setReveal] = useState(false);

  const contract = VEILCREDIT_ADDRESS;
  const ready = Boolean(contract && address && chainId === bscTestnet.id);
  const receipt = useWaitForTransactionReceipt({ hash: txHash });

  const hasApplication = useReadContract({
    address: contract,
    abi: veilCreditAbi,
    functionName: "hasApplication",
    args: address ? [address] : undefined,
    query: { enabled: ready },
  });
  const applied = hasApplication.data === true;

  const handle = (functionName: "getLimit" | "getDrawn" | "getOutstanding" | "getEligible") =>
    useReadContract({
      address: contract,
      abi: veilCreditAbi,
      functionName,
      args: address ? [address] : undefined,
      query: { enabled: ready && applied },
    });
  const limit = handle("getLimit");
  const drawn = handle("getDrawn");
  const outstanding = handle("getOutstanding");
  const eligible = handle("getEligible");

  const isOperator = useReadContract({
    address: TOKEN_ADDRESS,
    abi: erc7984Abi,
    functionName: "isOperator",
    args: address && contract ? [address, contract] : undefined,
    query: { enabled: ready },
  });

  const usdcBalance = useReadContract({
    address: UNDERLYING_ADDRESS,
    abi: usdcMockAbi,
    functionName: "balanceOf",
    args: address ? [address] : undefined,
    query: { enabled: ready },
  });

  const permit = useHasPermit(
    { contractAddresses: contract ? [contract] : [] },
    { enabled: ready },
  );

  const decryptInputs = useMemo(() => {
    if (!contract) return [];
    return [limit.data, drawn.data, outstanding.data, eligible.data]
      .filter((value): value is Hex => Boolean(value))
      .map((encryptedValue) => ({ encryptedValue, contractAddress: contract }));
  }, [contract, limit.data, drawn.data, outstanding.data, eligible.data]);

  const decrypted = useDecryptValues(decryptInputs, {
    enabled: ready && applied && reveal && permit.data === true && decryptInputs.length > 0,
  });

  async function run(label: string, action: () => Promise<Hex>) {
    setBusy(label);
    setError("");
    setStatus(`${label}...`);
    try {
      const hash = await action();
      setTxHash(hash);
      setStatus(`${label} submitted. Waiting for confirmation on BNB Smart Chain testnet.`);
      setReveal(false);
      await hasApplication.refetch();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
      setStatus("");
    } finally {
      setBusy("");
    }
  }

  async function encryptOne(value: bigint) {
    if (!contract || !address) throw new Error("Connect a wallet on BNB Smart Chain testnet first.");
    const result = await encrypt.mutateAsync({
      values: [{ value, type: "euint64" }],
      contractAddress: contract,
      userAddress: address,
    });
    return { handle: result.encryptedValues[0], proof: result.inputProof };
  }

  async function apply() {
    if (!contract) return;
    await run("Encrypting application and submitting", async () => {
      const [rev, obl, col] = await Promise.all([
        encryptOne(amount(revenue)),
        encryptOne(amount(obligations)),
        encryptOne(amount(collateral)),
      ]);
      return writeContractAsync({
        address: contract,
        abi: veilCreditAbi,
        functionName: "applyForCredit",
        args: [rev.handle, obl.handle, col.handle, rev.proof, obl.proof, col.proof],
      });
    });
  }

  async function drawOrRepay(kind: "draw" | "repay" | "fundPool", value: string) {
    if (!contract) return;
    await run(
      kind === "draw" ? "Drawing" : kind === "repay" ? "Repaying" : "Funding pool",
      async () => {
        const encrypted = await encryptOne(amount(value));
        return writeContractAsync({
          address: contract,
          abi: veilCreditAbi,
          functionName: kind,
          args: [encrypted.handle, encrypted.proof],
        });
      },
    );
  }

  async function makeOperator() {
    if (!contract) return;
    await run("Authorizing VeilCredit as token operator for one hour", async () =>
      writeContractAsync({
        address: TOKEN_ADDRESS,
        abi: erc7984Abi,
        functionName: "setOperator",
        args: [contract, Math.floor(Date.now() / 1000) + 3600],
      }),
    );
  }

  async function grantAuditor() {
    if (!contract || !isAddress(auditor)) {
      setError("Enter a valid auditor address.");
      return;
    }
    await run("Granting selective auditor access", async () =>
      writeContractAsync({
        address: contract,
        abi: veilCreditAbi,
        functionName: "grantAuditor",
        args: [auditor as Address],
      }),
    );
  }

  async function getTestTokens() {
    if (!address || !publicClient) return;
    const total = amount("20000");
    await run("Minting USDCMock, approving and wrapping into cUSDCMock", async () => {
      const mintHash = await writeContractAsync({
        address: UNDERLYING_ADDRESS,
        abi: usdcMockAbi,
        functionName: "mint",
        args: [address, total],
      });
      await publicClient.waitForTransactionReceipt({ hash: mintHash });
      const approveHash = await writeContractAsync({
        address: UNDERLYING_ADDRESS,
        abi: usdcMockAbi,
        functionName: "approve",
        args: [TOKEN_ADDRESS, total],
      });
      await publicClient.waitForTransactionReceipt({ hash: approveHash });
      const wrapHash = await writeContractAsync({
        address: TOKEN_ADDRESS,
        abi: erc7984Abi,
        functionName: "wrap",
        args: [address, total],
      });
      await publicClient.waitForTransactionReceipt({ hash: wrapHash });
      await usdcBalance.refetch();
      return wrapHash;
    });
  }

  async function revealMine() {
    if (!contract) return;
    setError("");
    try {
      if (permit.data !== true) {
        setStatus("Sign the decryption permit. It covers VeilCredit only and expires in one day.");
        await grantPermit.mutateAsync([contract]);
        await permit.refetch();
      }
      setReveal(true);
      setStatus("Decrypting only your own position.");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
    }
  }

  const values = decrypted.data ?? {};

  return (
    <main>
      <header>
        <p className="eyebrow">BNB Smart Chain testnet, chain 97, Zama FHEVM</p>
        <h1>VeilCredit</h1>
        <p className="lede">
          A confidential credit line for small businesses. Revenue, obligations, collateral,
          your limit, draws and repayments stay encrypted onchain. The contract underwrites
          without ever seeing the numbers, and only you can decrypt your position.
        </p>
        <div className="row">
          {!isConnected ? (
            <button
              disabled={connecting || connectors.length === 0}
              onClick={() => connect({ connector: connectors[0], chainId: bscTestnet.id })}
            >
              {connecting ? "Connecting..." : "Connect wallet"}
            </button>
          ) : (
            <>
              <span className="pill">{short(address)}</span>
              {chainId !== bscTestnet.id && (
                <button disabled={switching} onClick={() => switchChain({ chainId: bscTestnet.id })}>
                  Switch to BNB Smart Chain testnet
                </button>
              )}
              <button className="ghost" onClick={() => disconnect()}>
                Disconnect
              </button>
            </>
          )}
        </div>
        {!contract && (
          <p className="notice">
            Demo contract not deployed yet. Set VITE_VEILCREDIT_ADDRESS after the BNB Smart
            Chain testnet deploy. Token: cUSDCMock{" "}
            <a href={`${EXPLORER}/address/${TOKEN_ADDRESS}`} target="_blank" rel="noreferrer">
              {short(TOKEN_ADDRESS)}
            </a>
            .
          </p>
        )}
        {contract && (
          <p className="notice">
            Contract{" "}
            <a href={`${EXPLORER}/address/${contract}`} target="_blank" rel="noreferrer">
              {short(contract)}
            </a>{" "}
            , token cUSDCMock{" "}
            <a href={`${EXPLORER}/address/${TOKEN_ADDRESS}`} target="_blank" rel="noreferrer">
              {short(TOKEN_ADDRESS)}
            </a>
            . Amounts are encrypted, addresses and timing stay public.
          </p>
        )}
      </header>

      <section>
        <h2>0. Get confidential test tokens</h2>
        <p>
          The pool runs on cUSDCMock, the official confidential test token. One click mints
          20,000 public USDCMock, approves the wrapper, and wraps it into encrypted
          cUSDCMock. Your public USDCMock balance is{" "}
          {usdcBalance.data !== undefined ? formatUnits(usdcBalance.data, DECIMALS) : "unknown"}
          , your cUSDCMock balance stays encrypted. Testnet tokens have no financial value.
        </p>
        <button disabled={!ready || busy !== ""} onClick={getTestTokens}>
          Mint and wrap 20,000 cUSDCMock
        </button>
      </section>

      <section>
        <h2>1. Apply with encrypted financials</h2>
        <p>
          Limit is the lower of 70 percent of collateral and three times monthly net cash
          flow, computed under encryption. Below 100, the encrypted limit is zero. One
          application per borrower.
        </p>
        <div className="grid">
          <label>
            Monthly revenue
            <input value={revenue} onChange={(event) => setRevenue(event.target.value)} inputMode="decimal" />
          </label>
          <label>
            Monthly obligations
            <input value={obligations} onChange={(event) => setObligations(event.target.value)} inputMode="decimal" />
          </label>
          <label>
            Collateral or receivables
            <input value={collateral} onChange={(event) => setCollateral(event.target.value)} inputMode="decimal" />
          </label>
        </div>
        <button disabled={!ready || applied || busy !== ""} onClick={apply}>
          {applied ? "Application already onchain" : "Encrypt and apply"}
        </button>
      </section>

      <section>
        <h2>2. Your position, decrypted only by you</h2>
        <div className="grid stats">
          <div>
            <span>Eligible</span>
            <strong>{reveal ? show(eligible.data && values[eligible.data]) : "encrypted"}</strong>
          </div>
          <div>
            <span>Credit limit</span>
            <strong>{reveal ? show(limit.data && values[limit.data]) : "encrypted"}</strong>
          </div>
          <div>
            <span>Total drawn</span>
            <strong>{reveal ? show(drawn.data && values[drawn.data]) : "encrypted"}</strong>
          </div>
          <div>
            <span>Outstanding</span>
            <strong>{reveal ? show(outstanding.data && values[outstanding.data]) : "encrypted"}</strong>
          </div>
        </div>
        <button disabled={!ready || !applied || decrypted.isFetching} onClick={revealMine}>
          {decrypted.isFetching ? "Decrypting..." : "Reveal my position"}
        </button>
        <p className="small">
          The permit is requested only on this click, covers VeilCredit only, and expires in
          one day. Nobody else, including the lender, can read these values.
        </p>
      </section>

      <section>
        <h2>3. Draw and repay confidential tokens</h2>
        <p>
          Draws move real ERC-7984 cUSDCMock from the pool. An over-limit request moves an
          encrypted zero instead of reverting, so the outcome never leaks. Repay and pool
          funding need VeilCredit as your token operator first.
        </p>
        <div className="row">
          <span className="pill">Operator: {isOperator.data ? "authorized" : "not authorized"}</span>
          <button className="ghost" disabled={!ready || busy !== ""} onClick={makeOperator}>
            Authorize operator for one hour
          </button>
        </div>
        <div className="grid">
          <label>
            Draw amount
            <input value={drawAmount} onChange={(event) => setDrawAmount(event.target.value)} inputMode="decimal" />
          </label>
          <label>
            Repay amount
            <input value={repayAmount} onChange={(event) => setRepayAmount(event.target.value)} inputMode="decimal" />
          </label>
          <label>
            Fund pool (lender)
            <input value={fundAmount} onChange={(event) => setFundAmount(event.target.value)} inputMode="decimal" />
          </label>
        </div>
        <div className="row">
          <button disabled={!ready || !applied || busy !== ""} onClick={() => drawOrRepay("draw", drawAmount)}>
            Draw
          </button>
          <button disabled={!ready || !applied || busy !== ""} onClick={() => drawOrRepay("repay", repayAmount)}>
            Repay
          </button>
          <button className="ghost" disabled={!ready || busy !== ""} onClick={() => drawOrRepay("fundPool", fundAmount)}>
            Fund pool
          </button>
        </div>
      </section>

      <section>
        <h2>4. Selective auditor disclosure</h2>
        <p>
          Grant one auditor access to your current limit and outstanding handles. Handles
          created later stay private unless you grant again. A grant already made cannot be
          revoked for that handle.
        </p>
        <div className="row">
          <input
            className="wide"
            placeholder="Auditor address 0x..."
            value={auditor}
            onChange={(event) => setAuditor(event.target.value)}
          />
          <button disabled={!ready || !applied || busy !== ""} onClick={grantAuditor}>
            Grant auditor
          </button>
        </div>
      </section>

      {(status || error || txHash) && (
        <section aria-live="polite">
          {status && <p>{status}</p>}
          {receipt.isSuccess && <p>Confirmed on BNB Smart Chain testnet.</p>}
          {txHash && (
            <p>
              Transaction{" "}
              <a href={`${EXPLORER}/tx/${txHash}`} target="_blank" rel="noreferrer">
                {short(txHash)}
              </a>{" "}
              on the explorer. The amount is not visible there.
            </p>
          )}
          {error && <p className="error">{error}</p>}
        </section>
      )}

      <footer>
        <p>
          Built for the Zama track of the BNB Privacy Hackathon. Testnet only, cUSDCMock has
          no financial value. Metadata such as addresses, timing and the function called
          remains public by design.
        </p>
      </footer>
    </main>
  );
}
