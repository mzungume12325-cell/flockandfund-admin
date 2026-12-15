// Flock & Fund: the "Texts" card on a person's page (Figma "Texting consent": agreed 159:349, not asked 159:361,
// replied STOP 159:373, record dialog 159:380). Group texts and text reminders only reach people who agreed,
// so staff can see where someone stands and record a yes they gave in person or on paper.
// Staff can never undo a STOP: only the person can, by texting START.
import React, { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiHelper, DateHelper, Locale } from "@churchapps/apphelper";
import { Alert, Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, Typography } from "@mui/material";
import { Pill, TextAction } from "../../components/ui";

export interface PersonTextsConsentView {
  mobilePhone?: string;
  agreed?: boolean;
  agreedDate?: string | null;
  source?: string | null;
  optedOut?: boolean;
  churchCanText?: boolean;
  churchNumber?: string | null;
}

const L = (key: string, fallback: string, value?: string) => {
  const words = Locale.label("people.textsConsent." + key, fallback);
  return value === undefined ? words : words.split("{}").join(value);
};

export const phoneWords = (raw?: string | null) => {
  const digits = (raw || "").replace(/\D/g, "");
  const ten = digits.length === 11 && digits.startsWith("1") ? digits.slice(1) : digits;
  return ten.length === 10 ? `(${ten.slice(0, 3)}) ${ten.slice(3, 6)}-${ten.slice(6)}` : (raw || "").trim();
};

const sourceWords = (source?: string | null) => source === "staff"
  ? L("viaStaff", "recorded by church staff")
  : source === "text" ? L("viaText", "by texting START") : L("viaApp", "in the church app");

export const PersonTextsConsent = ({ personId, firstName, fullName, canEdit }: { personId: string; firstName: string; fullName: string; canEdit: boolean }) => {
  const queryClient = useQueryClient();
  const key = ["/texting/consent/" + personId, "MessagingApi"];
  const { data } = useQuery<PersonTextsConsentView>({ queryKey: key, queryFn: () => ApiHelper.get("/texting/consent/" + personId, "MessagingApi") });
  const [confirm, setConfirm] = useState<"record" | "remove" | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  if (!data || !data.churchCanText || !data.mobilePhone) return null;

  const stopped = !!data.optedOut;
  const agreed = !!data.agreed && !stopped;
  const churchNumber = data.churchNumber ? phoneWords(data.churchNumber) : "";
  const day = data.agreedDate ? DateHelper.prettyDate(new Date(data.agreedDate)) : "";

  const save = async (agree: boolean) => {
    setSaving(true);
    setError("");
    try {
      const result = await ApiHelper.post("/texting/consent/" + personId, { agree }, "MessagingApi");
      if (result?.error) throw new Error(result.error);
      queryClient.setQueryData(key, result);
      setConfirm(null);
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : L("saveError", "Couldn't save that. Try again."));
    } finally {
      setSaving(false);
    }
  };

  const status = stopped
    ? <Pill tone="warning" data-testid="texts-consent-status">{L("statusStopped", "Replied STOP")}</Pill>
    : agreed ? <Pill tone="primary" data-testid="texts-consent-status">{L("statusAgreed", "Agreed")}</Pill>
      : <Pill data-testid="texts-consent-status">{L("statusNotAsked", "Not asked yet")}</Pill>;

  return (
    <Box data-testid="person-texts-consent" component="section" aria-labelledby="texts-consent-title" sx={{ mt: 3, p: 2, border: "1px solid", borderColor: "divider", borderRadius: "var(--b1-radius-panel, 12px)", bgcolor: "background.paper" }}>
      <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 1, mb: 1 }}>
        <Typography id="texts-consent-title" variant="h3" component="h2" sx={{ fontWeight: 700 }}>{L("title", "Texts")}</Typography>
        {status}
      </Box>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>{L("mobile", "Mobile {}", phoneWords(data.mobilePhone))}</Typography>

      {agreed && (
        <Typography variant="body2" data-testid="texts-consent-line">
          {day ? L("agreedLine", "Agreed to texts on {date} {how}.").replace("{date}", day).replace("{how}", sourceWords(data.source)) : L("agreedNoDate", "Agreed to texts.")}
        </Typography>
      )}
      {stopped && (
        <Typography variant="body2" data-testid="texts-consent-line">
          {churchNumber
            ? L("stoppedLine", "{name} replied STOP, so the church can't text them. Only they can turn texts back on, by texting START to {number}.").replace("{name}", firstName).replace("{number}", churchNumber)
            : L("stoppedLineNoNumber", "{name} replied STOP, so the church can't text them. Only they can turn texts back on, by texting START.").replace("{name}", firstName)}
        </Typography>
      )}
      {!agreed && !stopped && (
        <Typography variant="body2" data-testid="texts-consent-line">
          {churchNumber
            ? L("notAskedLine", "{name} hasn't agreed to texts yet, so group texts skip them. They can tick the box in the church app or text START to {number}.").replace("{name}", firstName).replace("{number}", churchNumber)
            : L("notAskedLineNoNumber", "{name} hasn't agreed to texts yet, so group texts skip them. They can tick the box in the church app.").replace("{name}", firstName)}
        </Typography>
      )}

      {error && !confirm && <Alert severity="error" sx={{ mt: 1 }}>{error}</Alert>}

      {canEdit && !stopped && (
        <Box sx={{ mt: 1.5 }}>
          {agreed
            ? <TextAction small onClick={() => setConfirm("remove")} data-testid="texts-consent-remove">{L("remove", "Remove agreement")}</TextAction>
            : <Button variant="outlined" onClick={() => setConfirm("record")} data-testid="texts-consent-record">{L("record", "They agreed in person or on paper")}</Button>}
        </Box>
      )}

      <Dialog open={!!confirm} onClose={() => !saving && setConfirm(null)} maxWidth="xs" fullWidth aria-labelledby="texts-consent-dialog-title">
        <DialogTitle id="texts-consent-dialog-title">
          {confirm === "remove" ? L("removeTitle", "Remove {name}'s agreement to texts?", ).replace("{name}", fullName) : L("recordTitle", "Record that {name} agreed to get texts?").replace("{name}", fullName)}
        </DialogTitle>
        <DialogContent>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
            {confirm === "remove"
              ? L("removeHelp", "Group texts and text reminders will skip them until they agree again.")
              : L("recordHelp", "Only do this if they told you yes, in person or on a signed card. They can reply STOP at any time.")}
          </Typography>
          {confirm === "record" && <Typography variant="caption" color="text.secondary">{L("recordNote", "We'll note today's date and that church staff recorded it.")}</Typography>}
          {error && <Alert severity="error" sx={{ mt: 1 }}>{error}</Alert>}
        </DialogContent>
        <DialogActions>
          <Button variant="outlined" onClick={() => setConfirm(null)} disabled={saving}>{Locale.label("common.cancel")}</Button>
          <Button variant="contained" color={confirm === "remove" ? "error" : "primary"} onClick={() => save(confirm === "record")} disabled={saving} data-testid="texts-consent-confirm">
            {confirm === "remove" ? L("removeConfirm", "Remove agreement") : L("recordConfirm", "Record agreement")}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
};
