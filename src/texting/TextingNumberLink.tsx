import React from "react";
import { Link } from "react-router-dom";
import { numberCall, prettyNumber, type NumberState } from "./TextingNumberPage";

// The line in Settings → Texting that leads to "Get a texting number". It shows nothing at all while the
// server has the feature switched off, so stock B1 settings look unchanged until then.
export const TextingNumberLink: React.FC = () => {
  const [state, setState] = React.useState<NumberState | null>(null);
  React.useEffect(() => { let live = true; numberCall("GET").then((s) => { if (live) setState(s); }).catch(() => undefined); return () => { live = false; }; }, []);
  if (!state || (!state.available && state.status === "none")) return null;
  const text = state.status === "ready" ? `Your texting number ${prettyNumber(state.phoneNumber)} is ready`
    : state.status === "waiting" ? `Your texting number ${prettyNumber(state.phoneNumber)} is waiting for approval`
      : state.status === "needs_fix" ? "Your texting number needs a correction"
        : state.status === "starting" ? "Finish asking for your texting number"
          : "Get a texting number from us: no other account needed";
  return <div style={{ marginTop: 8 }}><Link to="/texting-number" data-testid="texting-number-link" style={{ fontWeight: 600 }}>{text} →</Link></div>;
};
