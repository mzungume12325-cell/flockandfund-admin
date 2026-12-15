import React from "react";
import { useNavigate } from "react-router-dom";
import { acctGet, acctPost, type Chart, type Status, type Waiting } from "./api";
import { longDate, money, newId, parseMoney, shortDate } from "./format";
import { access } from "./access";
import { ErrorNote, Field, FundBadge, Loading, Money, PageTop, useLoad } from "./ui";
import PhotoCameraOutlined from "@mui/icons-material/PhotoCameraOutlined";
import { FillButton, SmartTip, usePhotoFill } from "./smart/SmartUI";
import { DepositFromPhoto } from "./smart/DepositFromPhoto";
import { KeptPhotoLink } from "./smart/KeptPhoto";
import { fromPhoto, type Reading } from "./smart/smartForm";
import type { ReadyPhoto } from "./smart/photo";

// Figma: Treasurer / "Record a deposit — desktop" (9:56).

interface Past { id: string; depositedOn: string; totalCents: number; memo: string | null; voidEntryId: string | null; voidReason: string | null; accountName: string }
interface OtherLine { key: string; accountId: string; fundId: string; amount: string; memo: string }

export const DepositPage: React.FC = () => {
  const navigate = useNavigate();
  const data = useLoad(async () => {
    const [status, chart, waiting, past] = await Promise.all([acctGet<Status>("/status"), acctGet<Chart>("/chart"), acctGet<Waiting>("/deposits/waiting"), acctGet<Past[]>("/deposits")]);
    return { status, chart, waiting, past };
  });
  // One id for this deposit, made once: a double click or a retry records it once.
  const [depositId, setDepositId] = React.useState(newId);
  const [date, setDate] = React.useState("");
  const [bankId, setBankId] = React.useState("");
  const [slip, setSlip] = React.useState("");
  const [counter1, setCounter1] = React.useState("");
  const [counter2, setCounter2] = React.useState("");
  const [picked, setPicked] = React.useState<Set<string>>(new Set());
  const [pickedItems, setPickedItems] = React.useState<Set<string>>(new Set());
  const [other, setOther] = React.useState<OtherLine[]>([]);
  const [error, setError] = React.useState<string | null>(null);
  const [saved, setSaved] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [undoing, setUndoing] = React.useState<{ id: string; reason: string } | null>(null);
  const may = access();
  // Smart plan: a form filled from a photo of the count sheet, shown in place of this one until saved or started over.
  const [photoForm, setPhotoForm] = React.useState<{ reading: Reading; photo: ReadyPhoto } | null>(null);
  const fill = usePhotoFill("deposit", (reading, photo) => { setSaved(null); setPhotoForm({ reading, photo }); });

  React.useEffect(() => {
    if (!data.data) return;
    setDate((d) => d || data.data!.status.today || "");
    setBankId((b) => b || data.data!.chart.bankAccounts[0]?.accountId || "");
  }, [data.data]);

  if (data.error) return <div className="fhg-body"><ErrorNote error={data.error} /></div>;
  if (!data.data) return <Loading />;
  const { chart, waiting, past } = data.data;
  if (photoForm) {
    return (
      <DepositFromPhoto reading={photoForm.reading} photo={photoForm.photo} chart={chart} generalFundId={data.data.status.settings?.generalFundId ?? ""} today={data.data.status.today ?? ""} canEdit={may.edit}
        onStartOver={() => setPhotoForm(null)} onSaved={(m) => { setPhotoForm(null); setSaved(m); setDepositId(newId()); data.reload(); }} />
    );
  }
  const fundOf = new Map(chart.funds.map((f) => [f.id, f]));
  const incomeAccounts = chart.accounts.filter((a) => a.type === "income" && a.active && !a.systemRole);
  const activeFunds = chart.funds.filter((f) => f.active);
  const allGifts = waiting.batches.flatMap((b) => b.gifts);

  const toggle = (set: Set<string>, ids: string[], on: boolean) => {
    const next = new Set(set);
    for (const id of ids) if (on) next.add(id); else next.delete(id);
    return next;
  };

  // Totals by fund, from what's ticked and typed.
  const byFund = new Map<string, number>();
  const add = (fundId: string | null, cents: number) => { const k = fundId ?? ""; byFund.set(k, (byFund.get(k) ?? 0) + cents); };
  for (const g of allGifts) if (picked.has(g.donationId)) for (const f of g.funds) add(f.fundId, f.cents);
  for (const c of waiting.cutoverItems) if (pickedItems.has(c.id)) add(c.fundId, Number(c.amountCents));
  const otherParsed = other.map((o) => ({ ...o, cents: parseMoney(o.amount) }));
  for (const o of otherParsed) if (o.cents && o.cents > 0) add(o.fundId, o.cents);
  const total = [...byFund.values()].reduce((a, b) => a + b, 0);
  const slipTyped = slip.trim() !== "";
  const slipCents = slipTyped ? parseMoney(slip) : null;
  const slipMatches = slipTyped && slipCents === total;
  const lineCount = picked.size + pickedItems.size + otherParsed.filter((o) => o.cents).length;

  const save = async () => {
    setError(null);
    if (!lineCount) { setError("Tick what's going to the bank, or add a line."); return; }
    const bad = otherParsed.find((o) => o.amount.trim() && (o.cents === null || o.cents <= 0));
    if (bad) { setError("One of the added lines doesn't have a dollar amount. Type it like 25.00, or remove the line."); return; }
    if (slipTyped && !slipMatches) {
      setError(`The lines add up to ${money(total)} but the deposit slip says ${slipCents === null ? `"${slip}"` : money(slipCents)}. Fix whichever is wrong, or clear the slip total.`);
      return;
    }
    const counters = [counter1.trim(), counter2.trim()].filter(Boolean);
    const groups = waiting.batches
      .map((b) => ({ donationBatchId: b.batchId, donationIds: b.gifts.filter((g) => picked.has(g.donationId)).map((g) => g.donationId) }))
      .filter((g) => g.donationIds.length);
    setBusy(true);
    try {
      const r = await acctPost<{ totalCents: number; entryNumber: number }>("/deposits", {
        id: depositId,
        depositedOn: date,
        bankAccountId: bankId,
        memo: counters.length ? `Counted by ${counters.join(" and ")}` : null,
        gifts: groups,
        cutoverItems: [...pickedItems],
        other: otherParsed.filter((o) => o.cents).map((o) => ({ accountId: o.accountId, fundId: o.fundId, amountCents: o.cents, memo: o.memo.trim() || null }))
      });
      setSaved(`Deposit of ${money(r.totalCents)} saved for ${longDate(date)} (entry no. ${r.entryNumber}). When the bank shows it, it will match by itself.`);
      setPicked(new Set());
      setPickedItems(new Set());
      setOther([]);
      setSlip("");
      setDepositId(newId());
      data.reload();
    } catch (e) { setError((e as Error).message); }
    setBusy(false);
  };

  const undo = async () => {
    if (!undoing) return;
    setError(null);
    if (!undoing.reason.trim()) { setError("Say in a few words why this deposit is being undone."); return; }
    setBusy(true);
    try {
      await acctPost(`/deposits/${undoing.id}/void`, { reason: undoing.reason.trim() });
      setSaved("Deposit undone. Its gifts are waiting to be deposited again, and both the deposit and its undo stay in the history.");
      setUndoing(null);
      data.reload();
    } catch (e) { setError((e as Error).message); }
    setBusy(false);
  };

  const nothingWaiting = waiting.batches.length === 0 && waiting.cutoverItems.length === 0;
  const addLine = () => setOther((list) => [
    ...list,
    // "Other income" (4900) is the usual home for money that isn't a gift.
    { key: newId(), accountId: (incomeAccounts.find((a) => a.code === "4900") ?? incomeAccounts[0]).id, fundId: data.data!.status.settings?.generalFundId ?? activeFunds[0].id, amount: "", memo: "" }
  ]);

  return (
    <>
      <PageTop title="Record a deposit" back={{ to: "/accounting", label: "Overview" }} sub="Cash and checks counted after the service. Each line goes to its fund, and the whole deposit shows up as one line at the bank.">
        <FillButton fill={fill} disabled={!may.edit} />
      </PageTop>
      {fill.ui}
      <div className="fhg-body">
        {saved && <div className="fhg-note ok" role="status" style={{ marginTop: 0 }}>✓  {saved} <button className="fhg-link small" onClick={() => navigate("/accounting")}>Back to home</button></div>}
        <div className="fhg-cols">
          <div className="fhg-stack">
            <section className="fhg-card">
              <div className="fhg-fields">
                <Field label="Date"><input type="date" value={date} max={data.data?.status.today ?? undefined} onChange={(e) => setDate(e.target.value)} /></Field>
                <Field label="Into">
                  <select value={bankId} onChange={(e) => setBankId(e.target.value)}>
                    {chart.bankAccounts.map((b) => <option key={b.id} value={b.accountId}>{b.name}{b.last4 ? ` ••${b.last4}` : ""}</option>)}
                  </select>
                </Field>
                <Field label="Deposit slip total"><input className="fhg-input amount" inputMode="decimal" placeholder="Optional" value={slip} onChange={(e) => setSlip(e.target.value)} /></Field>
              </div>
              <div className="fhg-fields" style={{ marginTop: 16 }}>
                <Field label="Counted by"><input value={counter1} onChange={(e) => setCounter1(e.target.value)} maxLength={60} /></Field>
                <Field label="Second counter"><input value={counter2} onChange={(e) => setCounter2(e.target.value)} maxLength={60} /></Field>
              </div>
            </section>

            <section className="fhg-card">
              <div className="fhg-head"><h2 className="fhg-h2">What came in</h2><span className="fhg-muted fhg-small">{lineCount} {lineCount === 1 ? "line" : "lines"} ticked</span></div>
              {nothingWaiting && other.length === 0 && !fill.on && (
                <p className="fhg-muted">No cash or check gifts are waiting. Enter the offering under Donations first, then come back; or add a line below for other money (a refund, a hall rental).</p>
              )}
              {nothingWaiting && other.length === 0 && fill.on && (
                <div className="sp-empty" data-testid="sp-empty">
                  <strong>No gifts are waiting to go to the bank.</strong>
                  <span className="fhg-small fhg-muted">Gifts recorded in Giving show up here. Or let the Smart plan read your count sheet and fill the lines in for you to check.</span>
                  <div className="row">
                    <button className="fhg-btn small" onClick={fill.start} disabled={!may.edit}><PhotoCameraOutlined fontSize="small" />Fill from a photo</button>
                    <button className="fhg-link" onClick={addLine} disabled={!incomeAccounts.length || !may.edit}>+ Add a line by hand</button>
                  </div>
                </div>
              )}
              {!nothingWaiting && (
                <table className="fhg-table">
                  <thead><tr><th style={{ width: 36 }}><span className="fhg-sr">Include</span></th><th>From</th><th>Check / cash</th><th>Fund</th><th className="r">Amount</th></tr></thead>
                  <tbody>
                    {waiting.batches.map((b) => {
                      const ids = b.gifts.map((g) => g.donationId);
                      const all = ids.every((id) => picked.has(id));
                      return (
                        <React.Fragment key={b.batchId ?? "none"}>
                          <tr className="group">
                            <td><input type="checkbox" className="fhg-check" aria-label={`Include all of ${b.name}`} checked={all} onChange={(e) => setPicked((p) => toggle(p, ids, e.target.checked))} /></td>
                            <td colSpan={3}>{b.name}{b.date ? ` · ${shortDate(b.date)}` : ""} · {b.gifts.length} {b.gifts.length === 1 ? "gift" : "gifts"}</td>
                            <td className="r"><Money cents={b.totalCents} /></td>
                          </tr>
                          {b.gifts.map((g) => (
                            <tr key={g.donationId}>
                              <td><input type="checkbox" className="fhg-check" aria-label={`Include ${g.from ?? "gift"} ${money(g.cents)}`} checked={picked.has(g.donationId)} onChange={(e) => setPicked((p) => toggle(p, [g.donationId], e.target.checked))} /></td>
                              <td className="strong">{g.from ?? "No name"}</td>
                              <td className="fhg-muted">{g.method ?? "Cash"}{g.methodDetails ? ` #${g.methodDetails}` : ""}</td>
                              <td>{g.funds.map((f) => <FundBadge key={f.fundId} name={fundOf.get(f.fundId)?.name ?? "Fund"} restricted={fundOf.get(f.fundId)?.restriction === "with_donor"} />)}</td>
                              <td className="r strong"><Money cents={g.cents} /></td>
                            </tr>
                          ))}
                        </React.Fragment>
                      );
                    })}
                    {waiting.cutoverItems.length > 0 && <tr className="group"><td /><td colSpan={4}>On hand when the books started</td></tr>}
                    {waiting.cutoverItems.map((c) => (
                      <tr key={c.id}>
                        <td><input type="checkbox" className="fhg-check" aria-label={`Include ${c.payeeOrMemo ?? "item"}`} checked={pickedItems.has(c.id)} onChange={(e) => setPickedItems((p) => toggle(p, [c.id], e.target.checked))} /></td>
                        <td className="strong">{c.payeeOrMemo ?? "On hand"}</td>
                        <td className="fhg-muted">{c.checkNumber ? `Check #${c.checkNumber}` : "Cash"}</td>
                        <td>{c.fundId && <FundBadge name={fundOf.get(c.fundId)?.name ?? "Fund"} restricted={fundOf.get(c.fundId)?.restriction === "with_donor"} />}</td>
                        <td className="r strong"><Money cents={Number(c.amountCents)} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}

              {other.length > 0 && (
                <table className="fhg-table" style={{ marginTop: 16 }}>
                  <thead><tr><th>Other money: what for</th><th>Counts as</th><th>Fund</th><th className="r">Amount</th><th><span className="fhg-sr">Actions</span></th></tr></thead>
                  <tbody>
                    {other.map((o, i) => {
                      const change = (patch: Partial<OtherLine>) => setOther((list) => list.map((x, j) => (j === i ? { ...x, ...patch } : x)));
                      return (
                        <tr key={o.key}>
                          <td><input className="fhg-input tight" aria-label="What for" value={o.memo} maxLength={200} onChange={(e) => change({ memo: e.target.value })} /></td>
                          <td>
                            <select className="fhg-input tight" aria-label="Counts as" value={o.accountId} onChange={(e) => change({ accountId: e.target.value })}>
                              {incomeAccounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                            </select>
                          </td>
                          <td>
                            <select className="fhg-input tight" aria-label="Fund" value={o.fundId} onChange={(e) => change({ fundId: e.target.value })}>
                              {activeFunds.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
                            </select>
                          </td>
                          <td className="r" style={{ width: 140 }}><input className="fhg-input amount tight" aria-label="Amount" inputMode="decimal" placeholder="0.00" value={o.amount} onChange={(e) => change({ amount: e.target.value })} /></td>
                          <td className="r"><button className="fhg-link small" onClick={() => setOther((list) => list.filter((_, j) => j !== i))}>Remove</button></td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
              <p style={{ marginTop: 16 }}>
                <button className="fhg-link" disabled={!incomeAccounts.length || !may.edit} onClick={addLine}>+ Add a line</button>
                <span className="fhg-muted fhg-small">   for money that isn't a gift already entered</span>
              </p>
            </section>

            {past.length > 0 && (
              <section className="fhg-card">
                <h2 className="fhg-h2" style={{ marginBottom: 8 }}>Recent deposits</h2>
                <table className="fhg-table">
                  <thead><tr><th>Date</th><th>Into</th><th>Note</th><th className="r">Amount</th><th><span className="fhg-sr">Actions</span></th></tr></thead>
                  <tbody>
                    {past.slice(0, 12).map((p) => (
                      <React.Fragment key={p.id}>
                        <tr>
                          <td className="fhg-muted">{shortDate(String(p.depositedOn).slice(0, 10))}</td>
                          <td className="strong">{p.accountName}</td>
                          <td className="fhg-muted">{p.memo ?? ""}{fromPhoto(p.memo) && <> <KeptPhotoLink source="deposit" id={p.id} /></>}</td>
                          <td className="r strong">{p.voidEntryId ? <s><Money cents={Number(p.totalCents)} /></s> : <Money cents={Number(p.totalCents)} />}</td>
                          <td className="r">
                            {p.voidEntryId
                              ? <span className="fhg-muted fhg-small" title={p.voidReason ?? undefined}>Undone</span>
                              : may.close && <button className="fhg-link small" disabled={busy} onClick={() => setUndoing({ id: p.id, reason: "" })}>Undo</button>}
                          </td>
                        </tr>
                        {undoing?.id === p.id && (
                          <tr>
                            <td colSpan={5}>
                              <div className="choices">
                                <input className="fhg-input tight" style={{ maxWidth: 360 }} aria-label="Why is it being undone?" placeholder="Why? (wrong amount, counted twice…)" maxLength={200} value={undoing.reason} onChange={(e) => setUndoing({ id: p.id, reason: e.target.value })} />
                                <button className="fhg-btn small" disabled={busy} onClick={undo}>Undo this deposit</button>
                                <button className="fhg-link small" onClick={() => setUndoing(null)}>Cancel</button>
                              </div>
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    ))}
                  </tbody>
                </table>
              </section>
            )}
          </div>

          <aside className="fhg-stack">
            <section className="fhg-card">
              <h2 className="fhg-h2" style={{ marginBottom: 8 }}>By fund</h2>
              {byFund.size === 0 && <p className="fhg-muted">Tick the gifts going to the bank.</p>}
              {[...byFund.entries()].map(([id, cents]) => {
                const f = fundOf.get(id);
                return (
                  <div className="fhg-kv" key={id}>
                    <span className="fhg-muted">{f ? `${f.name} (${f.restriction === "with_donor" ? "restricted" : "free to use"})` : "Not yet sorted"}</span>
                    <b>{money(cents)}</b>
                  </div>
                );
              })}
              <div className="fhg-kv total"><span>Total</span><b>{money(total)}</b></div>
              {slipTyped && slipMatches && <div className="fhg-note ok">✓  Matches the deposit slip.{counter1.trim() && counter2.trim() ? " Two people counted it." : ""}</div>}
              {slipTyped && !slipMatches && (
                <div className="fhg-note warn">{slipCents === null ? "The slip total isn't a dollar amount." : `Off by ${money(Math.abs(total - slipCents))} from the deposit slip.`}</div>
              )}
            </section>
            <button className="fhg-btn primary wide" onClick={save} disabled={busy || !may.edit || !lineCount || !bankId}>{busy ? "Saving…" : "Save deposit"}</button>
            {!may.edit && <p className="fhg-small fhg-muted">Your role can look at the books but can't record deposits.</p>}
            <ErrorNote error={error} />
            <SmartTip fill={fill}>Counted on paper? Take a photo of the count sheet or the checks. We fill in the form; you check each line and save.</SmartTip>
            <p className="fhg-small fhg-muted">When the bank shows this deposit, it matches by itself. Receipts and giving statements stay with each gift under Donations.</p>
          </aside>
        </div>
      </div>
    </>
  );
};
