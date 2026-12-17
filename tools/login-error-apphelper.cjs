// Flock & Fund: apphelper's sign-in page shows a failed sign-in ("Invalid login...") only as a small toast at the
// bottom of the screen that fades after six seconds or at the next click, so people thought a wrong password just
// sent them back to the form. This shows the message as a lasting box right above the form instead (read out by
// screen readers too); it goes away when the next attempt starts. Run at install, safe to run twice. If the package
// changes shape it says so instead of guessing.
const fs = require("fs");
const path = require("path");
const file = path.join(__dirname, "../node_modules/@churchapps/apphelper/dist/login/LoginPage.js");
const MARK = "/* flock-and-fund: sign-in errors above the form */";
const ANCHOR = "_jsx(ErrorMessages, { errors: errors }), getWelcomeBack()";
const REPLACEMENT = `${MARK} errors.length > 0 && _jsx(Alert, { id: "login-error", role: "alert", severity: errors.length === 1 && /logged out/i.test(errors[0]) ? "info" : "error", sx: { width: "100%", maxWidth: { xs: "400px", sm: "500px" }, mb: 2, boxSizing: "border-box" }, children: errors.map((e, i) => _jsx("div", { children: e }, i)) }), getWelcomeBack()`;
let changed = 0;
if (fs.existsSync(file)) {
  const before = fs.readFileSync(file, "utf8");
  if (!before.includes(MARK)) {
    if (!before.includes(ANCHOR)) {
      console.warn("login-error-apphelper: apphelper's LoginPage changed shape. A failed sign-in may only show as a short toast until tools/login-error-apphelper.cjs is updated.");
    } else {
      fs.writeFileSync(file, before.replace(ANCHOR, REPLACEMENT));
      changed = 1;
      console.log("login-error-apphelper: a failed sign-in now shows its message above the form.");
    }
  }
}
module.exports = { changed };
