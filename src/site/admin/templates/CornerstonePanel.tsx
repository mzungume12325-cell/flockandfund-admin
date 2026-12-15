import React from "react";
import { Alert, Box, Button, Chip, CircularProgress, Stack, TextField, Typography } from "@mui/material";
import { Locale, UserHelper } from "@churchapps/apphelper";
import { cleanFacebookUrl, cleanYoutubeUrl, cornerstonePages } from "./cornerstone";
import { churchSiteOrigin, cornerstoneFacts, cornerstonePagesKept, cornerstonePagesToMake, cornerstonePreviewLink, createCornerstoneSite, type CornerstoneExisting, type CornerstoneResult } from "./cornerstoneSite";

// Flock & Fund: the Cornerstone template in the "Start from a template" dialog (Figma 171:790 picker, 172:1528 done).

const label = (key: string) => Locale.label("site.cornerstone." + key);
const church = () => UserHelper.currentUserChurch?.church as { id?: string; name?: string; address1?: string; city?: string; state?: string; zip?: string; subDomain?: string } | undefined;

export const CornerstoneFeatured: React.FC<{ onUse: () => void }> = (props) => {
  const previewHref = cornerstonePreviewLink(church()?.subDomain, cornerstoneFacts(church(), {}));
  return (
    <Box data-testid="site-template-cornerstone" sx={{ border: "2px solid", borderColor: "primary.main", borderRadius: "16px", padding: { xs: 2, md: 2.5 }, display: "grid", gridTemplateColumns: { xs: "1fr", md: "1.15fr 1fr" }, gap: { xs: 2, md: 3 }, alignItems: "center", marginBottom: 3 }}>
      <Box component="img" src="/images/templates/cornerstone.jpg" alt={label("imageAlt")} sx={{ width: "100%", borderRadius: "10px", border: "1px solid", borderColor: "divider", display: "block" }} />
      <Box>
        <Chip label={label("recommended")} size="small" color="warning" variant="outlined" sx={{ fontWeight: 600, marginBottom: 1.5 }} />
        <Typography component="h3" sx={{ fontFamily: "var(--fhg-font-serif, Georgia, serif)", fontSize: 30, fontWeight: 600, lineHeight: 1.1, marginBottom: 1 }}>{label("name")}</Typography>
        <Typography sx={{ color: "text.secondary", fontSize: 15, marginBottom: 1.5 }}>{label("description")}</Typography>
        <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.75, marginBottom: 1.5 }}>
          {cornerstonePages.map((p) => <Chip key={p.key} label={p.title} size="small" variant="outlined" />)}
        </Box>
        <Typography sx={{ color: "text.secondary", fontSize: 13, marginBottom: 2 }}>{label("included")}</Typography>
        <Stack direction="row" spacing={1.5} flexWrap="wrap" useFlexGap>
          {previewHref && <Button variant="outlined" href={previewHref} target="_blank" rel="noopener" data-testid="cornerstone-see-live">{label("seeLive")}</Button>}
          <Button variant="contained" onClick={props.onUse} data-testid="cornerstone-use">{label("use")}</Button>
        </Stack>
      </Box>
    </Box>
  );
};

interface SetupProps { siteId: string; existing: CornerstoneExisting; onBack: () => void; onFinished: (firstPageId: string | null) => void; onBusy: (busy: boolean) => void }

export const CornerstoneSetup: React.FC<SetupProps> = (props) => {
  const [facebook, setFacebook] = React.useState("");
  const [youtube, setYoutube] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [status, setStatus] = React.useState("");
  const [error, setError] = React.useState("");
  const [result, setResult] = React.useState<CornerstoneResult | null>(null);

  const fbBad = facebook.trim() !== "" && !cleanFacebookUrl(facebook);
  const ytBad = youtube.trim() !== "" && !cleanYoutubeUrl(youtube);
  const facts = cornerstoneFacts(church(), { facebook, youtube });
  const toMake = cornerstonePagesToMake(props.existing);
  const kept = cornerstonePagesKept(props.existing);
  const previewHref = cornerstonePreviewLink(church()?.subDomain, facts);

  const make = async () => {
    setBusy(true); props.onBusy(true); setError("");
    try {
      const done = await createCornerstoneSite({ siteId: props.siteId, churchId: church()?.id || "", facts, existing: props.existing, onStatus: (t) => setStatus(label("creating").replace("{title}", t)) });
      setResult(done);
    } catch (e) {
      setError((e instanceof Error && e.message) || label("failed"));
    } finally {
      setBusy(false); props.onBusy(false); setStatus("");
    }
  };

  if (result) {
    const site = churchSiteOrigin(church()?.subDomain);
    return (
      <Box data-testid="cornerstone-done" sx={{ textAlign: "center", padding: { xs: 1, md: 3 } }}>
        <Box sx={{ width: 56, height: 56, borderRadius: "50%", backgroundColor: "success.main", color: "success.contrastText", display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 16px", fontSize: 30 }} aria-hidden>✓</Box>
        <Typography component="h3" sx={{ fontFamily: "var(--fhg-font-serif, Georgia, serif)", fontSize: 30, fontWeight: 600, marginBottom: 1 }}>{label("doneTitle")}</Typography>
        <Typography sx={{ color: "text.secondary", marginBottom: 2 }}>{label("doneIntro").replace("{count}", String(result.created.length))}</Typography>
        {result.skipped.length > 0 && <Typography sx={{ color: "text.secondary", fontSize: 14, marginBottom: 1 }}>{label("skippedNote").replace("{pages}", result.skipped.join(", "))}</Typography>}
        {result.youtube === "on" && <Alert severity="success" sx={{ textAlign: "left", maxWidth: 520, margin: "8px auto" }}>{label("youtubeOn")}</Alert>}
        {result.youtube === "failed" && <Alert severity="warning" sx={{ textAlign: "left", maxWidth: 520, margin: "8px auto" }}>{label("youtubeFailed").replace("{error}", result.youtubeError || "")}</Alert>}
        <Box sx={{ textAlign: "left", maxWidth: 520, margin: "16px auto", border: "1px solid", borderColor: "divider", borderRadius: "12px", padding: 2 }}>
          <Typography sx={{ fontWeight: 600, marginBottom: 1 }}>{label("nextSteps")}</Typography>
          <Box component="ol" sx={{ margin: 0, paddingLeft: 2.5, color: "text.secondary", "& li": { marginBottom: 0.5 } }}>
            <li>{label("step1")}</li>
            <li>{label("step2")}</li>
            <li>{label("step3")}</li>
          </Box>
        </Box>
        <Stack direction="row" spacing={1.5} justifyContent="center" flexWrap="wrap" useFlexGap>
          {site && <Button variant="outlined" href={site} target="_blank" rel="noopener" data-testid="cornerstone-view-site">{label("viewSite")}</Button>}
          <Button variant="contained" onClick={() => props.onFinished(result.firstPageId)} data-testid="cornerstone-edit-pages">{label("editPages")}</Button>
        </Stack>
      </Box>
    );
  }

  return (
    <Box data-testid="cornerstone-setup">
      {error && <Alert severity="error" sx={{ marginBottom: 2 }}>{error}</Alert>}
      {busy && status && (
        <Box role="status" sx={{ display: "flex", alignItems: "center", gap: 2, padding: 2, marginBottom: 2, backgroundColor: "var(--b1-selected)", color: "var(--b1-on-selected)", borderRadius: "var(--b1-radius-control)" }}>
          <CircularProgress size={22} /><Typography>{status}</Typography>
        </Box>
      )}
      <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", md: "1fr 1fr" }, gap: 3 }}>
        <Box>
          <Box component="img" src="/images/templates/cornerstone.jpg" alt={label("imageAlt")} sx={{ width: "100%", borderRadius: "10px", border: "1px solid", borderColor: "divider", display: "block", marginBottom: 2 }} />
          <Typography sx={{ color: "text.secondary", fontSize: 15 }}>{label("setupIntro")}</Typography>
        </Box>
        <Box>
          <Typography sx={{ fontWeight: 600, marginBottom: 0.5 }}>{label("socialTitle")}</Typography>
          <Typography sx={{ color: "text.secondary", fontSize: 14, marginBottom: 2 }}>{label("socialIntro")}</Typography>
          <TextField fullWidth size="small" label={label("facebookLabel")} placeholder="facebook.com/yourchurch" value={facebook} onChange={(e) => setFacebook(e.target.value)} disabled={busy}
            error={fbBad} helperText={fbBad ? label("facebookInvalid") : label("facebookHelp")} sx={{ marginBottom: 2 }} inputProps={{ "data-testid": "cornerstone-facebook" }} />
          <TextField fullWidth size="small" label={label("youtubeLabel")} placeholder="youtube.com/@yourchurch" value={youtube} onChange={(e) => setYoutube(e.target.value)} disabled={busy}
            error={ytBad} helperText={ytBad ? label("youtubeInvalid") : label("youtubeHelp")} sx={{ marginBottom: 2 }} inputProps={{ "data-testid": "cornerstone-youtube" }} />
          <Typography sx={{ fontWeight: 600, marginBottom: 1 }}>{label("pagesTitle")}</Typography>
          <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.75, marginBottom: 1 }}>
            {toMake.map((p) => <Chip key={p.key} label={p.title} size="small" color="primary" variant="outlined" />)}
          </Box>
          {kept.length > 0 && <Typography sx={{ color: "text.secondary", fontSize: 13, marginBottom: 1 }} data-testid="cornerstone-kept">{label("keptNote").replace("{pages}", kept.map((p) => p.title).join(", "))}</Typography>}
          <Typography sx={{ color: "text.secondary", fontSize: 13 }}>{label("sermonsNote")}</Typography>
        </Box>
      </Box>
      <Stack direction="row" spacing={1.5} justifyContent="flex-end" flexWrap="wrap" useFlexGap sx={{ marginTop: 3 }}>
        <Button onClick={props.onBack} disabled={busy} data-testid="cornerstone-back">{label("back")}</Button>
        {previewHref && <Button variant="outlined" href={previewHref} target="_blank" rel="noopener" disabled={busy || fbBad || ytBad} data-testid="cornerstone-preview-links">{label("seeLive")}</Button>}
        <Button variant="contained" onClick={make} disabled={busy || fbBad || ytBad} data-testid="cornerstone-create">{label("create")}</Button>
      </Stack>
    </Box>
  );
};
