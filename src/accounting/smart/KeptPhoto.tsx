import React from "react";
import { photoOf } from "./smartApi";

/** "Photo" beside a deposit or payment that was filled from a photo: opens the photo kept with it. Works with the Smart plan off too. */
export const KeptPhotoLink: React.FC<{ source: "deposit" | "payment"; id: string }> = ({ source, id }) => {
  const [state, setState] = React.useState<"idle" | "busy" | "none">("idle");
  const [url, setUrl] = React.useState<string | null>(null);
  const open = async () => {
    setState("busy");
    try { setUrl((await photoOf(source, id)).url); setState("idle"); } catch { setState("none"); }
  };
  return (
    <>
      {state === "none" ? <span className="fhg-small">(no photo kept)</span> : <button className="fhg-link small" onClick={open} disabled={state === "busy"} data-testid="sp-kept-photo">Photo</button>}
      {url && (
        <div className="sp-full" role="dialog" aria-modal="true" aria-label="The photo kept with this entry" onClick={() => setUrl(null)}>
          <img src={url} alt="The photo kept with this entry" />
          <button className="fhg-btn small" autoFocus onClick={() => setUrl(null)}>Close</button>
        </div>
      )}
    </>
  );
};
