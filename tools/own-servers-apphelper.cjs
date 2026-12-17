// Flock & Fund: the shared apphelper package has its own small EnvironmentHelper for its website pieces (giving form,
// sermons, group list, forms, live stream). When one of them appears it calls that helper's init(), which writes
// ChurchApps' server addresses over the ones this app already set, so those pieces asked api.churchapps.org and hung on
// "Loading". This makes that init() leave the addresses alone when the app has set them. Run at install and before
// each build, safe to run twice. If the package changes shape it says so instead of guessing.
const fs = require("fs");
const path = require("path");
const file = path.join(__dirname, "../node_modules/@churchapps/apphelper/dist/website/helpers/EnvironmentHelper.js");
const MARK = "/* flock-and-fund: keep the app's servers */";
const ANCHOR = "_a.hasInit = true;";
let changed = 0;
if (fs.existsSync(file)) {
  const before = fs.readFileSync(file, "utf8");
  if (!before.includes(MARK)) {
    if (!before.includes(ANCHOR)) {
      console.warn("own-servers-apphelper: apphelper's website EnvironmentHelper changed shape. Its pieces may call ChurchApps' servers until tools/own-servers-apphelper.cjs is updated.");
    } else {
      const after = before.replace(ANCHOR, `${ANCHOR}\n    ${MARK}\n    if (Array.isArray(ApiHelper.apiConfigs) && ApiHelper.apiConfigs.length > 0) return;`);
      fs.writeFileSync(file, after);
      changed = 1;
      console.log("own-servers-apphelper: apphelper's website pieces now keep this app's server addresses.");
    }
  }
}
module.exports = { changed };
