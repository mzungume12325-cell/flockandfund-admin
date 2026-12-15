import React from "react";
import PhotoCameraOutlined from "@mui/icons-material/PhotoCameraOutlined";
import LockOutlined from "@mui/icons-material/LockOutlined";
import FileUploadOutlined from "@mui/icons-material/FileUploadOutlined";
import ImageOutlined from "@mui/icons-material/ImageOutlined";
import ZoomInOutlined from "@mui/icons-material/ZoomInOutlined";
import ZoomOutOutlined from "@mui/icons-material/ZoomOutOutlined";
import RotateRightOutlined from "@mui/icons-material/RotateRightOutlined";
import OpenInFullOutlined from "@mui/icons-material/OpenInFullOutlined";
import VerifiedUserOutlined from "@mui/icons-material/VerifiedUserOutlined";
import WbSunnyOutlined from "@mui/icons-material/WbSunnyOutlined";
import ArticleOutlined from "@mui/icons-material/ArticleOutlined";
import CropFreeOutlined from "@mui/icons-material/CropFreeOutlined";
import "./smart.css";
import { Alert, Sparkle, Tick } from "./icons";
import { PhotoError, preparePhoto, type ReadyPhoto } from "./photo";
import { readPhoto, smartStatus } from "./smartApi";
import type { Mark, Reading } from "./smartForm";

// The pieces the Smart photo screens share. Figma page "Smart: photo to entry" (140:2).

export const SmartBadge: React.FC = () => <span className="sp-badge"><Sparkle size={12} />Smart plan</span>;

const CAPTIONS: Record<Mark, string> = { plain: "", read: "From the photo", check: "Check this: hard to read", checked: "Checked by you", suggested: "Suggested: same as last time" };

/** Smart / Field (140:110): a field that shows where its value came from. */
export const SmartField: React.FC<{ label: string; hideLabel?: boolean; mark: Mark; caption?: string | null; tight?: boolean; children: React.ReactNode; testid?: string }> = ({ label, hideLabel, mark, caption, tight, children, testid }) => {
  const text = caption === undefined ? CAPTIONS[mark] : caption;
  return (
    <label className={`sf ${mark}${tight ? " tight" : ""}`} data-mark={mark} data-testid={testid}>
      {hideLabel ? <span className="fhg-sr">{label}</span> : <span className="l">{label}</span>}
      <span className="sf-box">{!tight && (mark === "read" || mark === "check" || mark === "suggested") && <Sparkle />}{children}</span>
      {text ? <span className="sf-cap">{mark === "check" ? <Alert /> : mark === "checked" ? <Tick /> : mark === "plain" ? null : <Sparkle />}{text}</span> : null}
    </label>
  );
};

/** A dialog drawn inside the page (so it keeps the treasurer screens' colours), with Esc to close and focus kept inside. */
export const Modal: React.FC<{ title: string; onClose: () => void; narrow?: boolean; children: React.ReactNode; testid?: string }> = ({ title, onClose, narrow, children, testid }) => {
  const ref = React.useRef<HTMLDivElement>(null);
  const id = React.useId();
  React.useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    ref.current?.querySelector<HTMLElement>("[data-autofocus], button, input, a")?.focus();
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key !== "Tab" || !ref.current) return;
      const items = [...ref.current.querySelectorAll<HTMLElement>("button:not([disabled]), input:not([type=hidden]):not(.fhg-sr), a[href], select")].filter((el) => el.offsetParent !== null);
      if (!items.length) return;
      const first = items[0]; const last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); } else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener("keydown", key);
    return () => { document.removeEventListener("keydown", key); before?.focus?.(); };
  }, []);
  return (
    <div className="sp-scrim" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className={"sp-dialog" + (narrow ? " narrow" : "")} role="dialog" aria-modal="true" aria-labelledby={id} ref={ref} data-testid={testid}>
        <h2 id={id}>{title}</h2>
        <button className="x" aria-label="Close" onClick={onClose}>×</button>
        {children}
      </div>
    </div>
  );
};

/** The photo beside the form: zoom, rotate, full size, and a box where the chosen line was read. */
export const PhotoPane: React.FC<{ photo: ReadyPhoto; boxes: { top: number; bottom: number; red?: boolean }[]; kept: string; caption: string; collapsible?: boolean }> = ({ photo, boxes, kept, caption }) => {
  const [zoom, setZoom] = React.useState(100);
  const [turn, setTurn] = React.useState(0);
  const [full, setFull] = React.useState(false);
  const [hidden, setHidden] = React.useState(false);
  const sideways = turn % 180 !== 0;
  return (
    <div>
      <div className="sp-photo" data-testid="sp-photo">
        <div className="bar">
          <ImageOutlined fontSize="small" />
          <span className="name" title={photo.name}>{photo.name}</span>
          <button aria-label="Zoom out" onClick={() => setZoom((z) => Math.max(50, z - 25))}><ZoomOutOutlined fontSize="small" /></button>
          <span className="pct" aria-live="polite">{zoom}%</span>
          <button aria-label="Zoom in" onClick={() => setZoom((z) => Math.min(300, z + 25))}><ZoomInOutlined fontSize="small" /></button>
          <button aria-label="Turn the photo" onClick={() => setTurn((t) => (t + 90) % 360)}><RotateRightOutlined fontSize="small" /></button>
          <button aria-label="Show the photo full size" onClick={() => setFull(true)}><OpenInFullOutlined fontSize="small" /></button>
          <button className="sp-phone-only hide-btn" aria-expanded={!hidden} onClick={() => setHidden((h) => !h)}>{hidden ? "Show" : "Hide"}</button>
        </div>
        <div className={"view" + (hidden ? " hide" : "")} tabIndex={0} role="region" aria-label="Your photo">
          <div className="frame" style={{ width: `${zoom}%`, transform: `rotate(${turn}deg)${sideways ? ` scale(${Math.min(1, photo.height / photo.width)})` : ""}` }}>
            <img src={photo.url} alt="Your photo" />
            {boxes.map((b, i) => <span key={i} className={"box" + (b.red ? " red" : "")} style={{ top: `${b.top * 100}%`, height: `${(b.bottom - b.top) * 100}%` }} />)}
          </div>
        </div>
        <div className="foot"><VerifiedUserOutlined fontSize="small" />{kept}</div>
      </div>
      <p className="sp-photo-caption" style={{ marginTop: 10 }}>{caption}</p>
      {full && (
        <div className="sp-full" role="dialog" aria-modal="true" aria-label="Your photo, full size" onClick={() => setFull(false)}>
          <img src={photo.url} alt="Your photo, full size" style={{ transform: `rotate(${turn}deg)` }} />
          <button className="fhg-btn small" autoFocus onClick={() => setFull(false)}>Close</button>
        </div>
      )}
    </div>
  );
};

// ---------- Fill from a photo: the button, the photo dialogs, and the Smart-off note ----------

type Step = { at: "closed" } | { at: "add"; error?: string } | { at: "reading"; photo: ReadyPhoto } | { at: "couldnt"; photo: ReadyPhoto; reason: string } | { at: "off" };

const WORDS = {
  deposit: {
    title: "Fill this deposit from a photo",
    lead: "Take a photo of the count sheet, the checks or the deposit slip. We read it and fill in the form. You check every line before anything is saved.",
    reading: "Reading your count sheet…",
    keep: "We keep the photo with this deposit as part of the record, so you can look at it later."
  },
  bill: {
    title: "Fill this payment from a photo",
    lead: "Take a photo of the bill or the receipt. We read it and fill in the form. You check every field before anything is saved.",
    reading: "Reading your bill…",
    keep: "We keep the photo with this payment as part of the record, so you can look at it later."
  }
};

/**
 * Everything behind "Fill from a photo". `on` is null while the server is asked whether the church has
 * the Smart plan; when it doesn't, the button shows a lock and a short note instead of sending anything.
 */
export function usePhotoFill(kind: "deposit" | "bill", onRead: (reading: Reading, photo: ReadyPhoto) => void) {
  const [on, setOn] = React.useState<boolean | null>(null);
  const [step, setStep] = React.useState<Step>({ at: "closed" });
  const run = React.useRef(0);
  React.useEffect(() => { smartStatus().then((s) => setOn(!!s.photoEntry)).catch(() => setOn(false)); }, []);

  const start = () => setStep(on ? { at: "add" } : { at: "off" });
  const close = () => { run.current++; setStep({ at: "closed" }); };

  const take = async (file: File | undefined | null) => {
    if (!file) return;
    let photo: ReadyPhoto;
    try { photo = await preparePhoto(file); } catch (e) { setStep({ at: "add", error: e instanceof PhotoError ? e.message : "We couldn't open that photo. Try another one." }); return; }
    const mine = ++run.current;
    setStep({ at: "reading", photo });
    try {
      const r = await readPhoto(kind, photo);
      if (mine !== run.current) return;
      if (!r.readable) { setStep({ at: "couldnt", photo, reason: r.reason }); return; }
      setStep({ at: "closed" });
      onRead(r, photo);
    } catch (e) {
      if (mine !== run.current) return;
      setStep({ at: "add", error: (e as Error).message });
    }
  };

  const w = WORDS[kind];
  const ui = (
    <>
      {step.at === "add" && <AddPhoto what={kind === "deposit" ? "sheet" : "bill"} title={w.title} lead={w.lead} keep={w.keep} error={step.error} onClose={close} onFile={take} />}
      {step.at === "reading" && (
        <Modal title={w.reading} onClose={close} narrow testid="sp-reading">
          <div className="sp-reading">
            <div className="sp-thumb"><img src={step.photo.url} alt="" /><span className="scan" /></div>
            <div role="status">
              <p className="fhg-muted" style={{ marginBottom: 14 }}>This usually takes a few seconds.</p>
              <div className="sp-bar" aria-hidden="true" />
              <ul className="sp-steps">
                <li>Finding the date and the total</li>
                <li>Reading each line</li>
                <li>{kind === "deposit" ? "Matching names and funds" : "Looking up what you chose last time"}</li>
              </ul>
            </div>
          </div>
          <div className="sp-calm"><VerifiedUserOutlined fontSize="small" />Nothing is filled in or saved until you have checked it.</div>
          <div className="sp-foot"><button className="fhg-btn small" onClick={close}>Cancel</button></div>
        </Modal>
      )}
      {step.at === "couldnt" && (
        <Modal title="We couldn't read this photo" onClose={close} narrow testid="sp-couldnt">
          <p className="fhg-muted" style={{ marginTop: -8 }}>{step.reason} Nothing was filled in.</p>
          <div className="sp-reading">
            <div className="sp-thumb blur"><img src={step.photo.url} alt="" /><span className="warn"><Alert size={16} /></span></div>
            <div>
              <strong>Try again with:</strong>
              <ul className="sp-try">
                <li><WbSunnyOutlined fontSize="small" />More light: turn on a lamp or move near a window</li>
                <li><ArticleOutlined fontSize="small" />The phone held straight above the {kind === "deposit" ? "sheet" : "bill"}</li>
                <li><CropFreeOutlined fontSize="small" />All four corners of the {kind === "deposit" ? "sheet" : "bill"} in the photo</li>
              </ul>
            </div>
          </div>
          <p className="fhg-small fhg-muted">Handwriting that is very faint or crossed out may still need typing by hand. That is fine: the form works the same either way.</p>
          <div className="sp-foot">
            <button className="fhg-btn small" onClick={close}>Fill it in by hand</button>
            <button className="fhg-btn small primary" onClick={() => setStep({ at: "add" })}><PhotoCameraOutlined fontSize="small" />Try another photo</button>
          </div>
        </Modal>
      )}
    </>
  );
  return { on, start, ui, offOpen: step.at === "off", closeOff: close };
}

const AddPhoto: React.FC<{ what: string; title: string; lead: string; keep: string; error?: string; onClose: () => void; onFile: (f: File | null | undefined) => void }> = ({ what, title, lead, keep, error, onClose, onFile }) => {
  const [over, setOver] = React.useState(false);
  const file = React.useRef<HTMLInputElement>(null);
  const camera = React.useRef<HTMLInputElement>(null);
  return (
    <Modal title={title} onClose={onClose} testid="sp-add">
      <p className="fhg-muted" style={{ marginTop: -8 }}>{lead}</p>
      <div
        className={"sp-drop" + (over ? " over" : "")}
        onDragOver={(e) => { e.preventDefault(); setOver(true); }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); onFile(e.dataTransfer.files[0]); }}
      >
        <span className="up"><FileUploadOutlined /></span>
        <strong>Drop a photo here</strong>
        <span className="fhg-small fhg-muted">A JPG or PNG picture. One photo at a time.</span>
        <div className="row">
          <button className="fhg-btn small primary" data-autofocus onClick={() => file.current?.click()}><ImageOutlined fontSize="small" />Choose a file</button>
          <button className="fhg-btn small" onClick={() => camera.current?.click()}><PhotoCameraOutlined fontSize="small" />Take a photo</button>
        </div>
        <span className="fhg-small fhg-muted">"Take a photo" opens the camera on a phone or tablet.</span>
        <input ref={file} className="fhg-sr" type="file" accept="image/*" tabIndex={-1} aria-label="Choose a photo" data-testid="sp-file" onChange={(e) => { onFile(e.target.files?.[0]); e.target.value = ""; }} />
        <input ref={camera} className="fhg-sr" type="file" accept="image/*" capture="environment" tabIndex={-1} aria-label="Take a photo" onChange={(e) => { onFile(e.target.files?.[0]); e.target.value = ""; }} />
      </div>
      {error && <div className="fhg-note bad" role="alert" style={{ marginTop: 0 }}>{error}</div>}
      <div>
        <strong style={{ display: "block", marginBottom: 10 }}>What works best</strong>
        <div className="sp-tips">
          <div><ArticleOutlined fontSize="small" /><strong>Lay it flat</strong><span className="fhg-small fhg-muted">On a table, not in your hand.</span></div>
          <div><WbSunnyOutlined fontSize="small" /><strong>Bright, even light</strong><span className="fhg-small fhg-muted">No shadows or glare on the numbers.</span></div>
          <div><CropFreeOutlined fontSize="small" /><strong>The whole {what}</strong><span className="fhg-small fhg-muted">All four corners in the photo.</span></div>
        </div>
      </div>
      <div className="sp-privacy"><VerifiedUserOutlined fontSize="small" /><span>Your photo is sent to our AI provider so it can be read. They do not use it to train their AI. {keep}</span></div>
      <div className="sp-foot"><button className="fhg-link" onClick={onClose}>Cancel</button></div>
    </Modal>
  );
};

/** The header button (with the Smart plan badge), and the note shown instead when the church doesn't have the Smart plan. */
export const FillButton: React.FC<{ fill: ReturnType<typeof usePhotoFill>; disabled?: boolean }> = ({ fill, disabled }) => (
  <div className="sp-entry">
    <SmartBadge />
    <button className="fhg-btn small" onClick={fill.start} disabled={disabled || fill.on === null} aria-haspopup="dialog" data-testid="sp-fill">
      {fill.on === false ? <LockOutlined fontSize="small" /> : <PhotoCameraOutlined fontSize="small" />}Fill from a photo
    </button>
    {fill.offOpen && (
      <div className="sp-pop" role="dialog" aria-label="Fill from a photo" data-testid="sp-off">
        <div className="head"><strong>Fill from a photo</strong><SmartBadge /></div>
        <p>Take a photo of the count sheet, the checks or a bill, and the form fills itself in for you to check and save.</p>
        <div className="lock"><LockOutlined fontSize="small" /><span>This is part of the Smart plan, which your church hasn't switched on. If you'd like it, ask your church admin.</span></div>
        <p className="fhg-small fhg-muted">Nothing is sent anywhere until your church switches it on.</p>
        <div className="foot"><button className="fhg-btn small" autoFocus onClick={fill.closeOff}>Got it</button></div>
      </div>
    )}
  </div>
);

/** The gold tip in the side column (Figma 01a/01b), shown only when the church has the Smart plan. */
export const SmartTip: React.FC<{ fill: ReturnType<typeof usePhotoFill>; children: React.ReactNode }> = ({ fill, children }) => (fill.on ? <div className="sp-tip"><Sparkle size={16} /><span>{children}</span></div> : null);

export const LineTick: React.FC<{ on: boolean; label: string; onChange: (on: boolean) => void }> = ({ on, label, onChange }) => (
  <button type="button" className="sp-tick" aria-pressed={on} aria-label={label} title={on ? "Ticked: matches the photo" : "Tick when it matches the photo"} onClick={() => onChange(!on)}><Tick size={16} /></button>
);
