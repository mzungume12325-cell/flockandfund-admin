import React from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ApiHelper, UserHelper } from "@churchapps/apphelper";
import { Permissions } from "@churchapps/helpers";
import "../accounting/accounting.css";
import { Badge, ErrorNote, Loading, PageTop, useLoad } from "../accounting/ui";

// Flock & Fund: Reported messages, for church staff (App Review guideline 1.2). Members report a message from the
// group chat; here staff see it in context and remove it for everyone or close the report. Figma page
// "Reported messages (staff)" (112:596): list 112:597, one report 112:631. Who sees it: Content / Edit, the
// permission that already lets staff delete any chat message.

export interface Report {
  id: string;
  messageId: string;
  conversationId?: string;
  contentType?: string;
  reason: string;
  reasonLabel: string;
  note?: string | null;
  messageContent?: string | null;
  messageTimeSent?: string | null;
  status: "open" | "dismissed" | "removed";
  dateCreated?: string;
  resolvedAt?: string | null;
  reportedPersonId?: string | null;
  reportedByPersonId?: string;
  reportedName: string;
  reportedByName: string;
  resolvedByName: string;
  groupId?: string | null;
  groupName: string;
}
interface ContextMessage { id: string; personId?: string; displayName?: string; content?: string; timeSent?: string }
interface OneReport extends Report { messageExists: boolean; context: ContextMessage[] }

export async function reportsCall<T>(method: "GET" | "POST", path: string): Promise<T> {
  const api = ApiHelper.getConfig("MessagingApi");
  let res: Response;
  try {
    res = await fetch((api?.url ?? "") + "/reports" + path, { method, headers: { Authorization: `Bearer ${api?.jwt ?? ""}` } });
  } catch {
    throw new Error("Couldn't reach the server. Check your connection and try again.");
  }
  const data = await res.json().catch(() => null);
  if (res.status === 401) throw new Error("You need permission to edit content to see reported messages.");
  if (!res.ok) throw new Error((data as { error?: string } | null)?.error || "Something went wrong. Please try again.");
  return data as T;
}

export const canReviewReports = () => UserHelper.checkAccess(Permissions.contentApi.content.edit);

const when = (iso?: string | null) => {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const today = new Date();
  const sameDay = d.toDateString() === today.toDateString();
  return sameDay ? d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" }) + " today" : d.toLocaleDateString(undefined, { month: "long", day: "numeric" });
};
const where = (r: Report) => [r.reportedName || "Someone", r.groupName ? "in " + r.groupName : r.contentType === "privateMessage" ? "in a private message" : ""].filter(Boolean).join(" ");
const tone = (reason: string) => (reason === "harassment" || reason === "inappropriate" ? "danger" : "neutral") as "danger" | "neutral";
const TABS: [Report["status"], string][] = [["open", "Open"], ["removed", "Removed"], ["dismissed", "Dismissed"]];
const SUB = "Messages your members flagged in group chats and private messages. Please look at each one within a day.";

export const ReportedMessagesPage: React.FC = () => {
  const [params, setParams] = useSearchParams();
  const reportId = params.get("report");
  if (!canReviewReports()) {
    return (
      <div className="fhg">
        <PageTop title="Reported messages" sub={SUB} back={{ to: "/groups", label: "Groups" }} />
        <div className="fhg-body"><div className="fhg-note bad" role="alert">You need permission to edit content to see reported messages.</div></div>
      </div>
    );
  }
  return reportId
    ? <OneReportView id={reportId} onBack={() => setParams({})} />
    : <ReportList open={(id) => setParams({ report: id })} />;
};

const ReportList: React.FC<{ open: (id: string) => void }> = ({ open }) => {
  const [status, setStatus] = React.useState<Report["status"]>("open");
  const { data, error } = useLoad(() => reportsCall<Report[]>("GET", "?status=" + status), [status]);
  const { data: count } = useLoad(() => reportsCall<{ open: number }>("GET", "/count"), []);
  return (
    <div className="fhg" data-testid="reported-messages">
      <PageTop title="Reported messages" sub={SUB} back={{ to: "/groups", label: "Groups" }} />
      <div className="fhg-body">
        <div className="fhg-stack">
          <div role="tablist" aria-label="Which reports" style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {TABS.map(([key, label]) => (
              <button key={key} type="button" role="tab" aria-selected={status === key} data-testid={`reports-tab-${key}`} className={"fhg-btn small" + (status === key ? " primary" : "")} onClick={() => setStatus(key)}>
                {key === "open" && count ? `${label} · ${count.open}` : label}
              </button>
            ))}
          </div>
          <ErrorNote error={error} />
          {!data && !error && <Loading what="Loading reports" />}
          {data && data.length === 0 && (
            <section className="fhg-card" data-testid="reports-none"><p className="fhg-muted" style={{ margin: 0 }}>{status === "open" ? "Nothing to look at. When a member reports a message, it shows up here and you get an email." : "None yet."}</p></section>
          )}
          {data && data.length > 0 && (
            <section className="fhg-card" style={{ padding: 0 }} data-testid="reports-list">
              {data.map((r, i) => (
                <div key={r.id} data-testid="report-row" style={{ display: "flex", gap: 16, alignItems: "center", padding: "16px 24px", borderTop: i ? "1px solid var(--fhg-border-default)" : 0 }}>
                  <div style={{ flex: 1, minWidth: 0, display: "grid", gap: 4 }}>
                    <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
                      <Badge tone={tone(r.reason)}>{r.reasonLabel}</Badge>
                      <strong>{where(r)}</strong>
                    </div>
                    <div style={{ overflowWrap: "anywhere" }}>{r.messageContent ? `“${r.messageContent}”` : <span className="fhg-muted">(no text)</span>}</div>
                    <div className="fhg-small fhg-muted">
                      {["Reported by " + (r.reportedByName || "a member"), when(r.dateCreated), r.note ? `“${r.note}”` : ""].filter(Boolean).join(" · ")}
                      {r.status !== "open" && ` · ${r.status === "removed" ? "Removed" : "Closed"}${r.resolvedByName ? " by " + r.resolvedByName : ""}`}
                    </div>
                  </div>
                  <button type="button" className="fhg-btn small" onClick={() => open(r.id)} data-testid={`report-open-${r.id}`}>Open</button>
                </div>
              ))}
            </section>
          )}
          <p className="fhg-small fhg-muted" style={{ margin: 0 }}>If a message breaks the law or someone is in danger, contact the authorities as well.</p>
        </div>
      </div>
    </div>
  );
};

const OneReportView: React.FC<{ id: string; onBack: () => void }> = ({ id, onBack }) => {
  const { data, error, reload } = useLoad(() => reportsCall<OneReport>("GET", "/" + encodeURIComponent(id)), [id]);
  const [busy, setBusy] = React.useState(false);
  const [actionError, setActionError] = React.useState<string | null>(null);
  const [done, setDone] = React.useState<string | null>(null);

  const act = async (what: "remove" | "dismiss") => {
    if (busy) return;
    setBusy(true);
    setActionError(null);
    try {
      await reportsCall("POST", `/${encodeURIComponent(id)}/${what}`);
      setDone(what === "remove" ? "The message was removed for everyone." : "The report is closed. The message stays.");
      reload();
    } catch (e) {
      setActionError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const back = <button type="button" className="fhg-link small" onClick={onBack} data-testid="report-back">← Reported messages</button>;
  if (error) return <div className="fhg"><div className="fhg-body"><div className="fhg-stack">{back}<ErrorNote error={error} /></div></div></div>;
  if (!data) return <Loading what="Loading the report" />;
  const name = data.reportedName || "this person";
  return (
    <div className="fhg" data-testid="report-detail">
      <div className="fhg-top">
        <div>
          {back}
          <h1 className="fhg-title">{data.reasonLabel}</h1>
          <p className="fhg-sub">{[where(data), "reported by " + (data.reportedByName || "a member") + (data.dateCreated ? " at " + when(data.dateCreated) : "")].join(" · ")}</p>
        </div>
      </div>
      <div className="fhg-body">
        <div className="fhg-cols">
          <div className="fhg-stack">
            <section className="fhg-card" style={{ display: "grid", gap: 8 }} data-testid="report-context">
              <h2>In the conversation</h2>
              {(data.messageExists && data.context.length > 0 ? data.context : [{ id: data.messageId, displayName: data.reportedName, content: data.messageContent || "", timeSent: data.messageTimeSent || undefined }]).map((m) => {
                const hit = m.id === data.messageId;
                return (
                  <div key={m.id} data-testid={hit ? "report-context-hit" : "report-context-message"} style={{ padding: "8px 12px", borderRadius: 12, background: hit ? "var(--fhg-bg-danger-subtle)" : undefined, border: hit ? "1px solid var(--fhg-text-danger)" : "1px solid transparent" }}>
                    <div className="fhg-small fhg-muted">{[m.displayName || (hit ? data.reportedName : ""), when(m.timeSent)].filter(Boolean).join(" · ")}</div>
                    <div style={{ fontWeight: hit ? 600 : 400, overflowWrap: "anywhere" }}>{m.content}</div>
                  </div>
                );
              })}
              {!data.messageExists && <p className="fhg-small fhg-muted" style={{ margin: 0 }} data-testid="report-message-gone">This message has already been removed. This is the copy kept with the report.</p>}
            </section>
            {data.note && (
              <section className="fhg-card" style={{ display: "grid", gap: 6 }}>
                <strong>Note from {data.reportedByName || "the member"}</strong>
                <p style={{ margin: 0, overflowWrap: "anywhere" }}>“{data.note}”</p>
              </section>
            )}
          </div>
          <div className="fhg-stack">
            <section className="fhg-card" style={{ display: "grid", gap: 12 }}>
              <h2>What to do</h2>
              {done && <div className="fhg-note plain" role="status" data-testid="report-done">{done}</div>}
              {data.status === "open" ? (
                <>
                  <button type="button" className="fhg-btn primary wide" disabled={busy} onClick={() => act("remove")} data-testid="report-remove">Remove the message</button>
                  <p className="fhg-small fhg-muted" style={{ margin: 0 }}>It disappears for everyone straight away. This report keeps a copy of what was said.</p>
                  <button type="button" className="fhg-btn wide" disabled={busy} onClick={() => act("dismiss")} data-testid="report-dismiss">Leave it and close the report</button>
                </>
              ) : (
                <p style={{ margin: 0 }} data-testid="report-status">{data.status === "removed" ? "Removed" : "Closed, message left"}{data.resolvedByName ? " by " + data.resolvedByName : ""}{data.resolvedAt ? ", " + when(data.resolvedAt) : ""}.</p>
              )}
              <ErrorNote error={actionError} />
            </section>
            <section className="fhg-card" style={{ display: "grid", gap: 8 }}>
              <strong>If it keeps happening</strong>
              <p className="fhg-small fhg-muted" style={{ margin: 0 }}>
                {data.groupId ? "Remove " + name + " from the group on the group's page, or turn" : "Turn"} on “Disable private messages” on {name}'s person page. The member who reported it can also block {name} in the app.
              </p>
              {data.reportedPersonId && <Link to={`/people/${data.reportedPersonId}`} data-testid="report-person-link">Open {name}'s person page →</Link>}
              {data.groupId && <Link to={`/groups/${data.groupId}`} data-testid="report-group-link">Open {data.groupName || "the group"} →</Link>}
            </section>
          </div>
        </div>
      </div>
    </div>
  );
};

/** "Reported messages (2)" for the Groups page header; nothing for people who can't review reports. */
export const useOpenReportCount = () => {
  const [count, setCount] = React.useState<number | null>(null);
  React.useEffect(() => {
    if (!canReviewReports()) return;
    let live = true;
    reportsCall<{ open: number }>("GET", "/count").then((c) => { if (live) setCount(c.open); }).catch(() => undefined);
    return () => { live = false; };
  }, []);
  return count;
};

export default ReportedMessagesPage;
