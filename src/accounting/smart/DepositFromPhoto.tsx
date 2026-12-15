import React from "react";
import { ApiHelper } from "@churchapps/apphelper";
import RestartAltOutlined from "@mui/icons-material/RestartAltOutlined";
import { acctGet, acctPost, type Chart, type Waiting } from "../api";
import { longDate, money, newId } from "../format";
import { FundBadge, PageTop } from "../ui";
import { Alert, Sparkle, Tick } from "./icons";
import type { ReadyPhoto } from "./photo";
import { keepPhoto, matchPeople, photoOutcome } from "./smartApi";
import { photoCounts } from "./bookkeeper/keeper";
import {
  byFund, cents, entryMemo, formLines, giftBody, isOpenRed, mark, otherBody, roleFrom, roleValue, saveCheck, tickedCount, totalsCheck,
  type FormLine, type Mark, type Part, type Reading
} from "./smartForm";
import { LineTick, PhotoPane, SmartBadge, SmartField } from "./SmartUI";

// Figma: "Record a deposit — filled from a photo" (143:220), "Totals don't match" (144:708), phone (147:2612).
// The reader filled this in; the treasurer checks it and saves. Saving goes through the same routes as
// typing by hand: named gifts become gifts in Giving (so they reach giving statements), the rest is
// other money on the deposit, and the deposit itself is recorded by /accounting/deposits.

interface Props {
  reading: Reading;
  photo: ReadyPhoto;
  chart: Chart;
  generalFundId: string;
  today: string;
  canEdit: boolean;
  onStartOver: () => void;
  onSaved: (message: string) => void;
}

const headMark = (sure: boolean, filled: boolean, edited: boolean): Mark => (edited ? "checked" : !filled ? "plain" : sure ? "read" : "check");

export const DepositFromPhoto: React.FC<Props> = ({ reading, photo, chart, generalFundId, today, canEdit, onStartOver, onSaved }) => {
  const income = chart.accounts.filter((a) => a.type === "income");
  const funds = chart.funds;
  const activeFunds = funds.filter((f) => f.active);
  const fundOf = new Map(funds.map((f) => [f.id, f]));
  const usableIncome = income.filter((a) => a.active && !a.systemRole);

  const [depositId] = React.useState(newId);
  const [date, setDate] = React.useState(reading.date && reading.date <= today ? reading.date : today);
  const [bankId, setBankId] = React.useState(chart.bankAccounts[0]?.accountId ?? "");
  const [slip, setSlip] = React.useState(reading.totalCents === null ? "" : (reading.totalCents / 100).toFixed(2));
  const [counter1, setCounter1] = React.useState(reading.countedBy);
  const [counter2, setCounter2] = React.useState(reading.secondCounter);
  const [edited, setEdited] = React.useState<Set<string>>(new Set());
  const [lines, setLines] = React.useState<FormLine[]>(() => formLines(reading, funds, income, generalFundId, newId));
  const [names, setNames] = React.useState<Record<string, string>>(() => Object.fromEntries(reading.lines.flatMap((l) => l.person?.candidates ?? []).map((c) => [c.id, c.name])));
  const [active, setActive] = React.useState<string | null>(null);
  const [open, setOpen] = React.useState<Set<string>>(new Set());
  const [sheetWrong, setSheetWrong] = React.useState(false);
  const [busy, setBusy] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  // Gifts already made in Giving by an earlier try, so a retry never makes them twice.
  const made = React.useRef<{ batchId: string; ids: Map<string, string> } | null>(null);

  const touch = (k: string) => setEdited((s) => new Set(s).add(k));
  const change = (key: string, patch: Partial<FormLine>, part?: Part) => setLines((list) => list.map((l) => (l.key === key ? { ...l, ...patch, edited: part && !l.edited.includes(part) ? [...l.edited, part] : l.edited } : l)));
  const totals = totalsCheck(slip, lines);
  const check = saveCheck({ lines, totals, sheetWrong, funds });
  const perFund = byFund(lines);
  const total = [...perFund.values()].reduce((a, b) => a + b, 0);
  const reds = lines.filter(isOpenRed).length;

  // A name typed over is looked up again among the church's people.
  const rematch = async (l: FormLine) => {
    if (!l.from.trim() || l.role.type === "anon") return;
    try {
      const [m] = (await matchPeople([l.from])).matches;
      setNames((n) => ({ ...n, ...Object.fromEntries(m.candidates.map((c) => [c.id, c.name])) }));
      const fund = fundOf.get(l.fundId);
      setLines((list) => list.map((x) => (x.key === l.key ? { ...x, candidates: m.candidates, role: m.personId && fund?.givingFundId ? { type: "person", personId: m.personId } : x.role.type === "person" ? { type: "other", accountId: usableIncome.find((a) => a.code === "4900")?.id ?? usableIncome[0]?.id ?? "" } : x.role } : x)));
    } catch { /* matching is a help; the treasurer can still choose */ }
  };

  const addLine = () => {
    const key = newId();
    setLines((list) => [...list, { key, from: "", ref: "", cash: true, fundId: generalFundId, amount: "", unsure: [], edited: [], ticked: false, added: true, role: { type: "other", accountId: usableIncome.find((a) => a.code === "4900")?.id ?? usableIncome[0]?.id ?? "" }, candidates: [], box: null }]);
    setOpen((s) => new Set(s).add(key));
  };

  const save = async () => {
    setError(null);
    if (!check.ok) { setError(check.reason); return; }
    if (date > today) { setError("A deposit can't be dated after today."); return; }
    const filled = lines.filter((l) => l.amount.trim() || l.from.trim());
    const gifts = filled.filter((l) => l.role.type !== "other");
    const others = filled.filter((l) => l.role.type === "other");
    try {
      let groups: { donationBatchId: string; donationIds: string[] }[] = [];
      if (gifts.length) {
        if (!made.current) {
          setBusy("Saving the gifts");
          const [batch] = await ApiHelper.post("/donationbatches", [{ name: `Deposit ${longDate(date)} (from a photo)`, batchDate: date }], "GivingApi") as { id: string }[];
          made.current = { batchId: batch.id, ids: new Map() };
        }
        const todo = gifts.filter((l) => !made.current!.ids.has(l.key));
        if (todo.length) {
          const saved = await ApiHelper.post("/donations", todo.map((l) => giftBody(l, { batchId: made.current!.batchId, date, givingFundId: fundOf.get(l.fundId)?.givingFundId ?? "" })), "GivingApi") as { id: string }[];
          todo.forEach((l, i) => { if (saved[i]?.id) made.current!.ids.set(l.key, saved[i].id); });
        }
        setBusy("Putting the gifts in the books");
        await acctPost("/gifts/refresh", {});
        const ids = gifts.map((l) => made.current!.ids.get(l.key)).filter((x): x is string => !!x);
        const waiting = await acctGet<Waiting>("/deposits/waiting");
        const ready = new Set(waiting.batches.flatMap((b) => b.gifts.map((g) => g.donationId)));
        if (ids.length !== gifts.length || ids.some((id) => !ready.has(id))) {
          setError("The gifts are saved in Giving but haven't reached the books yet, so the deposit wasn't recorded. Wait a moment and press Save deposit again; the gifts won't be entered twice.");
          setBusy(null);
          return;
        }
        groups = [{ donationBatchId: made.current!.batchId, donationIds: ids }];
      }
      setBusy("Saving the deposit");
      const r = await acctPost<{ totalCents: number; entryNumber: number }>("/deposits", {
        id: depositId,
        depositedOn: date,
        bankAccountId: bankId,
        memo: entryMemo({ counters: [counter1, counter2], totals, sheetWrong, what: "sheet" }),
        gifts: groups,
        other: others.map(otherBody)
      });
      setBusy("Keeping the photo");
      let kept = true;
      try { await keepPhoto("deposit", depositId, photo); } catch { kept = false; }
      void photoOutcome("deposit", photoCounts([
        { read: !!reading.date, sure: reading.dateSure, edited: edited.has("date") },
        { read: reading.totalCents !== null, sure: reading.totalSure, edited: edited.has("slip") }
      ], lines, 3));
      onSaved(`Deposit of ${money(r.totalCents)} saved for ${longDate(date)} (entry no. ${r.entryNumber}).${gifts.length ? ` ${gifts.length} ${gifts.length === 1 ? "gift is" : "gifts are"} in Giving under "Deposit ${longDate(date)} (from a photo)".` : ""}${kept ? " The photo is kept with it." : " The photo couldn't be kept, but the deposit is saved."}`);
    } catch (e) {
      setError((e as Error).message || "Something went wrong. Nothing more was saved.");
    }
    setBusy(null);
  };

  const roleOptions = (l: FormLine) => {
    const fund = fundOf.get(l.fundId);
    const people = [...l.candidates];
    if (l.role.type === "person" && !people.some((c) => c.id === (l.role as { personId: string }).personId)) people.unshift({ id: l.role.personId, name: names[l.role.personId] ?? "This person" });
    return (
      <>
        {fund?.givingFundId && people.map((c) => <option key={c.id} value={`person:${c.id}`}>Gift from {c.name}</option>)}
        {fund?.givingFundId && <option value="anon">Gift with no name</option>}
        {usableIncome.map((a) => <option key={a.id} value={`other:${a.id}`}>Other money: {a.name}</option>)}
      </>
    );
  };

  const boxes = lines.filter((l) => l.box && (isOpenRed(l) || l.key === active)).map((l) => ({ ...l.box!, red: isOpenRed(l) }));
  const activeLine = lines.find((l) => l.key === active);
  const bannerOff = totals.state === "off";

  return (
    <>
      <PageTop title="Record a deposit" back={{ to: "/accounting", label: "Overview" }} sub="Filled from your photo. Check each field against the sheet, then save.">
        <div className="sp-top-actions"><SmartBadge /><button className="fhg-link" onClick={onStartOver}><RestartAltOutlined fontSize="small" style={{ verticalAlign: "-4px", marginRight: 4 }} />Start over</button></div>
      </PageTop>
      <div className="fhg-body">
        <div className="sp-banner" role="status" data-testid="sp-banner">
          <Sparkle size={18} />
          <div className="t">
            <strong>{bannerOff ? "The totals don't match yet. Nothing is saved." : "Gold fields were read from the photo. Nothing is saved yet."}</strong>
            <span className="n">{bannerOff
              ? `The sheet says ${totals.sheet === null ? `"${slip}"` : money(totals.sheet)} but the lines add to ${money(totals.lines)}. Look again at the lines marked gold, or the photo.`
              : `Tick each line when it matches the sheet, or type over it.${reds ? ` ${reds === 1 ? "One line needs" : `${reds} lines need`} a closer look.` : ""}`}</span>
          </div>
          <span className="count" data-testid="sp-ticked">{tickedCount(lines)}</span>
        </div>

        <div className="sp-cols">
          <div className="sp-left">
            <PhotoPane photo={photo} boxes={boxes} kept="Kept with this deposit as part of the record"
              caption={activeLine?.box ? `The box shows where the ${activeLine.from || "chosen"} line was read.` : reds ? "The red box shows a line that was hard to read." : "Click a line to see where it was read on the photo."} />
          </div>

          <div className="fhg-stack">
            <section className="fhg-card" aria-label="Deposit details">
              <div className="fhg-fields">
                <SmartField label="Date" mark={headMark(reading.dateSure, !!reading.date, edited.has("date"))} testid="sp-date">
                  <input type="date" value={date} max={today} onChange={(e) => { setDate(e.target.value); touch("date"); }} />
                </SmartField>
                <SmartField label="Into" mark="plain">
                  <select value={bankId} onChange={(e) => setBankId(e.target.value)}>
                    {chart.bankAccounts.map((b) => <option key={b.id} value={b.accountId}>{b.name}{b.last4 ? ` ••${b.last4}` : ""}</option>)}
                  </select>
                </SmartField>
              </div>
              <div className="sp-three">
                <SmartField label="Deposit slip total" mark={headMark(reading.totalSure, reading.totalCents !== null, edited.has("slip"))} testid="sp-slip">
                  <input className="amount" inputMode="decimal" value={slip} onChange={(e) => { setSlip(e.target.value); touch("slip"); }} />
                </SmartField>
                <SmartField label="Counted by" mark={headMark(true, !!reading.countedBy, edited.has("c1"))}>
                  <input value={counter1} maxLength={60} onChange={(e) => { setCounter1(e.target.value); touch("c1"); }} />
                </SmartField>
                <SmartField label="Second counter" mark={headMark(true, !!reading.secondCounter, edited.has("c2"))}>
                  <input value={counter2} maxLength={60} onChange={(e) => { setCounter2(e.target.value); touch("c2"); }} />
                </SmartField>
              </div>
            </section>

            <section className="fhg-card" aria-labelledby="sp-came-in">
              <div className="fhg-head"><h2 className="fhg-h2" id="sp-came-in">What came in</h2><span className="fhg-muted fhg-small">{reading.lines.length} {reading.lines.length === 1 ? "line" : "lines"} from the photo</span></div>
              <div className="sp-lines-head fhg-label" aria-hidden="true"><span>From</span><span>Check / cash</span><span>Fund</span><span style={{ textAlign: "right" }}>Amount</span><span /></div>
              {lines.map((l, i) => {
                const red = isOpenRed(l);
                const m = (p: Part) => mark(l, p);
                const fund = fundOf.get(l.fundId);
                const c = cents(l);
                const cap = red ? <span className="sf-cap" style={{ color: "var(--fhg-text-danger)" }}><Alert />Check this: hard to read</span>
                  : l.added ? null : l.ticked || l.edited.length ? <span className="sf-cap" style={{ color: "var(--fhg-text-success)" }}><Tick />Checked by you</span>
                    : <span className="sf-cap sp-phone-only" style={{ color: "var(--fhg-text-accent)" }}><Sparkle />From the photo · tap to tick</span>;
                const isOpen = open.has(l.key);
                const label = l.from || `line ${i + 1}`;
                return (
                  <div key={l.key} className={`sp-line${red ? " red" : l.ticked ? " done" : l.added ? " plain" : ""}${isOpen ? " open" : ""}`} data-testid="sp-line" data-red={red} onFocus={() => setActive(l.key)}>
                    <div className="sp-sum">
                      <span className="who">{l.from || "New line"}</span>
                      <span className="amt">{c ? money(c) : "—"}</span>
                      <LineTick on={l.ticked} label={`Tick ${label}: it matches the photo`} onChange={(on) => change(l.key, { ticked: on })} />
                      <span className="sub">{l.cash || !l.ref ? "Cash" : `Check ${l.ref}`} · {fund?.name ?? "No fund"}</span>
                      <button className="open" aria-expanded={isOpen} onClick={() => setOpen((s) => { const n = new Set(s); if (n.has(l.key)) n.delete(l.key); else n.add(l.key); return n; })}>{isOpen ? "Done" : "Change"}</button>
                      <span className="cap">{cap}</span>
                    </div>
                    <div className="grid">
                      <SmartField label={`From, line ${i + 1}`} hideLabel mark={m("name")} caption={null} tight>
                        <input value={l.from} maxLength={100} onChange={(e) => change(l.key, { from: e.target.value }, "name")} onBlur={() => { if (l.edited.includes("name")) rematch(l); }} />
                      </SmartField>
                      <SmartField label={`Check or cash, line ${i + 1}`} hideLabel mark={m("checkNumber")} caption={null} tight>
                        <input value={l.cash ? "Cash" : l.ref} maxLength={20} onChange={(e) => { const v = e.target.value.trim(); change(l.key, /^cash$/i.test(v) || !v ? { cash: true, ref: "" } : { cash: false, ref: v.replace(/\D/g, "") }, "checkNumber"); }} />
                      </SmartField>
                      <SmartField label={`Fund, line ${i + 1}`} hideLabel mark={m("fund")} caption={null} tight>
                        <select value={l.fundId} onChange={(e) => { const f = fundOf.get(e.target.value); change(l.key, { fundId: e.target.value, ...(l.role.type !== "other" && !f?.givingFundId ? { role: { type: "other", accountId: usableIncome.find((a) => a.code === "4900")?.id ?? "" } } : {}) }, "fund"); }}>
                          {activeFunds.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
                        </select>
                      </SmartField>
                      <SmartField label={`Amount, line ${i + 1}`} hideLabel mark={m("amount")} caption={null} tight>
                        <input className="amount" inputMode="decimal" placeholder="0.00" value={l.amount} onChange={(e) => change(l.key, { amount: e.target.value }, "amount")} />
                      </SmartField>
                      <LineTick on={l.ticked} label={`Tick ${label}: it matches the photo`} onChange={(on) => change(l.key, { ticked: on })} />
                    </div>
                    <div className="under">
                      {cap}
                      <label className="goes">Goes in as
                        <select value={roleValue(l.role)} onChange={(e) => change(l.key, { role: roleFrom(e.target.value) })} data-testid="sp-role">{roleOptions(l)}</select>
                      </label>
                      {l.added && <button className="fhg-link small" onClick={() => setLines((list) => list.filter((x) => x.key !== l.key))}>Remove</button>}
                    </div>
                  </div>
                );
              })}
              <div className="sp-add">
                <button className="fhg-link" onClick={addLine} disabled={!canEdit}>+ Add a line</button>
                <span className="fhg-small fhg-muted">Names are matched to people in your church, so each gift lands on the right giving statement. A name we can't place goes in as other money until you choose the person.</span>
              </div>
            </section>

            <section className="fhg-card" aria-label="Totals and save">
              {totals.state === "match" && (
                <div className="sp-totals ok" data-testid="sp-totals" data-state="match"><Tick size={18} /><div><strong>Totals match</strong><span className="d">Sheet says {money(totals.sheet)} · lines add to {money(totals.lines)}</span></div></div>
              )}
              {totals.state === "off" && (
                <>
                  <div className="sp-totals off" data-testid="sp-totals" data-state="off" role="alert">
                    <Alert size={18} />
                    <div><strong>{totals.diff === null ? "The slip total isn't a dollar amount" : `Off by ${money(Math.abs(totals.diff))}`}</strong>
                      <span className="d">Sheet says {totals.sheet === null ? `"${slip}"` : money(totals.sheet)} · lines add to {money(totals.lines)}. Look again at the lines and the photo.</span></div>
                  </div>
                  <label className="sp-confirm">
                    <input type="checkbox" className="fhg-check" checked={sheetWrong} onChange={(e) => setSheetWrong(e.target.checked)} data-testid="sp-sheet-wrong" />
                    <span><strong>The lines are right. The total on the sheet is wrong.</strong><span className="d">Tick this only after you have compared every line with the photo. The deposit notes that you confirmed it.</span></span>
                  </label>
                </>
              )}
              <h3 style={{ font: "600 15px var(--fhg-sans)", margin: "20px 0 4px" }}>By fund</h3>
              {[...perFund.entries()].map(([id, c]) => {
                const f = fundOf.get(id);
                return <div className="fhg-kv" key={id}><span className="fhg-muted">{f ? <>{f.name}{f.restriction === "with_donor" ? " (restricted)" : ""}</> : <FundBadge name="Fund" />}</span><b>{money(c)}</b></div>;
              })}
              <div className="fhg-kv total"><span>Total</span><b data-testid="sp-total">{money(total)}</b></div>
              <div className="sp-savebar">
                <button className="fhg-btn primary" onClick={save} disabled={!!busy || !canEdit || !check.ok || !bankId} data-testid="sp-save">{busy ? `${busy}…` : "Save deposit"}</button>
                <button className="fhg-link" onClick={onStartOver} disabled={!!busy}>Start over</button>
                <span className="note" data-testid="sp-save-note">{check.ok ? "You save it. The Smart plan never saves or posts anything by itself." : check.reason}</span>
              </div>
              {!canEdit && <p className="fhg-small fhg-muted">Your role can look at the books but can't record deposits.</p>}
              {error && <div className="fhg-note bad" role="alert">{error}</div>}
            </section>
          </div>
        </div>
      </div>
    </>
  );
};
