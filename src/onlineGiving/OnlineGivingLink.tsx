import React from "react";
import { Link } from "react-router-dom";
import { givingCall, type GivingState } from "./OnlineGivingPage";

// The line in Settings → Giving that leads to "Online giving". It shows nothing at all while the server has
// Connect giving switched off, so the stock settings look unchanged until then.
export const OnlineGivingLink: React.FC = () => {
  const [state, setState] = React.useState<GivingState | null>(null);
  React.useEffect(() => { let live = true; givingCall<GivingState>("GET", "/connect/status").then((s) => { if (live) setState(s); }).catch(() => undefined); return () => { live = false; }; }, []);
  if (!state || !state.available) return null;
  const text = state.state === "ready" ? "Online giving is on"
    : state.state === "in_review" ? "Stripe is checking your details"
      : state.state === "needs_details" ? "Finish setting up online giving"
        : "Set up online giving: gifts go straight to your bank";
  return <div style={{ marginTop: 8 }}><Link to="/online-giving" data-testid="online-giving-link" style={{ fontWeight: 600 }}>{text} →</Link></div>;
};
