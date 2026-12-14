import React from "react";
import { useNavigate } from "react-router-dom";
import { ApiHelper } from "@churchapps/apphelper";
import { Button, Typography } from "@mui/material";
import { Surface } from "../../components/ui";

// Flock & Fund: a short note at the top of the Sermons page so staff find the automatic YouTube import before they
// add sermons by hand. Figma: page "Sermons (staff)" 86:65, off 87:4, on 87:19. Hidden when the server has no YouTube
// key or the person may not change sermons (the server then answers available: false or 401).

interface State { available: boolean; config: { channelTitle?: string; lastRun?: string; lastError?: string } | null }

const when = (iso?: string) => {
  if (!iso) return "";
  const d = new Date(iso);
  const time = d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  return new Date().toDateString() === d.toDateString() ? `today at ${time}` : `${d.toLocaleDateString(undefined, { month: "long", day: "numeric" })} at ${time}`;
};

export const YouTubeAutoNote: React.FC = () => {
  const navigate = useNavigate();
  const [state, setState] = React.useState<State | null>(null);

  React.useEffect(() => {
    let live = true;
    ApiHelper.get("/sermons/youtubeAutoImport", "ContentApi")
      .then((d: State) => { if (live) setState(d); })
      .catch(() => { /* not staff, or the server is busy: show nothing */ });
    return () => { live = false; };
  }, []);

  if (!state?.available) return null;
  const on = !!state.config;
  const from = state.config?.channelTitle ? `From ${state.config.channelTitle} on YouTube.` : "From your YouTube channel.";
  const checked = state.config?.lastRun ? ` Last checked ${when(state.config.lastRun)}.` : "";

  return (
    <Surface data-testid="youtube-auto-note">
      <Typography variant="h3" component="h2" sx={{ mb: 1 }}>
        {on ? "New YouTube videos come in automatically" : "Add sermons from YouTube automatically"}
      </Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
        {on ? from + checked : "Paste your channel link once. New videos show up here by themselves."}
      </Typography>
      <Button variant={on ? "outlined" : "contained"} onClick={() => navigate("/sermons/youtube")} data-testid="youtube-auto-note-button">
        {on ? "Settings" : "Set it up"}
      </Button>
    </Surface>
  );
};
