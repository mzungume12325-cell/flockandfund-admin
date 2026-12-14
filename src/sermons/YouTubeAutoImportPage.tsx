import React from "react";
import { Link } from "react-router-dom";
import { ApiHelper, Permissions } from "@churchapps/apphelper";
import "../accounting/accounting.css";
import { ErrorNote, Field, Loading, PageTop, useLoad } from "../accounting/ui";
import { useRequirePermission } from "../hooks";

// Flock & Fund: new videos on the church's YouTube channel become sermons by themselves. The server checks every
// few hours (Api: content/helpers/YouTubeAutoImport.ts). Figma: page "Sermons (staff)" (86:65): off 86:66, on 86:121.

interface AutoImportConfig { channelId: string; channelTitle?: string; playlistId: string; since: string; lastRun?: string; lastAdded?: number; lastError?: string }
interface AutoImportState { available: boolean; config: AutoImportConfig | null; added?: number; error?: string }
interface Playlist { id: string; title: string }

async function call(method: "GET" | "POST", path = "", body?: unknown): Promise<AutoImportState> {
  const api = ApiHelper.getConfig("ContentApi");
  let res: Response;
  try {
    res = await fetch((api?.url ?? "") + "/sermons/youtubeAutoImport" + path, {
      method,
      headers: { Authorization: `Bearer ${api?.jwt ?? ""}`, ...(body !== undefined ? { "Content-Type": "application/json" } : {}) },
      body: body !== undefined ? JSON.stringify(body) : undefined
    });
  } catch {
    throw new Error("Couldn't reach the server. Check your connection and try again.");
  }
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error((data as { error?: string } | null)?.error || "Something went wrong. Please try again.");
  return data as AutoImportState;
}

const when = (iso?: string) => {
  if (!iso) return "";
  const d = new Date(iso);
  const today = new Date().toDateString() === d.toDateString();
  const time = d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  return today ? `today at ${time}` : `${d.toLocaleDateString(undefined, { month: "long", day: "numeric" })} at ${time}`;
};
const sermons = (n: number) => (n === 1 ? "1 new sermon" : `${n} new sermons`);

const GoodToKnow: React.FC = () => (
  <section className="fhg-card">
    <h2 className="fhg-h2" style={{ marginBottom: 8 }}>Good to know</h2>
    <ul className="fhg-muted" style={{ margin: 0, paddingLeft: 20, display: "grid", gap: 8 }}>
      <li>When you turn it on, videos from the last two weeks come in too.</li>
      <li>A video is never added twice, and deleting a sermon here doesn't touch YouTube.</li>
      <li>Videos play inside the app; people don't need a YouTube account.</li>
    </ul>
  </section>
);

export const YouTubeAutoImportPage: React.FC = () => {
  const denied = useRequirePermission(Permissions.contentApi.streamingServices.edit);
  const load = useLoad(() => call("GET"));
  const lists = useLoad(() => ApiHelper.get("/playlists", "ContentApi") as Promise<Playlist[]>);
  const [channel, setChannel] = React.useState("");
  const [playlistId, setPlaylistId] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [done, setDone] = React.useState<string | null>(null);
  const state = load.data;
  const config = state?.config;

  React.useEffect(() => {
    if (!config) return;
    setChannel((c) => c || (config.channelTitle ? config.channelTitle + " · " : "") + config.channelId);
    setPlaylistId(config.playlistId || "");
  }, [config]);

  if (denied) return denied;
  if (load.error) return <div className="fhg"><div className="fhg-body"><ErrorNote error={load.error} /></div></div>;
  if (!state) return <div className="fhg"><Loading /></div>;

  const back = { to: "/sermons", label: "Sermons" };
  const playlistName = (id: string) => (lists.data || []).find((p) => p.id === id)?.title || "";
  // The field shows "Name · UC…" once saved; send just the id part back so the server does not look it up by name.
  const channelToSend = channel.includes(" · ") ? channel.split(" · ").pop() || "" : channel;

  const save = async (enabled = true) => {
    setBusy(true); setError(null); setDone(null);
    try {
      const next = await call("POST", "", enabled ? { channel: channelToSend.trim(), playlistId, enabled: true } : { enabled: false });
      load.setData(next);
      if (!enabled) { setChannel(""); setPlaylistId(""); setDone("Turned off. Sermons already added stay."); } else if (next.error) setError("Saved, but YouTube didn't answer: " + next.error);
      else setDone(next.added ? `Done. ${sermons(next.added)} added.` : "Done. Nothing new on the channel right now.");
    } catch (e) {
      setError((e as Error).message);
    } finally { setBusy(false); }
  };

  const status = config
    ? `From ${config.channelTitle || "your channel"} on YouTube${config.playlistId && playlistName(config.playlistId) ? `, into ${playlistName(config.playlistId)}` : ""}.`
      + (config.lastRun ? ` Last checked ${when(config.lastRun)}: ${config.lastError ? "YouTube didn't answer." : config.lastAdded ? sermons(config.lastAdded) + " added." : "nothing new."}` : "")
    : "Keep posting on YouTube as you do now. Every few hours we look for new videos and add them to Sermons.";

  return (
    <div className="fhg">
      <PageTop title="Add sermons from YouTube" back={back} sub="New videos on your church's YouTube channel show up in the app by themselves." />
      <div className="fhg-body">
        <div className="fhg-cols">
          <div className="fhg-stack">
            <section className="fhg-card" style={{ display: "grid", gap: 14 }} data-testid="yt-auto-card">
              <h2>{config ? "Bringing in new videos automatically" : "Bring in new videos automatically"}</h2>
              <p className="fhg-muted" style={{ margin: 0 }} data-testid="yt-auto-status">{status}</p>
              {!state.available && (
                <div className="fhg-note warn" role="status" data-testid="yt-auto-unavailable">YouTube isn't connected on our server yet, so this can't check your channel. We're on it.</div>
              )}
              <Field label="Your YouTube channel">
                <input className="fhg-input" data-testid="yt-auto-channel" value={channel} onChange={(e) => setChannel(e.target.value)} placeholder="youtube.com/@yourchurch" disabled={busy || !state.available} />
              </Field>
              <Field label="Add them to this playlist (optional)">
                <select className="fhg-input" data-testid="yt-auto-playlist" value={playlistId} onChange={(e) => setPlaylistId(e.target.value)} disabled={busy || !state.available}>
                  <option value="">No playlist</option>
                  {(lists.data || []).map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
                </select>
              </Field>
              <div style={{ display: "flex", gap: 16, alignItems: "center", flexWrap: "wrap" }}>
                <button className="fhg-btn primary" data-testid="yt-auto-save" onClick={() => save(true)} disabled={busy || !state.available || !channel.trim()}>
                  {busy ? "Checking…" : config ? "Save and check now" : "Turn on"}
                </button>
                {config
                  ? <button className="fhg-btn" data-testid="yt-auto-off" onClick={() => save(false)} disabled={busy}>Turn off</button>
                  : <span className="fhg-small fhg-muted">Paste the channel's link or its @handle. Shorts and streams that haven't ended are left out.</span>}
              </div>
              <ErrorNote error={error} />
              {done && <div className="fhg-note ok" role="status" data-testid="yt-auto-done">{done}</div>}
            </section>
            <section className="fhg-card">
              <strong style={{ display: "block" }}>Want older videos too?</strong>
              <Link to="/sermons/bulk">Import past videos once</Link>
            </section>
          </div>
          <aside className="fhg-stack"><GoodToKnow /></aside>
        </div>
      </div>
    </div>
  );
};

export default YouTubeAutoImportPage;
