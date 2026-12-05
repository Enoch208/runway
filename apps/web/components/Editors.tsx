import { useRef, useState, type FormEvent } from "react";
import { Card, Chip, OrvButton } from "./orv";
import {
  dateLabel,
  displayUnits,
  openItems,
  parseAmount,
  type PlannerInput,
} from "@/lib/treasury";
import { PageHeader } from "./PageHeader";

type Props = {
  input: PlannerInput;
  save: (input: PlannerInput, message: string) => boolean;
};
type Obligation = PlannerInput["obligations"][number];
const value = (form: FormData, key: string) =>
  String(form.get(key) ?? "").trim();
function Field({
  label,
  name,
  initial,
  decimals = 6,
}: {
  label: string;
  name: string;
  initial: string;
  decimals?: number;
}) {
  return (
    <label className="field">
      {label}
      <input
        className="control"
        autoComplete="off"
        name={name}
        required
        inputMode="decimal"
        defaultValue={displayUnits(initial, decimals, decimals, false)}
      />
    </label>
  );
}
export function Payments({ input, save }: Props) {
  const [item, setItem] = useState<Obligation | null>(null);
  const [error, setError] = useState("");
  const [formVersion, setFormVersion] = useState(0);
  const dialog = useRef<HTMLDialogElement>(null);
  function edit(entry?: Obligation) {
    setItem(entry ?? null);
    setError("");
    setFormVersion((v) => v + 1);
    dialog.current?.showModal();
  }
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    try {
      const form = new FormData(e.currentTarget);
      const dueAt = new Date(value(form, "dueAt") + ":00Z").toISOString();
      const amount = parseAmount(value(form, "amount"));
      const name = value(form, "label");
      if (!name || BigInt(amount) === 0n)
        throw Error("Provide a name and an amount greater than zero.");
      if (item && BigInt(amount) < BigInt(item.reserved))
        throw Error("The amount must cover the funds already earmarked.");
      const next = {
        ...(item ?? { id: crypto.randomUUID(), reserved: "0" }),
        label: name,
        dueAt,
        amount,
      };
      const obligations = item
        ? input.obligations.map((o) => (o.id === item.id ? next : o))
        : [...input.obligations, next];
      if (obligations.length > 12)
        throw Error("The public workspace supports 12 obligations.");
      if (save({ ...input, obligations }, "Payment saved."))
        dialog.current?.close();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Invalid payment.");
    }
  }
  function cancel() {
    if (!item) return;
    const obligations = input.obligations.filter((o) => o.id !== item.id);
    const settlementFree = (
      BigInt(input.settlementFree) + BigInt(item.reserved)
    ).toString();
    if (
      save(
        { ...input, obligations, settlementFree },
        "Payment canceled. Its earmarked funds are available.",
      )
    )
      dialog.current?.close();
  }
  return (
    <>
      <PageHeader
        title="Payments"
        description="Obligations are denominated in the test settlement asset. Dates use the simulation clock, in UTC."
        actions={
          <OrvButton size="sm" onClick={() => edit()}>
            Add payment
          </OrvButton>
        }
      />
      <Card radius={12} className="p-5">
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Obligation</th>
                <th>Due (UTC)</th>
                <th>Amount</th>
                <th>Earmarked</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {openItems(input).map((o) => (
                <tr key={o.id}>
                  <td>
                    {o.label}{" "}
                    {Date.parse(o.dueAt) < Date.parse(input.observedAt) && (
                      <Chip tone="warning">Past due</Chip>
                    )}
                  </td>
                  <td>{dateLabel(o.dueAt, true)}</td>
                  <td>{displayUnits(o.amount)}</td>
                  <td>{displayUnits(o.reserved)}</td>
                  <td>
                    <button className="text-action" onClick={() => edit(o)}>
                      Edit<span className="sr-only"> {o.label}</span>
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!openItems(input).length && <p className="empty">No open payments.</p>}
      </Card>
      <dialog
        ref={dialog}
        className="start-dialog"
        aria-labelledby="payment-title"
      >
        <form key={formVersion} onSubmit={submit} className="editor">
          <h2 id="payment-title" className="t-title-m">
            {item ? "Edit payment" : "Add payment"}
          </h2>
          <label className="field">
            Obligation name
            <input
              className="control"
              name="label"
              autoFocus
              maxLength={100}
              required
              defaultValue={item?.label ?? ""}
            />
          </label>
          <Field
            label="Amount (test units)"
            name="amount"
            initial={item?.amount ?? "0"}
          />
          <label className="field">
            Deadline (UTC)
            <input
              name="dueAt"
              className="control"
              type="datetime-local"
              step="60"
              required
              defaultValue={(item?.dueAt ?? input.observedAt).slice(0, 16)}
            />
          </label>
          {error && (
            <p role="alert" className="error">
              {error}
            </p>
          )}
          <div className="flex flex-wrap justify-end gap-2">
            {item && (
              <button
                type="button"
                className="text-action mr-auto"
                onClick={cancel}
              >
                Cancel payment
              </button>
            )}
            <OrvButton
              size="sm"
              variant="secondary"
              onClick={() => dialog.current?.close()}
            >
              Close
            </OrvButton>
            <OrvButton size="sm" type="submit">
              Save payment
            </OrvButton>
          </div>
        </form>
      </dialog>
    </>
  );
}

export function Policy({ input, save }: Props) {
  const p = input.policy;
  const [err, setErr] = useState("");
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    try {
      const f = new FormData(e.currentTarget);
      const maxSlippageBps = Number(value(f, "slippage"));
      const policy = {
        ...p,
        version: "policy-" + crypto.randomUUID().slice(0, 8),
        paused: f.has("paused"),
        maxTradeTinybars: parseAmount(value(f, "trade"), 8),
        dailyLimitTinybars: parseAmount(value(f, "daily"), 8),
        minGasTinybars: parseAmount(value(f, "gas"), 8),
        minSettlementReserve: parseAmount(value(f, "cash")),
        maxSlippageBps,
      };
      if (
        save({ ...input, policy }, "Policy saved and alternatives recomputed.")
      )
        setErr("");
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Invalid policy.");
    }
  }
  return (
    <>
      <PageHeader
        title="Policy center"
        description="These limits apply to the synthetic HBAR-to-settlement route."
      />
      <Card radius={12} className="p-5">
        <form onSubmit={submit} className="editor">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="t-title-m">Treasury limits</h2>
            <Chip>{p.version}</Chip>
          </div>
          <div className="fields-grid">
            <Field
              label="Trade cap (HBAR)"
              initial={p.maxTradeTinybars}
              name="trade"
              decimals={8}
            />
            <Field
              label="Daily limit (HBAR)"
              initial={p.dailyLimitTinybars}
              name="daily"
              decimals={8}
            />
            <Field
              label="Minimum gas reserve (HBAR)"
              initial={p.minGasTinybars}
              name="gas"
              decimals={8}
            />
            <Field
              label="Minimum cash reserve (test units)"
              initial={p.minSettlementReserve}
              name="cash"
            />
            <label className="field">
              Maximum slippage (basis points)
              <input
                className="control"
                name="slippage"
                type="number"
                min="0"
                max="10000"
                required
                defaultValue={p.maxSlippageBps}
              />
            </label>
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="paused" defaultChecked={p.paused} />
            Pause modeled swaps
          </label>
          {err && (
            <p role="alert" className="error">
              {err}
            </p>
          )}
          <div>
            <OrvButton size="sm" type="submit">
              Save policy
            </OrvButton>
          </div>
        </form>
      </Card>
    </>
  );
}

export function Scenarios({ input, save }: Props) {
  const [err, setErr] = useState("");
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    try {
      const scenarios = input.scenarios.map((s, i) => ({
        ...s,
        mandatory: f.has("mandatory" + i),
        extraPayment: parseAmount(value(f, "amount" + i)),
        hbarPriceBps: 10000 - Number(parseAmount(value(f, "shock" + i), 2)),
      }));
      if (!scenarios.some((s) => s.mandatory))
        throw Error("Keep at least one mandatory scenario.");
      if (save({ ...input, scenarios }, "Scenario assumptions updated."))
        setErr("");
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Invalid scenario.");
    }
  }
  return (
    <>
      <PageHeader
        title="Scenario lab"
        description="Edit future HBAR drawdowns and extra settlement payments. A drawdown changes the remaining HBAR valuation after a modeled swap."
      />
      <form className="editor" onSubmit={submit}>
        {input.scenarios.map((s, i) => (
          <Card radius={12} key={s.id} className="p-5">
            <h2 className="t-title-m">{s.label}</h2>
            <div className="fields-grid my-4">
              <Field
                label="Additional payment (test units)"
                initial={s.extraPayment}
                name={"amount" + i}
              />
              <label className="field">
                HBAR drawdown (%)
                <input
                  className="control"
                  type="number"
                  min="0"
                  max="100"
                  step="0.01"
                  required
                  name={"shock" + i}
                  defaultValue={(10000 - (s.hbarPriceBps ?? 10000)) / 100}
                />
              </label>
            </div>
            <div className="flex flex-wrap justify-between gap-3 text-sm">
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  name={"mandatory" + i}
                  defaultChecked={s.mandatory}
                />
                Mandatory coverage
              </label>
              <span className="dim">
                Invoice date {dateLabel(s.extraDueAt, true)} UTC
              </span>
            </div>
          </Card>
        ))}
        {err && (
          <p role="alert" className="error">
            {err}
          </p>
        )}
        <div>
          <OrvButton size="sm" type="submit">
            Apply scenarios
          </OrvButton>
        </div>
      </form>
    </>
  );
}

/** The recovery room's inline budget editor, bound to RUNWAY's per-swap input limit. */
export function TradeCapEditor({ input, save }: Props) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  let atomic: string | null = null;
  try {
    atomic = parseAmount(draft, 8);
  } catch {}
  if (!editing)
    return (
      <button
        type="button"
        className="text-[12px] text-primary underline-offset-4 hover:underline"
        onClick={() => {
          setDraft(displayUnits(input.policy.maxTradeTinybars, 8, 8, false));
          setEditing(true);
        }}
      >
        Edit trade cap
      </button>
    );
  return (
    <form
      className="flex flex-wrap items-center gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (atomic === null) return;
        if (
          save(
            {
              ...input,
              policy: {
                ...input.policy,
                maxTradeTinybars: atomic,
                version: "policy-" + crypto.randomUUID().slice(0, 8),
              },
            },
            "Trade cap saved and alternatives recomputed.",
          )
        )
          setEditing(false);
      }}
    >
      <label htmlFor="quick-cap" className="sr-only">
        Trade cap (HBAR)
      </label>
      <input
        id="quick-cap"
        className="tnum h-7 w-20 rounded-md border border-border bg-background px-2 text-[13px]"
        autoFocus
        inputMode="decimal"
        value={draft}
        aria-invalid={draft !== "" && atomic === null}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape") setEditing(false);
        }}
      />
      <button
        type="submit"
        disabled={atomic === null}
        className="h-7 cursor-pointer rounded-md bg-primary px-2.5 text-[12px] font-medium text-primary-foreground disabled:opacity-50"
      >
        Save
      </button>
      <button
        type="button"
        className="text-[12px] text-orv-ink-2"
        onClick={() => setEditing(false)}
      >
        Cancel
      </button>
    </form>
  );
}
