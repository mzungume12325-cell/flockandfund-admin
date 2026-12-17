// Flock & Fund: two fixes inside the shared apphelper package (run by brand-apphelper.cjs at install, safe to run twice).
// 1. SmallButton reads its label from `ariaLabel` only, but most callers (HelpIcon among them) pass `aria-label`, so
//    screen readers and testers heard the raw fallback "editButton". It now takes either, and with neither the
//    button is named by its icon.
// 2. HelpIcon opens B1's help articles on ChurchApps' support site, like the help drawer we already hide. It now
//    shows nothing; the article name it is given is simply ignored.
// If apphelper changes shape the script says so instead of guessing.
const fs = require("fs");
const path = require("path");
const dist = path.join(__dirname, "../node_modules/@churchapps/apphelper/dist");
const MARK = "/* flock-and-fund: button labels */";

const patches = [
  ...["components/SmallButton.js", "forms/components/SmallButton.js"].map((rel) => ({
    rel,
    anchor: '"aria-label": props.ariaLabel || "editButton"',
    replacement: `"aria-label": ${MARK} props.ariaLabel || props["aria-label"] || props.toolTip || undefined`
  })),
  {
    rel: "components/DisplayBox.js",
    anchor: '"aria-label": props.ariaLabel || "editButton"',
    replacement: `"aria-label": ${MARK} props.ariaLabel`
  },
  ...["components/HelpIcon.js", "forms/components/HelpIcon.js"].map((rel) => ({
    rel,
    anchor: "export const HelpIcon = (props) => (",
    replacement: `export const HelpIcon = (props) => ${MARK} null && (`
  }))
];

let changed = 0;
for (const p of patches) {
  const file = path.join(dist, p.rel);
  if (!fs.existsSync(file)) { console.warn(`apphelper-buttons: ${p.rel} is missing; apphelper changed shape, update tools/apphelper-buttons.cjs.`); continue; }
  const before = fs.readFileSync(file, "utf8");
  if (before.includes(MARK)) continue;
  if (!before.includes(p.anchor)) { console.warn(`apphelper-buttons: ${p.rel} changed shape; its fix was not applied. Update tools/apphelper-buttons.cjs.`); continue; }
  fs.writeFileSync(file, before.replace(p.anchor, p.replacement));
  changed++;
}
if (changed) console.log(`apphelper-buttons: fixed ${changed} apphelper file(s) (button labels, no ChurchApps help links).`);
module.exports = { changed };
