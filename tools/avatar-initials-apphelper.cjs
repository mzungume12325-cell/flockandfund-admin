// Flock & Fund: apphelper's PersonAvatar takes its initials from the display name, and the server builds that with
// the title in front ("Mr. Donald Clark"), so a person with a title showed "MC" instead of "DC", and the person page
// header changed letters after any save. This makes it use the first and last name when they are there, falling back
// to the old display-name rule. Run at install (from brand-apphelper.cjs), safe to run twice; if the package changes
// shape it says so instead of guessing.
const fs = require("fs");
const path = require("path");
const file = path.join(__dirname, "../node_modules/@churchapps/apphelper/dist/components/PersonAvatar.js");
const MARK = "/* flock-and-fund: initials from first and last name */";
const ANCHOR = "const getInitials = () => {";
let changed = 0;
if (fs.existsSync(file)) {
  const before = fs.readFileSync(file, "utf8");
  if (!before.includes(MARK)) {
    if (!before.includes(ANCHOR)) {
      console.warn("avatar-initials-apphelper: apphelper's PersonAvatar changed shape. Initials may include a title (Mr., Mrs.) until tools/avatar-initials-apphelper.cjs is updated.");
    } else {
      const after = before.replace(ANCHOR, `${ANCHOR}\n        ${MARK}\n        const ffFirst = (person?.name?.first || "").trim(), ffLast = (person?.name?.last || "").trim();\n        if (ffFirst || ffLast) return ((ffFirst[0] || "") + (ffLast[0] || "")).toUpperCase();`);
      fs.writeFileSync(file, after);
      changed = 1;
      console.log("avatar-initials-apphelper: avatar initials now come from the first and last name.");
    }
  }
}
module.exports = { changed };
