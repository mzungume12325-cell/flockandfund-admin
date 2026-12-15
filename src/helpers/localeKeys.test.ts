import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";

// Wording added in English only showed up in English for staff using another language.
// Every key in public/locales/en.json must exist in every other language file, with the same placeholders.
// Run: node --experimental-strip-types --test src/helpers/localeKeys.test.ts
const dir = join(import.meta.dirname, "..", "..", "public", "locales");
const flat = (o: any, p = "", out: Record<string, string> = {}) => {
  for (const [k, v] of Object.entries(o)) {
    const key = p ? p + "." + k : k;
    if (v && typeof v === "object") flat(v, key, out); else out[key] = String(v);
  }
  return out;
};
// Older translations whose placeholders already differed from English before this check existed.
// Left as they were; new keys must match.
const KNOWN_OLD = new Set([
  "dashboard.sunday.liveHint",
  "forms.formEdit.followUpHelper",
  "settings.givingSettingsEdit.currencyHelper",
  "site.sitesDialog.subDomainHint",
  "tasks.accountDeletion.approveConfirm",
  "tasks.accountDeletion.description",
  "tasks.groupJoinRequest.description",
  "tasks.workflowActions.textMergeHint"
]);
const holes = (s: string) => (s.match(/\{\{[^}]*\}\}|\{[a-zA-Z0-9_]*\}/g) || []).sort().join(" ");

describe("locale files", () => {
  it("every language file has every en.json key, with the same placeholders", () => {
    const en = flat(JSON.parse(readFileSync(join(dir, "en.json"), "utf8")));
    const problems: string[] = [];
    for (const file of readdirSync(dir).filter((f) => f.endsWith(".json") && f !== "en.json")) {
      const other = flat(JSON.parse(readFileSync(join(dir, file), "utf8")));
      for (const [key, text] of Object.entries(en)) {
        if (!(key in other)) problems.push(`${file}: missing ${key}`);
        else if (!KNOWN_OLD.has(key) && holes(other[key]) !== holes(text)) problems.push(`${file}: placeholders differ in ${key}`);
      }
    }
    assert.deepEqual(problems.slice(0, 50), []);
  });
});
