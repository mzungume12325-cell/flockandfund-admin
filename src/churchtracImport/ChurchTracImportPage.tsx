import React from "react";
import { Link, useLocation } from "react-router-dom";
import { ApiHelper, Permissions, UserHelper } from "@churchapps/apphelper";
import "../accounting/accounting.css";
import { Badge, ErrorNote, PageTop } from "../accounting/ui";
import { acctGet, type Status } from "../accounting/api";
import {
  BATCH_PREFIX, GIFT_FIELDS, PEOPLE_FIELDS, chunk, columnCount, donationPayload, groupByMonth, groupGivers, giverKey, guessColumns, guessFund, importedMonths,
  joinSplitGifts, looksLikeHeader, missingFields, money, parseCsv, personPayload, planPeople, readGifts, readPeople,
  type ExistingPerson, type Fund, type GiftField, type GiverGroup, type ImportKind, type PeopleField
} from "./churchtrac";
import { SPREADSHEET_ACCEPT, readSpreadsheet, type Sheet } from "./spreadsheet";

// Flock & Fund: "Bring in from ChurchTrac". Staff upload ChurchTrac's CSV exports (everyone, and gifts by date),
// say which column is which (the files have no column names), check what will come in, and save it through the
// usual people and giving routes. Figma: page "ChurchTrac import (staff)" 103:2 — start 103:7, columns 103:40,
// people 104:111, gifts 104:179, done 104:275. Logic and tests: churchtrac.ts. The column order we guess
// is an assumption until a real ChurchTrac export has been seen.

type Step = "start" | "columns" | "check" | "done";
interface ApiPerson { id: string; name?: { first?: string; last?: string; nick?: string; display?: string }; contactInfo?: { email?: string }; donorNumber?: string; householdId?: string }
interface Loaded { people: (ExistingPerson & { display: string })[]; funds: Fund[]; batches: { id: string; name?: string }[]; booksFrom: string | null }
interface Result { kind: ImportKind; text: string; partial?: boolean }

const KIND_TEXT: Record<ImportKind, { title: string; how: string; button: string; tip: string }> = {
  people: { title: "People and families", how: "In ChurchTrac, run the report that lists everyone and save it as a CSV or Excel file.", button: "Choose the people file", tip: "People already in your list are left as they are." },
  gifts: { title: "Past gifts", how: "Run the giving report that lists each gift by date, and save it as a CSV or Excel file.", button: "Choose the gifts file", tip: "Bring people in first, so each gift finds its giver." }
};
const HOW: Record<string, string> = { envelope: "by envelope number", email: "by email", name: "by name" };

async function loadEverything(): Promise<Loaded> {
  const [people, funds, batches] = await Promise.all([
    ApiHelper.get("/people", "MembershipApi") as Promise<ApiPerson[]>,
    ApiHelper.get("/funds", "GivingApi") as Promise<Fund[]>,
    ApiHelper.get("/donationbatches", "GivingApi") as Promise<{ id: string; name?: string }[]>
  ]);
  // When the church keeps its books here, gifts dated after its cutover day post to the books like any other gift.
  const status = await acctGet<Status>("/status").catch((): null => null);
  const cutover = status?.enabled && status.setupDone && status.settings?.cutoverDate ? String(status.settings.cutoverDate).slice(0, 10) : null;
  return {
    people: (people || []).map((p) => ({ id: p.id, first: p.name?.first || "", last: p.name?.last || "", nick: p.name?.nick || "", email: p.contactInfo?.email || "", donorNumber: p.donorNumber || "", householdId: p.householdId, display: p.name?.display || [p.name?.first, p.name?.last].filter(Boolean).join(" ") }))
      .sort((a, b) => (a.last + " " + a.first).localeCompare(b.last + " " + b.first)),
    funds: (funds || []).filter((f) => f.name).sort((a, b) => a.name.localeCompare(b.name)),
    batches: batches || [],
    booksFrom: cutover
  };
}

const plural = (n: number, one: string, many = one + "s") => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;

const Line: React.FC<{ title: React.ReactNode; detail?: React.ReactNode; children?: React.ReactNode; testid?: string }> = ({ title, detail, children, testid }) => (
  <div className="fhg-todo" data-testid={testid}>
    <div style={{ minWidth: 0 }}><strong>{title}</strong>{detail && <span className="d">{detail}</span>}</div>
    {children && <div style={{ flex: "0 0 auto", display: "flex", gap: 8, alignItems: "center" }}>{children}</div>}
  </div>
);

const Stat: React.FC<{ label: string; value: string; note?: string; testid?: string }> = ({ label, value, note, testid }) => (
  <section className="fhg-card fhg-stat" data-testid={testid}><div className="fhg-label">{label}</div><div className="v">{value}</div>{note && <div className="n">{note}</div>}</section>
);

export const ChurchTracImportPage: React.FC = () => {
  const [step, setStep] = React.useState<Step>("start");
  const [kind, setKind] = React.useState<ImportKind>("people");
  const [fileName, setFileName] = React.useState("");
  const [rows, setRows] = React.useState<string[][]>([]);
  const [sheets, setSheets] = React.useState<Sheet[]>([]);
  const [sheet, setSheet] = React.useState(0);
  const [hasHeader, setHasHeader] = React.useState(false);
  const [mapping, setMapping] = React.useState<string[]>([]);
  const [loaded, setLoaded] = React.useState<Loaded | null>(null);
  const [fundFor, setFundFor] = React.useState<Record<string, string>>({});
  const [giverFor, setGiverFor] = React.useState<Record<string, string>>({});
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState<string | null>(null);
  const [result, setResult] = React.useState<Result | null>(null);
  const fileInput = React.useRef<HTMLInputElement>(null);

  const canPeople = UserHelper.checkAccess(Permissions.membershipApi.people.edit);
  const canGifts = UserHelper.checkAccess(Permissions.givingApi.donations.edit);
  const data = hasHeader ? rows.slice(1) : rows;
  const firstRow = hasHeader ? 2 : 1;

  const pick = (k: ImportKind) => { setKind(k); setError(null); fileInput.current?.click(); };
  const takeRows = (parsed: string[][]) => {
    const header = looksLikeHeader(parsed[0], kind);
    setRows(parsed); setHasHeader(header);
    setMapping(guessColumns(parsed, kind, header));
  };
  const onFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    let read: Sheet[];
    setBusy("Reading");
    try { read = await readSpreadsheet(file, parseCsv); } catch (err) { setError((err as Error).message); return; } finally { setBusy(null); }
    // An Excel file opens on its first sheet; when that one is empty, on the first sheet with rows.
    const first = read.findIndex((s) => s.rows.length > 0);
    if (first < 0) { setError("That file is empty."); return; }
    setFileName(file.name); setSheets(read); setSheet(first);
    takeRows(read[first].rows);
    setError(null); setStep("columns");
  };
  const pickSheet = (i: number) => { setSheet(i); if (sheets[i].rows.length) takeRows(sheets[i].rows); else { setRows([]); setMapping([]); } };
  const toggleHeader = (on: boolean) => { setHasHeader(on); setMapping(guessColumns(rows, kind, on)); };

  const toCheck = async () => {
    setBusy("Loading"); setError(null);
    try {
      const l = await loadEverything();
      setLoaded(l);
      if (kind === "gifts") {
        const gifts = joinSplitGifts(readGifts(data, mapping as GiftField[], firstRow).gifts);
        const f: Record<string, string> = {};
        for (const c of new Set(gifts.flatMap((g) => g.parts.map((p) => p.category)))) f[c] = fundFor[c] ?? guessFund(c, l.funds);
        setFundFor(f);
        const g: Record<string, string> = {};
        for (const grp of groupGivers(gifts, l.people)) g[grp.key] = giverFor[grp.key] ?? (grp.match.kind === "person" ? grp.match.personId : grp.match.kind === "anonymous" ? "anonymous" : "");
        setGiverFor(g);
      }
      setStep("check");
    } catch (e) { setError((e as Error).message || "Couldn't load your church's people and funds. Try again."); } finally { setBusy(null); }
  };

  const startOver = () => { setStep("start"); setRows([]); setSheets([]); setSheet(0); setFileName(""); setResult(null); setError(null); };
  // "Start again" links to this same address: a new visit starts over.
  const location = useLocation();
  React.useEffect(() => { startOver(); }, [location.key]);

  // ---------- screens ----------

  const hidden = <input ref={fileInput} type="file" accept={SPREADSHEET_ACCEPT} style={{ display: "none" }} onChange={onFile} data-testid="ct-file" />;

  if (step === "start" || step === "done") {
    return (
      <div className="fhg">
        {hidden}
        <PageTop title="Bring in from ChurchTrac" back={{ to: "/people", label: "People" }} sub="Move your people and past gifts over from ChurchTrac. Nothing is saved until the last step." />
        <div className="fhg-body">
          <div className="fhg-cols">
            <div className="fhg-stack">
              {step === "done" && result && (
                <section className="fhg-card" style={{ display: "grid", gap: 12 }} data-testid="ct-done">
                  <div className={"fhg-note " + (result.partial ? "bad" : "ok")} style={{ marginTop: 0 }} role="status">{result.text}</div>
                  <p className="fhg-muted">{result.kind === "people" ? "You can find them in your people list." : "You can see them on the Batches page, or on each person's giving."}</p>
                  <div className="fhg-actions">
                    {result.kind === "people" ? <Link className="fhg-btn primary" to="/people">See your people</Link> : <Link className="fhg-btn primary" to="/donations/batches">See the batches</Link>}
                    <button className="fhg-btn" onClick={startOver}>Bring in another file</button>
                  </div>
                </section>
              )}
              {step === "start" && (["people", "gifts"] as ImportKind[]).map((k) => {
                const allowed = k === "people" ? canPeople : canGifts;
                return (
                  <section key={k} className="fhg-card" style={{ display: "grid", gap: 12 }} data-testid={"ct-start-" + k}>
                    <h2>{KIND_TEXT[k].title}</h2>
                    <p className="fhg-muted">{KIND_TEXT[k].how}</p>
                    <div style={{ display: "flex", gap: 16, alignItems: "center", flexWrap: "wrap" }}>
                      <button className={"fhg-btn" + (k === "people" ? " primary" : "")} onClick={() => pick(k)} disabled={!allowed} data-testid={"ct-choose-" + k}>{KIND_TEXT[k].button}</button>
                      <span className="fhg-small fhg-muted">{allowed ? KIND_TEXT[k].tip : "You need permission to edit " + (k === "people" ? "people" : "donations") + " for this."}</span>
                    </div>
                  </section>
                );
              })}
              <ErrorNote error={error} />
            </div>
            <aside className="fhg-stack">
              <section className="fhg-card">
                <h2 className="fhg-h2" style={{ marginBottom: 8 }}>Good to know</h2>
                <ul className="fhg-muted" style={{ margin: 0, paddingLeft: 20, display: "grid", gap: 8 }}>
                  <li>Nothing changes until you press Bring them in.</li>
                  <li>Gifts from a month you already brought in are not brought in twice.</li>
                  <li>Your ChurchTrac files stay on this computer; only what you bring in is saved.</li>
                </ul>
              </section>
            </aside>
          </div>
        </div>
      </div>
    );
  }

  if (step === "columns") {
    const fields = (kind === "people" ? PEOPLE_FIELDS : GIFT_FIELDS) as [string, string][];
    const missing = missingFields(kind, mapping);
    const n = columnCount(rows);
    const setCol = (i: number, f: string) => setMapping((m) => m.map((x, k) => (k === i ? f : x !== "skip" && x === f ? "skip" : x)));
    const needs = kind === "people"
      ? [["First and last name", mapping.includes("fullName") || (mapping.includes("firstName") && mapping.includes("lastName"))], ["A family number or family name", mapping.includes("familyId") || mapping.includes("familyName")], ["Email, phones, birthday, address", ["email", "homePhone", "mobilePhone", "birthDate", "address1"].some((f) => mapping.includes(f))], ["Envelope number, for matching gifts", mapping.includes("envelope")]] as [string, boolean][]
      : [["Date and amount", mapping.includes("date") && mapping.includes("amount")], ["Who gave (name, envelope or email)", ["giver", "envelope", "email"].some((f) => mapping.includes(f))], ["Category", mapping.includes("category")], ["Type or check number", mapping.includes("type") || mapping.includes("checkNumber")]] as [string, boolean][];
    return (
      <div className="fhg">
        {hidden}
        <PageTop title="Which column is which?" back={{ to: "/churchtrac-import", label: "Start again" }} sub="ChurchTrac files have no column names, so tell us what each column holds. We made a first guess." />
        <div className="fhg-body">
          <div className="fhg-cols">
            <section className="fhg-card" style={{ display: "grid", gap: 12 }}>
              <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}><strong data-testid="ct-file-name">{fileName}</strong><Badge>{plural(data.length, "row")}</Badge></div>
              {sheets.length > 1 && (
                <label style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
                  <span>This file has {sheets.length} sheets. Bring in from</span>
                  <select className="fhg-input tight" style={{ width: 220 }} value={sheet} onChange={(e) => pickSheet(Number(e.target.value))} data-testid="ct-sheet">
                    {sheets.map((s, i) => <option key={i} value={i}>{s.name || `Sheet ${i + 1}`}{s.rows.length ? "" : " (empty)"}</option>)}
                  </select>
                </label>
              )}
              {rows.length === 0 && <div className="fhg-note warn" style={{ marginTop: 0 }}>This sheet is empty. Pick another one.</div>}
              <label style={{ display: "flex", gap: 10, alignItems: "center", cursor: "pointer" }}>
                <input type="checkbox" className="fhg-check" checked={hasHeader} onChange={(e) => toggleHeader(e.target.checked)} data-testid="ct-header" />
                <span>The first row holds column names, not a {kind === "people" ? "person" : "gift"}</span>
              </label>
              <div data-testid="ct-columns">
                {Array.from({ length: n }, (_, i) => {
                  const samples = data.map((r) => r[i] || "").filter(Boolean).slice(0, 3);
                  return (
                    <Line key={i} testid={"ct-col-" + i} title={hasHeader && rows[0][i] ? rows[0][i] : `Column ${i + 1}`} detail={samples.length ? samples.join(", ") : "Empty"}>
                      <select className="fhg-input tight" style={{ width: 220 }} aria-label={`What column ${i + 1} holds`} value={mapping[i] || "skip"} onChange={(e) => setCol(i, e.target.value)} data-testid={"ct-map-" + i}>
                        {fields.map(([f, label]) => <option key={f} value={f}>{label}</option>)}
                      </select>
                    </Line>
                  );
                })}
              </div>
            </section>
            <aside className="fhg-stack" style={{ gap: 12 }}>
              <section className="fhg-card" style={{ display: "grid", gap: 10 }}>
                <h2 className="fhg-h2">What we need</h2>
                {needs.map(([t, ok]) => <div key={t} style={{ display: "flex", gap: 10, alignItems: "center" }}><Badge tone={ok ? "success" : "accent"}>{ok ? "Found" : "Not found"}</Badge><span>{t}</span></div>)}
              </section>
              {missing.length > 0 && <div className="fhg-note warn" data-testid="ct-missing">Still needed: {missing.join(", ")}.</div>}
              <button className="fhg-btn primary wide" onClick={toCheck} disabled={missing.length > 0 || !!busy} data-testid="ct-next">{busy ? "Loading…" : "Next: check what comes in"}</button>
              <button className="fhg-btn wide" onClick={() => pick(kind)}>Choose another file</button>
              <ErrorNote error={error} />
            </aside>
          </div>
        </div>
      </div>
    );
  }

  // ---------- check ----------
  if (!loaded) return null;
  const back = <button className="fhg-btn wide" onClick={() => setStep("columns")} disabled={!!busy}>Back</button>;

  if (kind === "people") {
    const { people, problems } = readPeople(data, mapping as PeopleField[], firstRow);
    const plan = planPeople(people, loaded.people);
    const nameOf = (id: string) => loaded.people.find((p) => p.id === id)?.display || "";
    const save = async () => {
      setBusy("Saving"); setError(null);
      let saved = 0;
      try {
        const needHouse = plan.families.filter((f) => !f.householdId);
        const ids = new Map<string, string>(plan.families.filter((f) => f.householdId).map((f) => [f.key, f.householdId!]));
        for (const part of chunk(needHouse, 50)) {
          const made = await ApiHelper.post("/households", part.map((f) => ({ name: f.name })), "MembershipApi") as { id: string }[];
          part.forEach((f, i) => ids.set(f.key, made[i].id));
        }
        const all = plan.families.flatMap((f) => f.members.map((m) => personPayload(m, ids.get(f.key)!)));
        for (const part of chunk(all, 50)) {
          await ApiHelper.post("/people", part, "MembershipApi");
          saved += part.length;
          setBusy(`Saving ${saved} of ${all.length}`);
        }
        setResult({ kind, text: `${plural(saved, "person", "people")} in ${plural(plan.families.length, "family", "families")} are now in your people list.` });
        setStep("done");
      } catch (e) {
        setResult({ kind, partial: true, text: `Something went wrong after ${plural(saved, "person", "people")} were saved: ${(e as Error).message || "the server didn't answer"}. Bringing the file in again skips the ones already saved.` });
        setStep("done");
      } finally { setBusy(null); }
    };
    return (
      <div className="fhg">
        <PageTop title="Check the people" back={{ to: "/churchtrac-import", label: "Start again" }} sub="This is what will come in. Nobody is saved yet." />
        <div className="fhg-body">
          <div className="fhg-cols">
            <div className="fhg-stack">
              <div className="fhg-stats">
                <Stat testid="ct-stat-new" label="New people" value={String(plan.newCount)} note={"in " + plural(plan.families.length, "family", "families")} />
                <Stat testid="ct-stat-here" label="Already here" value={String(plan.alreadyHere.length)} note="left as they are" />
                <Stat testid="ct-stat-problems" label="Can't use" value={String(problems.filter((p) => p.reason.startsWith("No ")).length)} note="rows with no name" />
              </div>
              <section className="fhg-card" data-testid="ct-families">
                <h2 className="fhg-h2" style={{ marginBottom: 4 }}>New families</h2>
                {plan.families.length === 0 && <p className="fhg-muted">Everyone in this file is already in your people list.</p>}
                {plan.families.map((f) => (
                  <Line key={f.key} title={f.householdId ? `Joining ${nameOf(plan.alreadyHere.find((a) => a.person.familyKey === f.key)?.existingId || "")}'s family` : `${f.name} family`}
                    detail={f.members.map((m) => `${m.nick || m.first} (${m.role.toLowerCase()})`).join(", ") + (f.members[0].address1 ? ` · ${f.members[0].address1}${f.members[0].city ? ", " + f.members[0].city : ""}` : "") + (f.members.find((m) => m.envelope) ? ` · envelope ${f.members.find((m) => m.envelope)!.envelope}` : "")}>
                    <Badge tone="brand">{plural(f.members.length, "person", "people")}</Badge>
                  </Line>
                ))}
              </section>
              {plan.alreadyHere.length > 0 && (
                <section className="fhg-card" data-testid="ct-already">
                  <h2 className="fhg-h2" style={{ marginBottom: 4 }}>Already here, left as they are</h2>
                  {plan.alreadyHere.map((a) => <Line key={a.person.row} title={`${a.person.first} ${a.person.last}`} detail={a.how === "email" ? "Same email as someone in your list" : "Same first and last name as someone in your list"}><Badge>Skipped</Badge></Line>)}
                </section>
              )}
              {problems.length > 0 && (
                <section className="fhg-card" data-testid="ct-problems">
                  <h2 className="fhg-h2" style={{ marginBottom: 4 }}>Rows to know about</h2>
                  {problems.map((p, i) => <Line key={i} title={`Row ${p.row}`} detail={p.reason}><Badge tone={p.reason.startsWith("No ") ? "danger" : "accent"}>{p.reason.startsWith("No ") ? "Left out" : "Brought in"}</Badge></Line>)}
                </section>
              )}
            </div>
            <aside className="fhg-stack" style={{ gap: 12 }}>
              <button className="fhg-btn primary wide" onClick={save} disabled={!!busy || plan.newCount === 0} data-testid="ct-save">{busy || `Bring in ${plural(plan.newCount, "person", "people")}`}</button>
              {back}
              <ErrorNote error={error} />
              <p className="fhg-small fhg-muted">Envelope numbers are saved on each person so gifts can find them later.</p>
            </aside>
          </div>
        </div>
      </div>
    );
  }

  // gifts
  const { gifts: giftRows, problems } = readGifts(data, mapping as GiftField[], firstRow);
  // A gift split across categories is several rows in ChurchTrac and one gift here (joinSplitGifts says how).
  const gifts = joinSplitGifts(giftRows);
  const splitCount = gifts.filter((g) => g.parts.length > 1).length;
  const givers = groupGivers(gifts, loaded.people);
  const months = groupByMonth(gifts, importedMonths(loaded.batches));
  const fresh = months.filter((m) => !m.already);
  const freshGifts = fresh.flatMap((m) => m.gifts);
  const freshCents = freshGifts.reduce((a, g) => a + g.cents, 0);
  const parts = gifts.flatMap((g) => g.parts);
  const categories = [...new Set(parts.map((p) => p.category))];
  const toCheckList = givers.filter((g) => g.match.kind === "review");
  const matched = givers.filter((g) => g.match.kind !== "review");
  const undecided = toCheckList.filter((g) => !giverFor[g.key]).length;
  const unmapped = categories.filter((c) => freshGifts.some((g) => g.parts.some((p) => p.category === c)) && !fundFor[c]).length;
  const dates = gifts.map((g) => g.date).sort();
  const shortDay = (iso: string) => new Date(iso + "T12:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
  const inBooks = loaded.booksFrom ? freshGifts.filter((g) => g.date > loaded.booksFrom!) : [];
  const blocker = freshGifts.length === 0 ? "Every month in this file is already here." : undecided ? `Choose who gave for ${plural(undecided, "giver")} first.` : unmapped ? `Choose a fund for ${plural(unmapped, "category", "categories")} first.` : null;

  const personSelect = (g: GiverGroup) => {
    const likely = g.match.kind === "review" ? g.match.candidates : [];
    return (
      <select className="fhg-input tight" style={{ width: 240 }} aria-label={`Who gave as ${g.label}`} value={giverFor[g.key] || ""} onChange={(e) => setGiverFor((m) => ({ ...m, [g.key]: e.target.value }))} data-testid="ct-giver-pick">
        <option value="">Choose a person…</option>
        <option value="anonymous">Keep as anonymous</option>
        {likely.length > 0 && <optgroup label="Likely">{likely.map((id) => <option key={"l" + id} value={id}>{loaded.people.find((p) => p.id === id)?.display}</option>)}</optgroup>}
        <optgroup label="Everyone">{loaded.people.map((p) => <option key={p.id} value={p.id}>{p.display}{p.donorNumber ? ` (envelope ${p.donorNumber})` : ""}</option>)}</optgroup>
      </select>
    );
  };

  const save = async () => {
    setBusy("Saving"); setError(null);
    let saved = 0;
    let made = 0;
    try {
      // Look again right before saving, so a month brought in meanwhile (another tab, another person) is refused.
      const latest = importedMonths(await ApiHelper.get("/donationbatches", "GivingApi") as { name?: string }[]);
      const todo = fresh.filter((m) => !latest.has(m.month));
      const total = todo.reduce((a, m) => a + m.gifts.length, 0);
      for (const m of todo) {
        const [batch] = await ApiHelper.post("/donationbatches", [{ name: m.name, batchDate: m.batchDate }], "GivingApi") as { id: string }[];
        made++;
        const bodies = m.gifts.map((g) => { const who = giverFor[giverKey(g)]; return donationPayload(g, batch.id, who && who !== "anonymous" ? who : null, (c) => fundFor[c]); });
        for (const part of chunk(bodies, 50)) {
          await ApiHelper.post("/donations", part, "GivingApi");
          saved += part.length;
          setBusy(`Saving ${saved} of ${total}`);
        }
      }
      const cents = todo.reduce((a, m) => a + m.cents, 0);
      setResult({ kind, text: `${plural(saved, "gift")} in ${plural(made, "batch", "batches")} are in. Total ${money(cents)}.` + (todo.length < fresh.length ? " A month brought in meanwhile was left out." : "") });
      setStep("done");
    } catch (e) {
      setResult({ kind, partial: true, text: `Something went wrong after ${plural(saved, "gift")} were saved: ${(e as Error).message || "the server didn't answer"}. Delete the "${BATCH_PREFIX}…" batch that is not complete on the Batches page, then bring the file in again.` });
      setStep("done");
    } finally { setBusy(null); }
  };

  return (
    <div className="fhg">
      <PageTop title="Check the gifts" back={{ to: "/churchtrac-import", label: "Start again" }} sub="Tell us where each ChurchTrac category goes and who gave the gifts we couldn't place." />
      <div className="fhg-body">
        <div className="fhg-cols">
          <div className="fhg-stack">
            <div className="fhg-stats">
              <Stat testid="ct-stat-gifts" label="Gifts" value={String(freshGifts.length)} note={dates.length ? `from ${shortDay(dates[0])} to ${shortDay(dates[dates.length - 1])}` : undefined} />
              <Stat testid="ct-stat-total" label="Total" value={money(freshCents)} note="fees noted on each gift" />
              <Stat testid="ct-stat-check" label="To check" value={plural(undecided, "giver")} note={undecided ? "before you can bring them in" : "all givers placed"} />
            </div>
            {inBooks.length > 0 && (
              <div className="fhg-note warn" style={{ marginTop: 0 }} data-testid="ct-books-warning">
                {plural(inBooks.length, "gift")} ({money(inBooks.reduce((t, g) => t + g.cents, 0))}) {inBooks.length === 1 ? "is" : "are"} dated on or after {shortDay(new Date(Date.parse(loaded.booksFrom! + "T12:00:00Z") + 864e5).toISOString().slice(0, 10))}, when your books here begin. {inBooks.length === 1 ? "It" : "They"} will show in your books as money waiting to be deposited. If those gifts are already in your books, take them out of the file and bring in only the earlier ones.
              </div>
            )}
            <section className="fhg-card" data-testid="ct-categories">
              <h2 className="fhg-h2">Where each category goes</h2>
              <p className="fhg-muted" style={{ marginBottom: 4 }}>Each ChurchTrac category becomes gifts to one of your funds.</p>
              {splitCount > 0 && <p className="fhg-small fhg-muted" style={{ marginBottom: 4 }} data-testid="ct-splits">{plural(splitCount, "gift")} {splitCount === 1 ? "was" : "were"} split across categories in ChurchTrac. Each comes in as one gift, with its amount shared between the funds you choose.</p>}
              {categories.map((c) => {
                const list = parts.filter((p) => p.category === c);
                return (
                  <Line key={c} title={c} detail={`${plural(list.length, "gift")} · ${money(list.reduce((a, g) => a + g.cents, 0))}`}>
                    <select className="fhg-input tight" style={{ width: 220 }} aria-label={`Fund for ${c}`} value={fundFor[c] || ""} onChange={(e) => setFundFor((m) => ({ ...m, [c]: e.target.value }))} data-testid="ct-fund-pick">
                      <option value="">Choose a fund…</option>
                      {loaded.funds.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
                    </select>
                  </Line>
                );
              })}
            </section>
            {toCheckList.length > 0 && (
              <section className="fhg-card" data-testid="ct-givers">
                <h2 className="fhg-h2">Givers to check</h2>
                <p className="fhg-muted" style={{ marginBottom: 4 }}>We couldn't match these names to anyone. Pick the person, or keep the gifts as anonymous.</p>
                {toCheckList.map((g) => <Line key={g.key} testid="ct-giver" title={g.label} detail={`${plural(g.count, "gift")} · ${money(g.cents)}${g.envelope ? ` · envelope ${g.envelope}` : ""}`}>{personSelect(g)}</Line>)}
              </section>
            )}
            {matched.length > 0 && (
              <section className="fhg-card" data-testid="ct-matched">
                <details>
                  <summary style={{ cursor: "pointer" }}><strong>{plural(matched.length, "giver")} matched</strong> <span className="fhg-muted">· check or change them</span></summary>
                  {matched.map((g) => <Line key={g.key} title={g.label} detail={`${plural(g.count, "gift")} · ${money(g.cents)} · ${g.match.kind === "person" ? "matched " + HOW[g.match.how] : "no name in the file"}`}>{personSelect(g)}</Line>)}
                </details>
              </section>
            )}
            <section className="fhg-card" data-testid="ct-months">
              <h2 className="fhg-h2" style={{ marginBottom: 4 }}>By month</h2>
              {months.map((m) => (
                <Line key={m.month} testid={"ct-month-" + m.month} title={m.name.replace(BATCH_PREFIX, "")} detail={m.already ? `Already brought in, so these ${plural(m.gifts.length, "gift")} are left out` : `${plural(m.gifts.length, "gift")} · ${money(m.cents)} · becomes the batch "${m.name}"`}>
                  <Badge tone={m.already ? "accent" : "success"}>{m.already ? "Already here" : "New"}</Badge>
                </Line>
              ))}
            </section>
            {problems.length > 0 && (
              <section className="fhg-card" data-testid="ct-problems">
                <h2 className="fhg-h2" style={{ marginBottom: 4 }}>Rows left out</h2>
                {problems.map((p, i) => <Line key={i} title={`Row ${p.row}`} detail={p.reason}><Badge tone="danger">Left out</Badge></Line>)}
              </section>
            )}
          </div>
          <aside className="fhg-stack" style={{ gap: 12 }}>
            <button className="fhg-btn primary wide" onClick={save} disabled={!!busy || !!blocker} data-testid="ct-save">{busy || `Bring in ${plural(freshGifts.length, "gift")}`}</button>
            {blocker && <p className="fhg-small fhg-muted" data-testid="ct-blocker">{blocker}</p>}
            {back}
            <ErrorNote error={error} />
            <section className="fhg-card">
              <h2 className="fhg-h2" style={{ marginBottom: 8 }}>Good to know</h2>
              <ul className="fhg-muted" style={{ margin: 0, paddingLeft: 20, display: "grid", gap: 8 }}>
                <li>Givers are matched by envelope number first, then email, then name.</li>
                <li>ChurchTrac's processing fee is kept in each gift's note.</li>
                <li>To redo a month, delete its batch on the Batches page first.</li>
              </ul>
            </section>
          </aside>
        </div>
      </div>
    </div>
  );
};


export default ChurchTracImportPage;
