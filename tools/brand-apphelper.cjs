// Flock & Fund: the shared login and group wording comes from B1's apphelper package and is copied into
// public/apphelper at install time. This puts our name in those copies (run by postinstall, after the copy).
const fs = require("fs");
const path = require("path");
const dir = path.join(__dirname, "../public/apphelper/locales");
if (fs.existsSync(dir)) {
  for (const f of fs.readdirSync(dir).filter((n) => n.endsWith(".json"))) {
    const file = path.join(dir, f);
    const before = fs.readFileSync(file, "utf8");
    const after = before.split("\n").map((line) => {
      const i = line.indexOf('": "');
      if (i < 0) return line;
      return line.slice(0, i + 3) + line.slice(i + 3).replace(/B1\.?church/gi, "Flock & Fund").replace(/\bB1\b/g, "Flock & Fund").replace(/ChurchApps/g, "Flock & Fund");
    }).join("\n");
    if (after !== before) { JSON.parse(after); fs.writeFileSync(file, after); }
  }
}

// Flock & Fund: Connect giving needs the form to name the church's Stripe account.
require("./connect-giving-form.cjs");

// Flock & Fund: apphelper's website pieces must keep our own server addresses.
require("./own-servers-apphelper.cjs");

// Flock & Fund: a failed sign-in shows its message above the form, not only as a short toast.
require("./login-error-apphelper.cjs");

// Flock & Fund: apphelper buttons get real labels, and its help buttons (ChurchApps articles) are hidden.
require("./apphelper-buttons.cjs");

// Flock & Fund: avatar initials come from the first and last name, not a display name starting with "Mr." or "Mrs.".
require("./avatar-initials-apphelper.cjs");
