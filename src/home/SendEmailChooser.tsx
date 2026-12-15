import React from "react";
import { Autocomplete, Button, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, MenuItem, Radio, RadioGroup, TextField } from "@mui/material";
import { useQuery } from "@tanstack/react-query";
import { ApiHelper, Permissions, UserHelper } from "@churchapps/apphelper";
import type { GroupInterface, PersonInterface } from "@churchapps/helpers";
import { SendEmailDialog } from "../groups/components/SendEmailDialog";
import { L } from "../components/shell/navAreas";

// Home's "Send an email": a small "who is it for?" step, then the same email window groups and people use today
// (groups/components/SendEmailDialog: templates, merge fields, preview of who has an address).

type Who = { groupId: string; groupName: string } | { personIds: string[] };

export const SendEmailChooser: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const [kind, setKind] = React.useState<"group" | "people">("group");
  const [groupId, setGroupId] = React.useState("");
  const [people, setPeople] = React.useState<PersonInterface[]>([]);
  const [term, setTerm] = React.useState("");
  const [who, setWho] = React.useState<Who | null>(null);
  const canSearch = UserHelper.checkAccess(Permissions.membershipApi.people.view);
  const groups = useQuery<GroupInterface[]>({ queryKey: ["/groups", "MembershipApi"], placeholderData: [] });
  const found = useQuery<PersonInterface[]>({
    queryKey: ["home-email-search", term],
    queryFn: () => ApiHelper.get("/people/search?term=" + encodeURIComponent(term), "MembershipApi"),
    enabled: canSearch && term.trim().length >= 2,
    placeholderData: (prev) => prev
  });
  const sorted = React.useMemo(() => [...(groups.data || [])].sort((a, b) => (a.name || "").localeCompare(b.name || "")), [groups.data]);

  if (who) return "groupId" in who ? <SendEmailDialog groupId={who.groupId} groupName={who.groupName} onClose={onClose} /> : <SendEmailDialog personIds={who.personIds} onClose={onClose} />;

  const ready = kind === "group" ? !!groupId : people.length > 0;
  const next = () => {
    if (kind === "group") setWho({ groupId, groupName: sorted.find((g) => g.id === groupId)?.name || "" });
    else setWho({ personIds: people.map((p) => p.id!).filter(Boolean) });
  };

  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="sm" aria-labelledby="ffh-email-title">
      <DialogTitle id="ffh-email-title">{L("email.title", "Send an email")}</DialogTitle>
      <DialogContent>
        <RadioGroup row value={kind} onChange={(e) => setKind(e.target.value as "group" | "people")} aria-label={L("email.whoFor", "Who is it for?")}>
          <FormControlLabel value="group" control={<Radio />} label={L("email.aGroup", "A group")} />
          {canSearch && <FormControlLabel value="people" control={<Radio />} label={L("email.people", "One or more people")} />}
        </RadioGroup>
        {kind === "group" && (
          <TextField select fullWidth label={L("email.group", "Group")} value={groupId} onChange={(e) => setGroupId(e.target.value)} data-testid="email-group">
            {sorted.map((g) => <MenuItem key={g.id} value={g.id}>{g.name}</MenuItem>)}
          </TextField>
        )}
        {kind === "people" && (
          <Autocomplete
            multiple
            options={found.data || []}
            value={people}
            onChange={(_e, v) => setPeople(v)}
            onInputChange={(_e, v) => setTerm(v)}
            filterOptions={(o) => o}
            getOptionLabel={(p) => p.name?.display || ""}
            isOptionEqualToValue={(a, b) => a.id === b.id}
            noOptionsText={term.trim().length < 2 ? L("email.typeName", "Type at least two letters of a name") : L("email.noOne", "No one by that name")}
            renderInput={(params) => <TextField {...params} label={L("email.findPeople", "Find people")} data-testid="email-people" />}
          />
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>{L("email.cancel", "Cancel")}</Button>
        <Button variant="contained" disabled={!ready} onClick={next} data-testid="email-next">{L("email.next", "Write the email")}</Button>
      </DialogActions>
    </Dialog>
  );
};
