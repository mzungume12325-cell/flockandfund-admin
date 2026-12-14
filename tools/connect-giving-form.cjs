// Flock & Fund: churches on Connect giving take gifts on their own Stripe account, under our platform key. The giving
// form lives in the shared apphelper package and loads Stripe with the key alone, so cards would be created on the
// platform account and every charge would fail. This adds the church's account (the server sends it as
// gateway.settings.stripeAccount) to each loadStripe call. Churches with their own key are untouched: no stripeAccount,
// no change. Run by postinstall, safe to run twice. If the package changes shape it says so instead of guessing.
const fs = require("fs");
const path = require("path");
const dir = path.join(__dirname, "../node_modules/@churchapps/apphelper/dist/donations/providers/stripe");
const MARK = "settings?.stripeAccount";
let changed = 0;
if (fs.existsSync(dir)) {
  for (const name of fs.readdirSync(dir).filter((n) => n.endsWith(".js"))) {
    const file = path.join(dir, name);
    const before = fs.readFileSync(file, "utf8");
    const after = before
      .replace(/loadStripe\(((?:props\.)?gateway)\.publicKey\)/g, (_m, g) => { changed++; return `loadStripe(${g}.publicKey, ${g}.${MARK} ? { stripeAccount: ${g}.settings.stripeAccount } : undefined)`; })
      .replace(/\[((?:props\.)?gateway)\?\.publicKey\]/g, (_m, g) => `[${g}?.publicKey, ${g}?.${MARK}]`);
    if (after !== before) fs.writeFileSync(file, after);
  }
  const left = fs.readdirSync(dir).filter((n) => n.endsWith(".js")).reduce((n, f) => {
    const t = fs.readFileSync(path.join(dir, f), "utf8");
    return n + (t.match(/loadStripe\([^)]*\)/g) || []).filter((c) => !c.includes(MARK)).length;
  }, 0);
  if (left) console.warn(`connect-giving-form: ${left} loadStripe call(s) in apphelper were not recognised. Connect giving will not work in the form until tools/connect-giving-form.cjs is updated.`);
  else if (changed) console.log(`connect-giving-form: ${changed} loadStripe call(s) now carry the church's Stripe account.`);
}
module.exports = { changed };
