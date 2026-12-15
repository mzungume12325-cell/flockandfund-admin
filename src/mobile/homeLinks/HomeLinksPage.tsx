import React from "react";
import { Link } from "react-router-dom";
import { Dialog, Icon } from "@mui/material";
import { KeyboardArrowUp, KeyboardArrowDown, Close, Add } from "@mui/icons-material";
import { ApiHelper, Permissions, UserHelper } from "@churchapps/apphelper";
import "../../accounting/accounting.css";
import "./homeLinks.css";
import { Badge, ErrorNote, Field, Loading, PageTop } from "../../accounting/ui";
import { useRequirePermission } from "../../hooks";
import {
  ADDABLE_TYPES, AUDIENCE_LABELS, HOME_LINKS_SETTING, KIND_LABELS, MAX_SHORTCUTS, canBeShortcut, changedLinks, childrenOf, countChanges, iconOf, inBottomBar,
  isWebAddress, keyOf, kindOf, memberSees, move, parseLayout, previewHome, serializeLayout, startingLayout, topLevel,
  type HomeLink, type HomeLinksLayout
} from "./homeLinksModel";

// Flock & Fund: Home links. Staff choose the big shortcut buttons at the top of the member app's Home, put the other
// links in order, rename them, switch some off Home and add new ones, with a phone preview that follows every change.
// Figma: page "Home links (staff)" 134:2 (editor 135:6, Add a link 135:622). Links are the church's b1Tab links
// (content API); the shortcuts and switched-off links are the public church setting "mobileHomeLinks".

interface Setting { id?: string; churchId?: string; keyName?: string; value?: string; public?: number }

const SUB = "Choose what your members see on the Home screen of your church's app. The preview changes as you go; members see it once you save.";
const sameJson = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
let tempCounter = 0;

const Switch: React.FC<{ on: boolean; label: string; disabled?: boolean; onChange: (on: boolean) => void; testId?: string }> = ({ on, label, disabled, onChange, testId }) => (
  <button type="button" role="switch" className="hl-switch" aria-checked={on} aria-label={label} disabled={disabled} onClick={() => onChange(!on)} data-testid={testId} />
);

const Order: React.FC<{ name: string; first: boolean; last: boolean; onMove: (d: -1 | 1) => void; testId: string }> = ({ name, first, last, onMove, testId }) => (
  <div className="hl-order">
    <button type="button" aria-label={`Move ${name} up`} disabled={first} onClick={() => onMove(-1)} data-testid={`${testId}-up`}><KeyboardArrowUp fontSize="small" /></button>
    <button type="button" aria-label={`Move ${name} down`} disabled={last} onClick={() => onMove(1)} data-testid={`${testId}-down`}><KeyboardArrowDown fontSize="small" /></button>
  </div>
);

const Chip: React.FC<{ link: HomeLink }> = ({ link }) => <span className="hl-chip" aria-hidden="true"><Icon>{iconOf(link)}</Icon></span>;

export const HomeLinksPage: React.FC = () => {
  const denied = useRequirePermission(Permissions.contentApi.content.edit);
  const churchName = UserHelper.currentUserChurch?.church?.name || "your church";
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [saved, setSaved] = React.useState<{ links: HomeLink[]; layout: HomeLinksLayout; setting: Setting | null } | null>(null);
  const [links, setLinks] = React.useState<HomeLink[]>([]);
  const [layout, setLayout] = React.useState<HomeLinksLayout>({ shortcuts: [], hidden: [] });
  const [saving, setSaving] = React.useState(false);
  const [saveError, setSaveError] = React.useState<string | null>(null);
  const [savedNote, setSavedNote] = React.useState(false);
  const [adding, setAdding] = React.useState(false);

  const load = React.useCallback(async () => {
    setLoadError(null);
    try {
      const [rawLinks, settings] = await Promise.all([
        ApiHelper.get("/links?category=b1Tab", "ContentApi") as Promise<HomeLink[]>,
        ApiHelper.get("/settings", "MembershipApi") as Promise<Setting[]>
      ]);
      const list = Array.isArray(rawLinks) ? rawLinks : [];
      const setting = (Array.isArray(settings) ? settings : []).find((s) => s.keyName === HOME_LINKS_SETTING) || null;
      const start = startingLayout(list, parseLayout(setting?.value));
      setSaved({ links: list, layout: start, setting });
      setLinks(list);
      setLayout(start);
    } catch {
      setLoadError("Your links didn't load. Check your connection and try again.");
    }
  }, []);
  React.useEffect(() => { load(); }, [load]);

  const dirty = !!saved && (!sameJson(saved.links, links) || !sameJson(saved.layout, layout));
  const changeCount = saved ? countChanges(saved.links, links) + (sameJson(saved.layout, layout) ? 0 : 1) : 0;
  React.useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  if (denied) return denied;
  if (loadError) {
    return (
      <div className="fhg">
        <PageTop title="Home links" sub={SUB} back={{ to: "/mobile/navigation", label: "Mobile app" }} />
        <div className="fhg-body">
          <section className="fhg-card" style={{ display: "grid", gap: 12 }} data-testid="home-links-error">
            <ErrorNote error={loadError} />
            <div><button className="fhg-btn" onClick={load}>Try again</button></div>
          </section>
        </div>
      </div>
    );
  }
  if (!saved) return <div className="fhg"><Loading what="Loading your links" /></div>;

  const touch = () => setSavedNote(false);
  const tops = topLevel(links);
  const byKey = (k: string) => links.find((l) => keyOf(l) === k);
  // Shortcuts that still work: a link that moved into the bottom bar since is left out (Home leaves it out too).
  const shortcutKeys = layout.shortcuts.filter((k) => { const l = byKey(k); return !!l && canBeShortcut(links, l); });
  const shortcuts = shortcutKeys.map(byKey) as HomeLink[];
  const candidates = links.filter((l) => canBeShortcut(links, l) && !layout.shortcuts.includes(keyOf(l)));
  const preview = previewHome(links, layout);

  const rename = (link: HomeLink, text: string) => { touch(); setLinks((all) => all.map((l) => (keyOf(l) === keyOf(link) ? { ...l, text } : l))); };
  const moveTop = (index: number, d: -1 | 1) => {
    touch();
    const order = move(tops, index, d);
    // Children keep their place after the top level; only the top level changes order.
    setLinks([...order, ...links.filter((l) => !order.includes(l))]);
  };
  const setShortcuts = (next: string[]) => { touch(); setLayout((lay) => ({ ...lay, shortcuts: next.slice(0, MAX_SHORTCUTS) })); };
  const setShown = (link: HomeLink, on: boolean) => {
    touch();
    const k = keyOf(link);
    setLayout((lay) => ({ ...lay, hidden: on ? lay.hidden.filter((h) => h !== k) : [...lay.hidden.filter((h) => h !== k), k] }));
  };
  const discard = () => { setLinks(saved.links); setLayout(saved.layout); setSaveError(null); };

  const save = async () => {
    setSaving(true);
    setSaveError(null);
    try {
      const toSave = changedLinks(saved.links, links);
      const tempIds = toSave.map((l) => l.tempId);
      const body = toSave.map(({ tempId: _t, ...l }) => l);
      const result: HomeLink[] = body.length ? await ApiHelper.post("/links", body, "ContentApi") : [];
      const idFor = new Map<string, string>();
      tempIds.forEach((t, i) => { if (t && result?.[i]?.id) idFor.set(t, result[i].id!); });
      const real = (k: string) => idFor.get(k) || k;
      const finalLayout = { shortcuts: layout.shortcuts.map(real).filter((k) => !k.startsWith("new-")), hidden: layout.hidden.map(real).filter((k) => !k.startsWith("new-")) };
      const setting: Setting = { ...(saved.setting || { churchId: UserHelper.currentUserChurch?.church?.id, keyName: HOME_LINKS_SETTING }), value: serializeLayout(finalLayout), public: 1 };
      await ApiHelper.post("/settings", [setting], "MembershipApi");
      await load();
      setSavedNote(true);
    } catch {
      setSaveError("Your changes weren't saved. Check your connection and try again.");
    } finally {
      setSaving(false);
    }
  };

  const addLink = (link: HomeLink) => {
    touch();
    const tempId = `new-${++tempCounter}`;
    const withId: HomeLink = { ...link, tempId, churchId: UserHelper.currentUserChurch?.church?.id, category: "b1Tab", visibility: "everyone", icon: iconOf(link), linkData: link.linkData || "", url: link.url || "" };
    setLinks((all) => [...topLevel(all), withId, ...all.filter((l) => !topLevel(all).includes(l))]);
    setAdding(false);
  };

  const rowBadges = (link: HomeLink) => {
    const out: React.ReactNode[] = [];
    if (layout.shortcuts.includes(keyOf(link)) && canBeShortcut(links, link)) out.push(<Badge key="s" tone="brand">Shortcut</Badge>);
    if (inBottomBar(links, link)) out.push(<Badge key="b">In the bottom bar</Badge>);
    if (link.visibility && AUDIENCE_LABELS[link.visibility]) out.push(<Badge key="a" tone="accent">{AUDIENCE_LABELS[link.visibility]}</Badge>);
    if (!link.id) out.push(<Badge key="n" tone="success">New</Badge>);
    return out;
  };

  return (
    <div className="fhg" data-testid="home-links-page">
      <PageTop title="Home links" sub={SUB} back={{ to: "/mobile/navigation", label: "Mobile app" }} />
      <div className="fhg-body">
        <div className="fhg-cols">
          <div className="fhg-stack">
            <section className="fhg-card" style={{ display: "grid", gap: 16 }} data-testid="home-links-shortcuts" aria-labelledby="hl-shortcuts-h">
              <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                <h2 className="fhg-h2" id="hl-shortcuts-h" style={{ flex: 1, margin: 0 }}>Shortcuts</h2>
                <Badge>{`${shortcuts.length} of ${MAX_SHORTCUTS}`}</Badge>
              </div>
              <p className="fhg-muted" style={{ margin: 0 }}>Up to four big buttons at the top of Home, in this order. Links already in the bottom bar can't be shortcuts: they're one tap away already. One shortcut on its own isn't shown as a button.</p>
              {shortcuts.length === 0
                ? <p className="fhg-muted" style={{ margin: 0 }} data-testid="home-links-no-shortcuts">No shortcuts. Home starts with your links.</p>
                : (
                  <ul className="hl-list">
                    {shortcuts.map((l, i) => (
                      <li key={keyOf(l)} className="hl-row" data-testid="home-links-shortcut">
                        <Order name={l.text || "link"} first={i === 0} last={i === shortcuts.length - 1} onMove={(d) => setShortcuts(move(shortcutKeys, i, d))} testId={`shortcut-${i}`} />
                        <Chip link={l} />
                        <div className="hl-what"><strong>{l.text || "Untitled"}</strong><span className="hl-kind">{kindOf(l)}</span></div>
                        <div className="hl-end">
                          <button type="button" className="hl-icon-btn" aria-label={`Remove ${l.text || "link"} from shortcuts`} onClick={() => setShortcuts(shortcutKeys.filter((k) => k !== keyOf(l)))} data-testid={`shortcut-${i}-remove`}><Close fontSize="small" /></button>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              <Field label="Add a shortcut">
                <select value="" disabled={shortcuts.length >= MAX_SHORTCUTS || candidates.length === 0} onChange={(e) => { if (e.target.value) setShortcuts([...shortcutKeys, e.target.value]); }} data-testid="home-links-add-shortcut">
                  <option value="">{shortcuts.length >= MAX_SHORTCUTS ? "Four is the most that fit" : candidates.length === 0 ? "No other links can be a shortcut" : "Choose a link…"}</option>
                  {candidates.map((l) => <option key={keyOf(l)} value={keyOf(l)}>{l.text || KIND_LABELS[l.linkType || ""] || "Untitled"}</option>)}
                </select>
              </Field>
            </section>

            <section className="fhg-card" style={{ display: "grid", gap: 16 }} data-testid="home-links-list" aria-labelledby="hl-list-h">
              <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
                <h2 className="fhg-h2" id="hl-list-h" style={{ flex: 1, margin: 0 }}>Your links</h2>
                <button type="button" className="fhg-btn small" onClick={() => setAdding(true)} data-testid="home-links-add"><Add fontSize="small" />Add a link</button>
              </div>
              <p className="fhg-muted" style={{ margin: 0 }}>{`Listed under "From ${churchName}" on Home, in this order. Click a name to rename it everywhere in the app. Switch a link off to keep it only under More.`}</p>
              {tops.length === 0
                ? <p className="fhg-muted" style={{ margin: 0 }}>No links yet. Add one, like your sermons or a page on your website.</p>
                : (
                  <ul className="hl-list">
                    {tops.map((l, i) => {
                      const k = keyOf(l);
                      const locked = inBottomBar(links, l) || (layout.shortcuts.includes(k) && canBeShortcut(links, l));
                      const isVotd = l.linkType === "votd";
                      const folderCount = childrenOf(links, l).length;
                      const kind = l.linkType === "folder" ? `Folder · ${folderCount === 1 ? "1 link" : `${folderCount} links`}` : isVotd ? "Verse of the day · has its own card on Home" : kindOf(l);
                      return (
                        <li key={k} className="hl-row" data-testid="home-links-row" data-key={k}>
                          <Order name={l.text || "link"} first={i === 0} last={i === tops.length - 1} onMove={(d) => moveTop(i, d)} testId={`row-${i}`} />
                          <Chip link={l} />
                          <div className="hl-what">
                            <input className="hl-name" value={l.text || ""} placeholder="Name" aria-label={`Name of ${KIND_LABELS[l.linkType || ""] || "link"} link`} maxLength={60} onChange={(e) => rename(l, e.target.value)} data-testid={`row-${i}-name`} />
                            <span className="hl-kind">{kind}</span>
                          </div>
                          <div className="hl-end">
                            {rowBadges(l)}
                            {!isVotd && (
                              <Switch
                                on={!layout.hidden.includes(k) || locked}
                                disabled={locked || !memberSees(l)}
                                label={`Show ${l.text || "this link"} on Home`}
                                onChange={(on) => setShown(l, on)}
                                testId={`row-${i}-show`}
                              />
                            )}
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              <p className="fhg-small fhg-muted" style={{ margin: 0 }}>To delete a link, change what it opens, give it a photo or choose who sees it, use <Link className="fhg-link" to="/mobile/navigation">Navigation</Link>.</p>
            </section>

            {(dirty || saveError || savedNote) && (
              <section className="fhg-card hl-savebar" data-testid="home-links-savebar" aria-live="polite">
                <strong>{saveError ? "Not saved" : dirty ? (changeCount === 1 ? "1 change not saved yet" : `${Math.max(changeCount, 1)} changes not saved yet`) : "Saved. Members see the new Home within a few minutes."}</strong>
                {saveError && <div style={{ flexBasis: "100%" }}><ErrorNote error={saveError} /></div>}
                {dirty && <button type="button" className="fhg-btn small" style={{ borderColor: "transparent" }} onClick={discard} disabled={saving} data-testid="home-links-discard">Undo changes</button>}
                {dirty && <button type="button" className="fhg-btn primary small" onClick={save} disabled={saving} data-testid="home-links-save">{saving ? "Saving…" : "Save"}</button>}
              </section>
            )}
          </div>

          <aside className="fhg-stack">
            <div className="hl-preview-wrap">
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <h2 className="fhg-h2" style={{ flex: 1, margin: 0 }}>Preview</h2>
                <Badge>A signed-in member's phone</Badge>
              </div>
              <PhonePreview churchName={churchName} preview={preview} />
              <p className="fhg-small fhg-muted" style={{ margin: 0 }}>Home also shows each member's own week (next service, serving, groups, the latest sermon) above these links.</p>
            </div>
          </aside>
        </div>
      </div>
      <AddLinkDialog open={adding} onClose={() => setAdding(false)} onAdd={addLink} />
    </div>
  );
};

const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase()).join("") || "C";

const PhonePreview: React.FC<{ churchName: string; preview: ReturnType<typeof previewHome> }> = ({ churchName, preview }) => {
  const nothing = preview.shortcuts.length === 0 && preview.list.length === 0 && preview.folders.length === 0 && preview.tiles.length === 0;
  return (
    <div className="hl-phone" data-testid="home-links-preview" role="img" aria-label={`Preview of Home: ${[...preview.shortcuts, ...preview.list].map((l) => l.text).join(", ") || "no links"}`}>
      <div className="hl-phone-body" aria-hidden="true">
        <div className="hl-phone-head">
          <span className="hl-phone-logo">{initials(churchName)}</span>
          <div><small>{churchName}</small><b>Good morning</b></div>
        </div>
        {preview.shortcuts.length >= 2 && (
          <div className="hl-phone-shortcuts" style={{ gridTemplateColumns: `repeat(${preview.shortcuts.length}, minmax(0, 1fr))` }} data-testid="preview-shortcuts">
            {preview.shortcuts.map((l) => <div key={keyOf(l)} className="hl-phone-shortcut"><span className="hl-phone-dot"><Icon>{iconOf(l)}</Icon></span><span>{l.text}</span></div>)}
          </div>
        )}
        {preview.give && <div className="hl-phone-give"><span>{`Give to ${churchName}`}</span><span>Give</span></div>}
        {preview.tiles.length > 0 && (
          <div className="hl-phone-tiles">{preview.tiles.map((l) => <div key={keyOf(l)} className="hl-phone-tile" style={{ backgroundImage: `linear-gradient(transparent, rgba(7,14,27,.7)), url("${l.photo}")` }}>{l.text}</div>)}</div>
        )}
        {(preview.list.length > 0 || preview.folders.length > 0) && <div className="hl-phone-section">{`From ${churchName}`}</div>}
        {preview.list.length > 0 && (
          <div className="hl-phone-list" data-testid="preview-list">
            {preview.list.map((l) => <div key={keyOf(l)} className="hl-phone-row"><span className="hl-phone-dot"><Icon>{iconOf(l)}</Icon></span><span>{l.text}</span><span>›</span></div>)}
          </div>
        )}
        {preview.folders.map((g) => (
          <React.Fragment key={keyOf(g.folder)}>
            <div className="hl-phone-section hl-phone-folder">{g.folder.text}</div>
            <div className="hl-phone-list">{g.children.map((c) => <div key={keyOf(c)} className="hl-phone-row"><span className="hl-phone-dot"><Icon>{iconOf(c)}</Icon></span><span>{c.text}</span><span>›</span></div>)}</div>
          </React.Fragment>
        ))}
        {nothing && <div className="hl-phone-empty">Home shows only the welcome and each member's own week.</div>}
      </div>
      <div className="hl-phone-bar" aria-hidden="true" data-testid="preview-bar">
        <div className="hl-phone-tab on"><Icon>home</Icon><span>Home</span></div>
        {preview.bar.map((t) => <div key={t.key} className="hl-phone-tab"><Icon>{t.icon}</Icon><span>{t.label}</span></div>)}
        {Array.from({ length: 3 - preview.bar.length }).map((_, i) => <div key={"gap" + i} />)}
        <div className="hl-phone-tab"><Icon>more_horiz</Icon><span>More</span></div>
      </div>
    </div>
  );
};

const AddLinkDialog: React.FC<{ open: boolean; onClose: () => void; onAdd: (l: HomeLink) => void }> = ({ open, onClose, onAdd }) => {
  const [text, setText] = React.useState("");
  const [type, setType] = React.useState("url");
  const [url, setUrl] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  React.useEffect(() => { if (open) { setText(""); setType("url"); setUrl(""); setError(null); } }, [open]);
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const name = text.trim() || (type !== "url" ? KIND_LABELS[type] : "");
    if (!name) return setError("Give the link a name.");
    if (type === "url" && !isWebAddress(url)) return setError("Enter the full web address, starting with https://");
    onAdd({ text: name, linkType: type, url: type === "url" ? url.trim() : "" });
  };
  return (
    <Dialog open={open} onClose={onClose} maxWidth="xs" fullWidth aria-labelledby="hl-add-title">
      <form className="fhg hl-dialog" style={{ padding: 24 }} onSubmit={submit} data-testid="home-links-add-dialog" noValidate>
        <h2 className="fhg-h2" id="hl-add-title" style={{ margin: 0 }}>Add a link</h2>
        <p className="fhg-muted" style={{ margin: 0 }}>It shows on Home and under More. You can move it or switch it off later.</p>
        <Field label="Name"><input value={text} onChange={(e) => setText(e.target.value)} maxLength={60} autoFocus data-testid="add-name" /></Field>
        <Field label="What it opens">
          <select value={type} onChange={(e) => setType(e.target.value)} data-testid="add-type">
            {ADDABLE_TYPES.map((t) => <option key={t} value={t}>{t === "url" ? "A web page" : KIND_LABELS[t]}</option>)}
          </select>
        </Field>
        {type === "url" && <Field label="Web address"><input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://" inputMode="url" data-testid="add-url" /></Field>}
        <ErrorNote error={error} />
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 12 }}>
          <button type="button" className="fhg-btn small" style={{ borderColor: "transparent" }} onClick={onClose}>Cancel</button>
          <button type="submit" className="fhg-btn primary small" data-testid="add-submit">Add link</button>
        </div>
      </form>
    </Dialog>
  );
};
