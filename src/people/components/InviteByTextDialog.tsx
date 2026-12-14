import React, { useState } from "react";
import { Alert, Box, Button, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle, Typography } from "@mui/material";
import { ApiHelper, Locale, UserHelper } from "@churchapps/apphelper";
import { formattedPhoneNumber } from "./PersonEdit";

// Flock & Fund: text a person a link to the church's app; they sign in with their phone number (Figma 88:330).
// The server writes the text itself and sends it to the number on the person's record.
interface Props {
  personId: string;
  firstName: string;
  phoneNumber: string;
  onClose: () => void;
}

const subDomain = () => UserHelper.currentUserChurch?.church?.subDomain || "";
const churchName = () => UserHelper.currentUserChurch?.church?.name || Locale.label("people.inviteByText.yourChurch", "your church");

/** What the person will receive. Kept the same as the server's ChurchTextSender.inviteText so staff see the real text. */
export const inviteTextPreview = (firstName: string, church: string, sub: string) => {
  const hi = firstName ? `Hi ${firstName}, ` : "";
  return `${hi}${church} added you to its app. Open https://${sub || "your-church"}.flockandfund.com/mobile/login?by=phone and sign in with this phone number, no password needed. Reply STOP to opt out.`;
};

export const InviteByTextDialog: React.FC<Props> = ({ personId, firstName, phoneNumber, onClose }) => {
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");
  const shownName = firstName || Locale.label("people.inviteByText.them", "them");

  const send = async () => {
    setSending(true);
    setError("");
    try {
      const resp: { successCount?: number; error?: string } = await ApiHelper.post("/texting/invite", { personId }, "MessagingApi");
      if (resp?.successCount) setSent(true);
      else setError(resp?.error || Locale.label("people.inviteByText.failed", "The text didn't go through. Try again in a minute."));
    } catch (e) {
      setError((e as Error | undefined)?.message || Locale.label("people.inviteByText.failed", "The text didn't go through. Try again in a minute."));
    } finally {
      setSending(false);
    }
  };

  return (
    <Dialog open onClose={() => !sending && onClose()} maxWidth="xs" fullWidth data-testid="invite-by-text-dialog">
      <DialogTitle>{Locale.label("people.inviteByText.title", "Invite {} to the app").replace("{}", shownName)}</DialogTitle>
      <DialogContent>
        {sent ? (
          <Alert severity="success" data-testid="invite-by-text-sent">
            {Locale.label("people.inviteByText.sent", "Invite sent to {}. They can sign in with that number now.").replace("{}", formattedPhoneNumber(phoneNumber))}
          </Alert>
        ) : (
          <>
            {error && <Alert severity="error" sx={{ mb: 2 }} data-testid="invite-by-text-error">{error}</Alert>}
            <Typography sx={{ color: "text.secondary", mb: 2 }}>
              {Locale.label("people.inviteByText.lede", "We'll text {phone} a link to {church}'s app. {name} signs in with this phone number, no password or email needed.")
                .replace("{phone}", formattedPhoneNumber(phoneNumber))
                .replace("{church}", churchName())
                .replace("{name}", shownName)}
            </Typography>
            <Box sx={{ bgcolor: "action.hover", borderRadius: "14px", px: 1.75, py: 1.5, mb: 1.5 }} data-testid="invite-by-text-preview">
              <Typography variant="body2">{inviteTextPreview(firstName, churchName(), subDomain())}</Typography>
            </Box>
            <Typography variant="caption" sx={{ color: "text.secondary" }}>{Locale.label("people.inviteByText.cost", "Uses one text from your church's texting.")}</Typography>
          </>
        )}
      </DialogContent>
      <DialogActions>
        {sent ? (
          <Button variant="contained" onClick={onClose}>{Locale.label("common.close", "Close")}</Button>
        ) : (
          <>
            <Button variant="outlined" onClick={onClose} disabled={sending}>{Locale.label("people.inviteByText.notNow", "Not now")}</Button>
            <Button variant="contained" onClick={send} disabled={sending} startIcon={sending ? <CircularProgress size={16} color="inherit" /> : null} data-testid="invite-by-text-send">
              {Locale.label("people.inviteByText.send", "Send invite")}
            </Button>
          </>
        )}
      </DialogActions>
    </Dialog>
  );
};
