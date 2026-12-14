import { UserHelper } from "@churchapps/apphelper";

// Who may see and do what in accounting. The permissions ride in the GivingApi login
// (Accounting / View, Edit, Close); church admins have all three.
const can = (action: "View" | "Edit" | "Close") => UserHelper.checkAccess({ api: "GivingApi", contentType: "Accounting", action });

export const canSeeAccounting = () => can("View") || can("Edit") || can("Close");
export const access = () => ({ edit: can("Edit") || can("Close"), close: can("Close") });
