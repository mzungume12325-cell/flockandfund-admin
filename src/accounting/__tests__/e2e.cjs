// End-to-end check of the treasurer screens, in real Chrome, against the LOCAL demo stack.
//
//   node src/accounting/__tests__/e2e.cjs
//
// Needs: the Api on :8084 (with ACCOUNTING_CONNECTION_STRING set to a local database), B1Admin on
// :3101 and B1's demo data. It EMPTIES the local accounting database first and adds a few test gifts
// to the demo church, so it refuses to run unless every address is localhost.
//
// What it walks through, as a treasurer would: switch accounting on, choose the start day with
// opening balances, record a deposit, import a bank file, match and add lines, close the month,
// and then see that a closed month refuses changes.

const path = require("path");
const fs = require("fs");
const { execSync } = require("child_process");
const assert = require("assert/strict");

const ADMIN = process.env.BASE_URL || "http://localhost:3101";
const API = process.env.API_BASE || "http://localhost:8084";
const API_DIR = process.env.API_DIR || path.resolve(__dirname, "../../../../Api");
const SHOTS = process.env.SHOTS_DIR || path.resolve(__dirname, "../../../test-results/accounting");
const DB = { host: "127.0.0.1", user: "root", password: process.env.LOCAL_DB_PASSWORD || "password", database: "accounting" };
const LOGIN = { email: "demo@b1.church", password: process.env.DEMO_PASSWORD || "password" }; // B1's public demo seed account
const CHURCH = "Grace Community Church";
const MARK = "Offering (accounting e2e)";

for (const url of [ADMIN, API]) assert.match(url, /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/, `refusing to run against ${url}: local only`);

const { chromium } = require(require.resolve("@playwright/test", { paths: [path.resolve(__dirname, "../../..")] }));
const mysql = require(require.resolve("mysql2/promise", { paths: [API_DIR] }));

const steps = [];
const step = async (name, fn) => {
  const t = Date.now();
  try { await fn(); steps.push(`ok   ${name} (${Date.now() - t} ms)`); console.log(`ok   ${name}`); } catch (e) { console.log(`FAIL ${name}\n     ${String(e.message).split("\n").slice(0, 6).join("\n     ")}`); throw e; }
};

async function resetLocalData() {
  const c = await mysql.createConnection({ ...DB, multipleStatements: true });
  // Empty the accounting database (tables only, so the running Api's connections stay valid).
  const [tables] = await c.query("select table_name as t from information_schema.tables where table_schema = ?", [DB.database]);
  await c.query("set foreign_key_checks = 0");
  for (const r of tables) await c.query(`drop table if exists \`${r.t}\``);
  await c.query("set foreign_key_checks = 1");
  // Remove gifts left by an earlier run of this script (and only those).
  const [old] = await c.query("select id from giving.donationBatches where name = ?", [MARK]);
  for (const b of old) {
    await c.query("delete fd from giving.fundDonations fd join giving.donations d on d.id = fd.donationId where d.batchId = ?", [b.id]);
    await c.query("delete from giving.donations where batchId = ?", [b.id]);
    await c.query("delete from giving.donationBatches where id = ?", [b.id]);
  }
  await c.end();
  execSync("corepack yarn migrate --action=up --module=accounting", { cwd: API_DIR, stdio: "pipe" });
}

async function api(jwt, method, url, body) {
  const res = await fetch(API + url, { method, headers: { Authorization: `Bearer ${jwt}`, "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(`${method} ${url} → ${res.status} ${JSON.stringify(data)}`);
  return data;
}

async function seedGifts() {
  const login = await fetch(`${API}/membership/users/login`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(LOGIN) }).then((r) => r.json());
  const church = login.userChurches.find((u) => u.church.name === CHURCH);
  const jwt = church.apis.find((a) => a.keyName === "GivingApi").jwt;
  const funds = await api(jwt, "GET", "/giving/funds");
  const fund = (name) => funds.find((f) => f.name === name).id;
  const [batch] = await api(jwt, "POST", "/giving/donationbatches", [{ name: MARK, batchDate: "2026-11-08T12:00:00.000Z" }]);
  const gift = (amount, method, methodDetails, personId, split) => ({
    batchId: batch.id, donationDate: "2026-11-08T12:00:00.000Z", amount, method, methodDetails, personId, fundDonations: split.map(([name, a]) => ({ fundId: fund(name), amount: a }))
  });
  await api(jwt, "POST", "/giving/donations", [
    gift(412, "Cash", "", null, [["General Fund", 412]]),
    gift(500, "Check", "2281", "PER00000001", [["Building Fund", 500]]),
    gift(250, "Check", "1907", "PER00000002", [["General Fund", 200], ["Missions Fund", 50]]),
    gift(100, "Check", "3310", "PER00000003", [["Missions Fund", 100]])
  ]);
  return jwt;
}

(async () => {
  fs.mkdirSync(SHOTS, { recursive: true });
  await step("empty the local accounting database and add four test gifts", async () => { await resetLocalData(); await seedGifts(); });

  const browser = await chromium.launch({ channel: "chrome", headless: !process.env.HEADED });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  const problems = [];
  page.on("pageerror", (e) => problems.push(`page error: ${e.message}`));
  page.on("console", (m) => { if (m.type() === "error" && /accounting/i.test(m.text())) problems.push(`console: ${m.text()}`); });
  page.on("response", (r) => { if (r.url().includes("/accounting/") && r.status() >= 500) problems.push(`${r.status()} ${r.url()}`); });
  page.setDefaultTimeout(15000);
  const shot = (name) => page.screenshot({ path: path.join(SHOTS, `${name}.png`), fullPage: true });
  const fhg = page.locator(".fhg");

  try {
    await step("sign in and find Accounting in the menu", async () => {
      await page.goto(`${ADMIN}/login`);
      await page.locator('input[type="email"], input[name="email"]').first().fill(LOGIN.email);
      await page.locator('input[type="password"]').first().fill(LOGIN.password);
      await page.getByRole("button", { name: "Sign In" }).click();
      await page.getByText(CHURCH, { exact: true }).first().click();
      await page.waitForURL((u) => !u.pathname.startsWith("/login"));
      await page.goto(`${ADMIN}/accounting`);
      await fhg.getByRole("heading", { name: "Switch on accounting" }).waitFor();
    });

    await step("switch accounting on: bank name, restricted funds", async () => {
      await fhg.getByLabel("Main checking account").fill("Midland checking");
      const last4 = fhg.getByLabel("Last 4 digits (optional)");
      await last4.pressSequentially("66x10");
      assert.equal(await last4.inputValue(), "6610", "letters are dropped from the last 4 digits");
      await fhg.getByLabel("Time zone").selectOption("America/Chicago");
      for (const f of ["Building Fund", "Missions Fund"]) await fhg.getByLabel(`How ${f} goes into the books`).selectOption("restricted");
      // Only one main fund: making Youth the main fund demotes General, then switch it back.
      await fhg.getByLabel("How Youth Ministry goes into the books").selectOption("general");
      assert.equal(await fhg.getByLabel("How General Fund goes into the books").inputValue(), "unrestricted");
      await fhg.getByLabel("How General Fund goes into the books").selectOption("general");
      assert.equal(await fhg.getByLabel("How Youth Ministry goes into the books").inputValue(), "unrestricted");
      await shot("1-switch-on");
      await fhg.getByRole("button", { name: "Switch on accounting" }).click();
      await fhg.getByRole("heading", { name: "When do the books start?" }).waitFor();
    });

    await step("choose the start day and enter what was in the bank", async () => {
      await fhg.getByLabel("First day in these books").fill("2026-11-01");
      await fhg.getByLabel("What did the church have the day before?").selectOption("balances");
      await fhg.getByText("at the end of October 31, 2026").waitFor();
      await fhg.getByLabel("Amount for General", { exact: true }).fill("8,000.00");
      await fhg.getByLabel("Amount for Building Fund").fill("abc");
      await fhg.getByRole("button", { name: /Start the books on November 1, 2026/ }).click();
      await fhg.getByRole("alert").filter({ hasText: "isn't a dollar amount" }).waitFor();
      await fhg.getByLabel("Amount for Building Fund").fill("2500");
      await fhg.getByRole("row", { name: /Bank balance that day/ }).getByText("$10,500.00").waitFor();
      await shot("2-start-day");
      await fhg.getByRole("button", { name: /Start the books on November 1, 2026/ }).click();
      await fhg.getByRole("navigation", { name: "Accounting" }).waitFor();
    });

    await step("home shows the bank balance, the funds and what to do", async () => {
      await fhg.getByRole("heading", { name: CHURCH }).waitFor();
      const checking = fhg.locator(".fhg-stat").filter({ hasText: "Midland checking" });
      await checking.getByText("$10,500.00").waitFor();
      await fhg.getByText("4 gifts waiting to be deposited").waitFor();
      const building = fhg.getByRole("row", { name: /Building Fund/ });
      await building.getByText("Restricted").waitFor();
      await building.getByText("$3,000.00").waitFor(); // 2,500 opening + the 500 check
      await shot("3-home");
    });

    await step("record a deposit: tick the batch, add a line, check the slip", async () => {
      await fhg.getByRole("link", { name: "Record a deposit" }).first().click();
      await fhg.getByRole("heading", { name: "Record a deposit" }).waitFor();
      await fhg.getByLabel("Date").fill("2026-11-09");
      assert.equal(await fhg.getByRole("button", { name: "Save deposit" }).isDisabled(), true, "nothing ticked yet");
      await fhg.getByLabel(`Include all of ${MARK}`).check();
      await fhg.getByText("4 lines ticked").waitFor();
      const byFund = fhg.locator(".fhg-card").filter({ has: page.getByRole("heading", { name: "By fund" }) });
      await byFund.getByText("$1,262.00").waitFor();
      await byFund.locator(".fhg-kv").filter({ hasText: "Missions Fund (restricted)" }).getByText("$150.00").waitFor();
      await fhg.getByLabel("Deposit slip total").fill("1,200");
      await byFund.getByText("Off by $62.00 from the deposit slip.").waitFor();
      await fhg.getByRole("button", { name: "+ Add a line" }).click();
      await fhg.getByLabel("What for").fill("Hall rental, Garcia family");
      await fhg.getByLabel("Amount", { exact: true }).fill("50");
      await fhg.getByLabel("Deposit slip total").fill("1,312.00");
      await fhg.getByLabel("Counted by").fill("Pat Morgan");
      await fhg.getByLabel("Second counter").fill("Dan Reyes");
      await byFund.getByText("Matches the deposit slip. Two people counted it.").waitFor();
      await shot("4-deposit");
      await fhg.getByRole("button", { name: "Save deposit" }).dblclick(); // a double click must still record it once
      await fhg.getByRole("status").filter({ hasText: "Deposit of $1,312.00 saved for November 9, 2026" }).waitFor();
      await fhg.getByText("No cash or check gifts are waiting.").waitFor();
    });

    const csv = (name, text) => ({ name, mimeType: "text/csv", buffer: Buffer.from(text) });
    await step("import the bank file: the deposit matches by itself", async () => {
      await fhg.getByRole("link", { name: "Bank", exact: true }).click();
      await fhg.getByRole("heading", { name: "Match bank lines" }).waitFor();
      await fhg.getByText("Midland checking ••6610").waitFor();
      const file = csv("november.csv", "Date,Description,Amount\n11/10/2026,DEPOSIT,1312.00\n11/15/2026,MONTHLY SERVICE FEE,-12.00\n11/20/2026,CITY POWER & LIGHT,-231.40\n");
      await fhg.getByLabel("Bank file").setInputFiles(file);
      await fhg.getByRole("status").filter({ hasText: "november.csv: 3 new lines · 1 matched by itself." }).waitFor();
      await fhg.getByText("2 lines need you").waitFor();
      await shot("5-bank-lines");
      // The same file again adds nothing.
      await fhg.getByLabel("Bank file").setInputFiles(file);
      await fhg.getByRole("status").filter({ hasText: "0 new lines · 3 already here, skipped." }).waitFor();
      await fhg.getByLabel("Bank file").setInputFiles(csv("notes.txt.csv", "just some words\n"));
      await fhg.getByRole("alert").filter({ hasText: "doesn't look like a CSV file from a bank" }).waitFor();
    });

    await step("add the two bank lines the books didn't have", async () => {
      for (const [text, account] of [["MONTHLY SERVICE FEE", /bank|fee/i], ["CITY POWER & LIGHT", /utilit/i]]) {
        const line = fhg.locator(".fhg-line").filter({ hasText: text });
        await line.getByRole("button", { name: "Add it to the books" }).click();
        const spentOn = line.getByLabel("Spent on");
        const options = await spentOn.locator("option").allTextContents();
        const pick = options.find((o) => account.test(o));
        if (pick) await spentOn.selectOption({ label: pick });
        await line.getByRole("button", { name: "Add and match" }).click();
        await line.waitFor({ state: "detached" });
      }
      await fhg.getByText("Nothing needs you.").first().waitFor();
    });

    await step("a file with odd column names asks which column is which; ignore and bring back a line", async () => {
      await fhg.getByLabel("Bank file").setInputFiles(csv("odd.csv", "When,What,How much\n11/25/2026,CHECK 1041,-75.00\n"));
      await fhg.getByRole("heading", { name: "Which column is which?" }).waitFor();
      assert.equal(await fhg.getByRole("button", { name: "Import", exact: true }).isDisabled(), true);
      await fhg.getByRole("combobox", { name: "Date", exact: true }).selectOption("When");
      await fhg.getByRole("combobox", { name: "Description", exact: true }).selectOption("What");
      await fhg.getByRole("combobox", { name: "Amount (one column)" }).selectOption("How much");
      await shot("6-bank-columns");
      await fhg.getByRole("button", { name: "Import", exact: true }).click();
      await fhg.getByRole("status").filter({ hasText: "odd.csv: 1 new line." }).waitFor();
      const line = fhg.locator(".fhg-line").filter({ hasText: "CHECK 1041" });
      await line.getByRole("button", { name: "Ignore" }).click();
      await line.getByLabel("Why ignore this line").fill("Bank error, reversed next day");
      await line.getByRole("button", { name: "Ignore", exact: true }).click();
      await fhg.getByText("Nothing needs you.").first().waitFor();
      await fhg.getByRole("button", { name: "Show matched and ignored too" }).click();
      await fhg.locator(".fhg-line").filter({ hasText: "DEPOSIT" }).getByText(/Counted by Pat Morgan and Dan Reyes/).waitFor();
      const ignored = fhg.locator(".fhg-line").filter({ hasText: "CHECK 1041" });
      await ignored.getByText("Bank error, reversed next day").waitFor();
      await shot("7-bank-all");
      await ignored.getByRole("button", { name: "Bring back" }).click();
      await ignored.getByRole("button", { name: "Ignore" }).click();
      await ignored.getByLabel("Why ignore this line").fill("Bank error, reversed next day");
      await ignored.getByRole("button", { name: "Ignore", exact: true }).click();
      await ignored.getByText("Ignored").waitFor();
    });

    await step("check the books against the bank statement", async () => {
      const card = fhg.locator(".fhg-card").filter({ has: page.getByRole("heading", { name: "Check against the bank statement" }) });
      await card.getByText("Not checked yet").waitFor();
      assert.equal(await card.getByLabel("Statement end date").inputValue(), "2026-11-30", "it suggests last month's end");
      // The statement as if the ignored check had really cleared: the books say so, by how much.
      await card.getByLabel("Ending balance on the statement").fill("11,493.60");
      await card.getByRole("button", { name: "Check" }).click();
      await card.getByRole("alert").filter({ hasText: "Off by $75.00: the statement shows less than the books." }).waitFor();
      assert.equal(await card.getByRole("button", { name: "Finish" }).isDisabled(), true);
      await shot("7b-statement-off");
      await card.getByRole("button", { name: "Start over" }).click();
      await card.getByLabel("Ending balance on the statement").fill("11,568.60");
      await card.getByRole("button", { name: "Check" }).click();
      await card.getByRole("status").filter({ hasText: "The books agree with the statement through November 30, 2026." }).waitFor();
      await card.getByText("Agrees through November 30, 2026").waitFor();
    });

    await step("close November", async () => {
      await fhg.getByRole("link", { name: "Close the month" }).click();
      await fhg.getByRole("heading", { name: "Close November 2026" }).waitFor();
      await fhg.getByRole("heading", { name: "Checks before closing" }).waitFor();
      await fhg.getByText("Every check passed.").waitFor();
      await shot("8-close-review");
      const close = fhg.getByRole("button", { name: "Close November 2026" });
      const accept = fhg.getByLabel(/want to close November 2026 anyway/);
      if (await accept.count()) {
        assert.equal(await close.isDisabled(), true, "warnings must be accepted first");
        await accept.check();
      }
      await close.click();
      await fhg.getByRole("status").filter({ hasText: "November 2026 is closed." }).waitFor();
      await fhg.getByText("Closed through November 30, 2026", { exact: true }).waitFor();
      await shot("9-closed");
    });

    await step("a closed month refuses a new deposit, in words a treasurer can read", async () => {
      await fhg.getByRole("link", { name: "Deposits" }).click();
      await fhg.getByRole("heading", { name: "Record a deposit" }).waitFor();
      await fhg.getByLabel("Date").fill("2026-11-20");
      await fhg.getByRole("button", { name: "+ Add a line" }).click();
      await fhg.getByLabel("Amount", { exact: true }).fill("10");
      await fhg.getByRole("button", { name: "Save deposit" }).click();
      const refusal = fhg.getByRole("alert");
      await refusal.waitFor();
      const words = await refusal.innerText();
      assert.match(words, /November 20, 2026 is in a closed period \(books closed through November 30, 2026\)\./, `expected a plain "closed" message, got: ${words}`);
      await shot("10-closed-refusal");
    });

    await step("pay a bill from two funds, then undo it", async () => {
      await fhg.getByRole("link", { name: "Pay a bill" }).click();
      await fhg.getByRole("heading", { name: "Pay a bill" }).waitFor();
      await fhg.getByRole("button", { name: "Save payment" }).click();
      await fhg.getByRole("alert").filter({ hasText: "at least one line" }).waitFor();
      await fhg.getByLabel("Date").fill("2026-12-02");
      await fhg.getByLabel("Paid to").fill("City Power");
      await fhg.getByLabel("Check number").fill("2001");
      await fhg.getByLabel("What for").first().fill("Electricity");
      await fhg.getByLabel("Amount", { exact: true }).first().fill("100");
      await fhg.getByRole("button", { name: "Save payment" }).click();
      await fhg.getByRole("alert").filter({ hasText: "spent on" }).waitFor();
      await fhg.getByLabel("Spent on").first().selectOption({ index: 1 });
      await fhg.getByRole("button", { name: "+ Add a line" }).click();
      await fhg.getByLabel("Spent on").nth(1).selectOption({ index: 1 });
      await fhg.getByLabel("Fund").nth(1).selectOption({ label: "Building Fund" });
      await fhg.getByLabel("Amount", { exact: true }).nth(1).fill("25.50");
      await fhg.locator(".fhg-kv.total").getByText("$125.50").waitFor();
      await shot("10b-pay-a-bill");
      await fhg.getByRole("button", { name: "Save payment" }).click();
      await fhg.getByRole("status").filter({ hasText: "Payment of $125.50 to City Power saved" }).waitFor();
      const row = fhg.locator("tr").filter({ hasText: "City Power" }).filter({ hasText: "Check #2001" });
      await row.getByText("$125.50").waitFor();
      await row.getByRole("button", { name: "Undo" }).click();
      await fhg.getByLabel("Why is it being undone?").fill("Test payment");
      await fhg.getByRole("button", { name: "Undo this payment" }).click();
      await fhg.getByRole("status").filter({ hasText: "Payment undone" }).waitFor();
      await row.getByText("Undone").waitFor();
      await shot("10c-payment-undone");
    });

    await step("a deposit the bank statement already proved can't be undone, and says why", async () => {
      await fhg.getByRole("link", { name: "Deposits" }).click();
      const row = fhg.locator(".fhg-card").filter({ has: page.getByRole("heading", { name: "Recent deposits" }) }).locator("tr").filter({ hasText: "$1,312.00" });
      await row.getByRole("button", { name: "Undo" }).click();
      await fhg.getByRole("button", { name: "Undo this deposit" }).click();
      await fhg.getByRole("alert").filter({ hasText: "why this deposit is being undone" }).waitFor();
      await fhg.getByLabel("Why is it being undone?").fill("Testing");
      await fhg.getByRole("button", { name: "Undo this deposit" }).click();
      await fhg.getByRole("alert").filter({ hasText: /finished statement ending/ }).waitFor();
      await shot("10a-deposit-undo-refused");
    });

    await step("next month's power bill is offered the same way as last time; take it back", async () => {
      await fhg.getByRole("link", { name: "Bank", exact: true }).click();
      await fhg.getByLabel("Bank file").setInputFiles(csv("dec.csv", "Date,Description,Amount\n12/03/2026,CITY POWER & LIGHT 1203,-10.00\n"));
      await fhg.getByRole("status").filter({ hasText: "dec.csv: 1 new line." }).waitFor();
      const line = fhg.locator(".fhg-line").filter({ hasText: "CITY POWER & LIGHT 1203" });
      await line.getByText(/Last time this went to .+ · General/).waitFor();
      await shot("10d-same-as-last-time");
      await line.getByRole("button", { name: "Same as last time" }).click();
      await fhg.getByRole("status").filter({ hasText: "same as last time" }).waitFor();
      await fhg.getByRole("button", { name: "Show matched and ignored too" }).click();
      await line.getByRole("button", { name: "Take it back" }).click();
      await fhg.getByRole("status").filter({ hasText: "Taken back off the books" }).waitFor();
      await line.getByRole("button", { name: "Ignore" }).click();
      await line.getByLabel("Why ignore this line").fill("Test line");
      await line.getByRole("button", { name: "Ignore", exact: true }).click();
      await line.getByText("Ignored").waitFor();
    });

    await step("move money between funds; restricted money is refused", async () => {
      await fhg.getByRole("link", { name: "Move money" }).click();
      await fhg.getByRole("heading", { name: "Move money" }).waitFor();
      await fhg.getByLabel("Amount").fill("50");
      await fhg.getByLabel("Why").fill("Seed money for camp");
      await fhg.getByRole("button", { name: "Move money" }).click();
      await fhg.getByRole("alert").filter({ hasText: "where it already is" }).waitFor();
      await fhg.getByLabel("To fund").selectOption({ label: "Building Fund" });
      await fhg.getByText("Building Fund holds money given for one purpose").first().waitFor();
      await fhg.getByLabel("To fund").selectOption({ label: "Youth Ministry" });
      await shot("10e-move-money");
      await fhg.getByRole("button", { name: "Move money" }).click();
      await fhg.getByRole("status").filter({ hasText: "$50.00 moved" }).waitFor();
      await fhg.locator("tr").filter({ hasText: /General → Youth Ministry/ }).getByText("$50.00").waitFor();
    });

    await step("history lists every entry and opens one; reports add up for November", async () => {
      await fhg.getByRole("link", { name: "History" }).click();
      await fhg.getByRole("heading", { name: "History" }).waitFor();
      await fhg.getByRole("button", { name: "Seed money for camp" }).click();
      await fhg.getByText(/Entry no\. \d+ · entered/).waitFor();
      await fhg.locator("tr.group").getByText("Youth Ministry").first().waitFor();
      await shot("10f-history");
      await fhg.getByRole("link", { name: "Reports" }).click();
      await fhg.getByRole("heading", { name: "Reports" }).waitFor();
      await fhg.getByLabel("Period").selectOption({ label: "November 2026" });
      // November: 1,462 of gifts in (150 of it not yet deposited); 12 fee + 231.40 power out; 10,500 to start.
      const all = fhg.locator("tr.total");
      await all.getByText("$11,718.60").waitFor();
      await all.getByText("$1,462.00").waitFor();
      await all.getByText("$243.40").waitFor();
      await fhg.locator(".fhg-card").filter({ hasText: "What went out" }).locator(".fhg-kv.total").getByText("$243.40").waitFor();
      await shot("10g-reports");
      const [popup] = await Promise.all([page.context().waitForEvent("page"), fhg.getByRole("button", { name: "Board report to print" }).click()]);
      await popup.waitForLoadState();
      assert.match(await popup.content(), /November 2026/, "the board report opens for November");
      await popup.close();
    });

    await step("add a fund and a bank account; a fund with money can't be switched off", async () => {
      await fhg.getByRole("link", { name: "Funds", exact: true }).click();
      await fhg.getByRole("heading", { name: "Funds and accounts" }).waitFor();
      await fhg.getByLabel("Fund name").fill("Summer camp");
      await fhg.getByLabel("What kind of money").selectOption("with_donor");
      await fhg.getByRole("button", { name: "Add fund" }).click();
      await fhg.getByRole("alert").filter({ hasText: "what the money was given for" }).waitFor();
      await fhg.getByLabel("What it was given for").fill("Camp fees, summer 2027");
      await fhg.getByRole("button", { name: "Add fund" }).click();
      await fhg.getByRole("status").filter({ hasText: "Summer camp added." }).waitFor();
      await fhg.locator("tr").filter({ hasText: "Summer camp" }).getByText("Given for one purpose").waitFor();
      await fhg.getByRole("button", { name: "Stop using Youth Ministry" }).click();
      await fhg.getByRole("alert").filter({ hasText: "Youth Ministry still holds money" }).waitFor();
      await fhg.getByRole("button", { name: "Stop using Food Pantry" }).click();
      await fhg.locator("tr").filter({ hasText: "Food Pantry" }).getByText("No longer used").waitFor();
      await fhg.getByRole("button", { name: "Use Food Pantry again" }).click();
      await fhg.locator("tr").filter({ hasText: "Food Pantry" }).getByText("Free to use").waitFor();
      await fhg.getByLabel("Account name").fill("Savings");
      await fhg.getByLabel("Last 4 digits (optional)").fill("90");
      await fhg.getByRole("button", { name: "Add account" }).click();
      await fhg.getByRole("alert").filter({ hasText: "four numbers" }).waitFor();
      await fhg.getByLabel("Last 4 digits (optional)").fill("9020");
      await fhg.getByRole("button", { name: "Add account" }).click();
      await fhg.getByRole("status").filter({ hasText: "Savings added." }).waitFor();
      await fhg.getByText("Savings ••9020").waitFor();
      await shot("10h-funds");
      await fhg.getByRole("link", { name: "Move money" }).click();
      await fhg.getByLabel("To account").selectOption({ label: "Savings" });
      await fhg.getByLabel("Amount").fill("1000");
      await fhg.getByLabel("Why").fill("Start the reserve");
      await fhg.getByRole("button", { name: "Move money" }).click();
      await fhg.getByRole("status").filter({ hasText: "$1,000.00 moved" }).waitFor();
    });

    await step("set a budget for the year and see what is left", async () => {
      await fhg.getByRole("link", { name: "Reports" }).click();
      await fhg.getByRole("link", { name: "Budget" }).click();
      await fhg.getByRole("heading", { name: "Budget for 2026" }).waitFor();
      await fhg.getByLabel("Budget for Bank fees").fill("abc");
      await fhg.getByRole("button", { name: "Save budget" }).click();
      await fhg.getByRole("alert").filter({ hasText: "Bank fees isn't a dollar amount" }).waitFor();
      await fhg.getByLabel("Budget for Bank fees").fill("100");
      await fhg.getByLabel("Budget for Tithes and offerings").fill("20000");
      await fhg.getByRole("button", { name: "Save budget" }).click();
      await fhg.getByRole("status").filter({ hasText: "Budget for 2026 saved." }).waitFor();
      // 100 budgeted for bank fees, 12 spent: 88 left.
      await fhg.locator("tr").filter({ hasText: "Bank fees" }).getByText("$88.00").waitFor();
      await page.waitForFunction(() => document.querySelector("[aria-label='Budget for Bank fees']")?.value === "100.00");
      await fhg.locator(".fhg-kv.total").getByText("$19,900.00").waitFor();
      await shot("10i-budget");
    });

    await step("home after the month: balances add up, nothing waiting; fits a phone", async () => {
      await fhg.getByRole("link", { name: "Home", exact: true }).click();
      // 10,500 opening + 1,312 deposit − 12 fee − 231.40 power − 1,000 moved to Savings = 10,568.60
      await fhg.locator(".fhg-stat").filter({ hasText: "Midland checking" }).getByText("$10,568.60").waitFor();
      await fhg.getByText("closed up to Nov 30").waitFor();
      await shot("11-home-after");
      await page.setViewportSize({ width: 390, height: 844 });
      for (const p of ["", "/deposit", "/pay", "/bank", "/close", "/move", "/reports", "/history", "/funds", "/budget"]) {
        await page.goto(`${ADMIN}/accounting${p}`);
        await fhg.locator(".fhg-title").waitFor();
        const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        assert.ok(over <= 1, `/accounting${p} scrolls sideways by ${over}px at phone width`);
      }
      await page.goto(`${ADMIN}/accounting/reports`);
      await fhg.getByRole("heading", { name: "What each fund holds" }).waitFor();
      await shot("12-phone-reports");
    });

    await step("keyboard only: move money without touching the mouse", async () => {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto(`${ADMIN}/accounting/move`);
      await fhg.getByRole("heading", { name: "Move money" }).waitFor();
      await fhg.getByLabel("Amount").waitFor();
      const where = () => page.evaluate(() => {
        const el = document.activeElement;
        if (!el || !el.closest(".fhg")) return null;
        const s = getComputedStyle(el);
        return { name: (el.getAttribute("aria-label") || (el.labels && el.labels[0] && el.labels[0].textContent) || el.textContent || "").trim(), tag: el.tagName, ring: s.outlineStyle !== "none" && parseFloat(s.outlineWidth) >= 2 };
      });
      const tabTo = async (name, tag) => {
        for (let i = 0; i < 80; i++) {
          await page.keyboard.press("Tab");
          const at = await where();
          if (at && at.tag === tag && at.name.startsWith(name)) { assert.ok(at.ring, `"${name}" shows no focus ring`); return; }
        }
        throw new Error(`Tab never reached "${name}"`);
      };
      await tabTo("Amount", "INPUT");
      await page.keyboard.type("25");
      await tabTo("To fund", "SELECT");
      await page.keyboard.type("Youth");
      await tabTo("Why", "INPUT");
      await page.keyboard.type("Keyboard check");
      await tabTo("Move money", "BUTTON");
      await page.keyboard.press("Enter");
      await fhg.getByRole("status").filter({ hasText: "$25.00 moved" }).waitFor();
    });

    await step("a View-only login sees the books and is offered nothing it can't do", async () => {
      // The demo login is an admin. Here the same login is narrowed to Accounting / View, in what the
      // screens are told and in the token the server checks, so both sides are really tested.
      const jwtLib = require(require.resolve("jsonwebtoken", { paths: [API_DIR] }));
      const secret = (fs.readFileSync(path.join(API_DIR, ".env"), "utf8").match(/^JWT_SECRET=(.*)$/m) || [])[1].trim().replace(/^["']|["']$/g, "");
      const narrow = (uc) => {
        for (const a of uc.apis || []) {
          if (a.keyName !== "GivingApi") continue;
          a.permissions = a.permissions.filter((p) => !(p.contentType === "Accounting" && p.action !== "View") && p.contentType !== "Settings" && p.contentType !== "Donations");
          const { iat: _i, exp: _e, ...claims } = jwtLib.decode(a.jwt);
          claims.permissions = claims.permissions.filter((p) => /Accounting__View$/.test(p));
          a.jwt = jwtLib.sign(claims, secret, { expiresIn: "2h" });
        }
      };
      const ctx2 = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      const p2 = await ctx2.newPage();
      p2.setDefaultTimeout(15000);
      const refused = [];
      p2.on("response", (r) => { if (r.url().includes("/accounting/") && r.status() >= 400) refused.push(`${r.status()} ${r.request().method()} ${r.url()}`); });
      p2.on("pageerror", (e) => refused.push(`page error: ${e.message}`));
      await p2.route(/\/membership\//, async (route) => {
        const res = await route.fetch();
        let body = null;
        try { body = await res.json(); } catch { return route.fulfill({ response: res }); }
        if (body && Array.isArray(body.userChurches)) body.userChurches.forEach(narrow);
        else if (body && Array.isArray(body.apis)) narrow(body);
        else return route.fulfill({ response: res });
        return route.fulfill({ response: res, json: body });
      });
      const v = p2.locator(".fhg");
      await p2.goto(`${ADMIN}/login`);
      await p2.locator('input[type="email"], input[name="email"]').first().fill(LOGIN.email);
      await p2.locator('input[type="password"]').first().fill(LOGIN.password);
      await p2.getByRole("button", { name: "Sign In" }).click();
      await p2.getByText(CHURCH, { exact: true }).first().click();
      await p2.waitForURL((u) => !u.pathname.startsWith("/login"));
      const gone = async (role, name) => assert.equal(await v.getByRole(role, { name }).count(), 0, `View-only still sees "${name}"`);
      const open = async (p) => { await p2.goto(`${ADMIN}/accounting${p}`); await v.locator(".fhg-title").waitFor(); };

      await open("");
      await v.getByText("Midland checking").first().waitFor();
      await gone("button", "Check for new gifts");
      await gone("link", "Record a deposit");
      await open("/deposit");
      await v.getByText("can't record deposits").waitFor();
      assert.ok(await v.getByRole("button", { name: /Save/ }).last().isDisabled());
      await gone("button", "Undo");
      await open("/pay");
      await v.getByText("can't record payments").waitFor();
      await gone("button", "Undo");
      await open("/bank");
      await v.locator(".fhg-table, .fhg-card").first().waitFor();
      await gone("button", "Import a bank file");
      await gone("button", "Same as last time");
      await gone("button", "Take it back");
      await open("/move");
      await v.getByText("can't move money").waitFor();
      assert.ok(await v.getByRole("button", { name: "Move money" }).isDisabled());
      await open("/close");
      await open("/funds");
      await v.getByText("Youth Ministry").first().waitFor();
      await gone("button", "Add fund");
      await gone("button", /Rename/);
      await open("/budget");
      await gone("button", "Save budget");
      await open("/history");
      await v.locator("tbody tr").first().waitFor();
      await open("/reports");
      await v.getByRole("heading", { name: "What each fund holds" }).waitFor();
      await p2.screenshot({ path: path.join(SHOTS, "13-view-only-funds.png"), fullPage: true });
      assert.deepEqual(refused, [], "reading the books as View-only is never refused");

      // And the server itself refuses a change from this login, whatever the screen shows.
      const login = await fetch(`${API}/membership/users/login`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(LOGIN) }).then((r) => r.json());
      const uc = login.userChurches.find((u) => u.church.name === CHURCH);
      narrow(uc);
      const viewJwt = uc.apis.find((a) => a.keyName === "GivingApi").jwt;
      const post = (url, body) => fetch(API + url, { method: "POST", headers: { Authorization: `Bearer ${viewJwt}`, "Content-Type": "application/json" }, body: JSON.stringify(body) }).then((r) => r.status);
      assert.equal(await post("/accounting/transfers", { amountCents: 100 }), 403);
      assert.equal(await post("/accounting/deposits", {}), 403);
      assert.equal(await post("/accounting/budget", { fiscalYear: 2026, lines: [] }), 403);
      assert.equal(await post("/accounting/close", { throughDate: "2026-11-30" }), 403);
      await ctx2.close();
    });

    await step("a second church: setup that stopped partway is finished, then four months closed at once", async () => {
      const OTHER = "Accra Community Church";
      const login = await fetch(`${API}/membership/users/login`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(LOGIN) }).then((r) => r.json());
      const uc = login.userChurches.find((u) => u.church.name === OTHER);
      const jwt = uc.apis.find((a) => a.keyName === "GivingApi").jwt;
      // What a dropped connection leaves: switched on, but no funds linked and no bank account yet.
      execSync(`npx tsx tools/accounting-half-setup.ts ${uc.church.id}`, { cwd: API_DIR, stdio: "pipe", env: { ...process.env, LOCAL_DB_PASSWORD: DB.password } });
      assert.equal((await api(jwt, "GET", "/accounting/status")).setupDone, false);

      const ctx3 = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      const p3 = await ctx3.newPage();
      p3.setDefaultTimeout(15000);
      p3.on("pageerror", (e) => problems.push(`page error: ${e.message}`));
      p3.on("response", (r) => { if (r.url().includes("/accounting/") && r.status() >= 500) problems.push(`${r.status()} ${r.url()}`); });
      const o = p3.locator(".fhg");
      await p3.goto(`${ADMIN}/login`);
      await p3.locator('input[type="email"], input[name="email"]').first().fill(LOGIN.email);
      await p3.locator('input[type="password"]').first().fill(LOGIN.password);
      await p3.getByRole("button", { name: "Sign In" }).click();
      await p3.getByText(OTHER, { exact: true }).first().click();
      await p3.waitForURL((u) => !u.pathname.startsWith("/login"));
      await p3.goto(`${ADMIN}/accounting`);
      await o.getByRole("heading", { name: "Switch on accounting" }).waitFor();
      await o.getByText("didn't finish last time").waitFor();
      await o.getByLabel("Main checking account").fill("Accra checking");
      await p3.screenshot({ path: path.join(SHOTS, "14-setup-resumed.png"), fullPage: true });
      await o.getByRole("button", { name: "Switch on accounting" }).click();
      await o.getByText("didn't finish last time").waitFor({ state: "detached" });
      const st = await api(jwt, "GET", "/accounting/status");
      assert.equal(st.setupDone, true);
      assert.equal((await api(jwt, "GET", "/accounting/chart")).bankAccounts[0].name, "Accra checking");

      // Books that start four months back: one click closes every finished month.
      await api(jwt, "POST", "/accounting/start", { startDate: "2026-08-01" });
      await p3.goto(`${ADMIN}/accounting/close`);
      await o.getByRole("heading", { name: "Close August 2026" }).waitFor();
      await o.getByRole("button", { name: /Close every month through/ }).click();
      await o.locator(".fhg-title").filter({ hasText: "Close August 2026 to" }).waitFor();
      await p3.screenshot({ path: path.join(SHOTS, "15-close-catch-up.png"), fullPage: true });
      const anyway = o.getByRole("checkbox");
      if (await anyway.count()) await anyway.first().check();
      await o.getByRole("button", { name: /^Close August 2026 to/ }).click();
      await o.getByRole("status").filter({ hasText: "are closed" }).waitFor();
      await o.getByRole("heading", { name: "Nothing to close yet" }).waitFor();
      const after = await api(jwt, "GET", "/accounting/home");
      assert.equal(after.nextClose, null);
      assert.ok(after.settings.lockedThroughDate >= "2026-11-30");
      await ctx3.close();
    });

    assert.deepEqual(problems, [], "no page errors or server errors during the run");
    console.log(`\nAll ${steps.length} steps passed. Screenshots: ${SHOTS}`);
  } catch (e) {
    await shot("FAILED").catch(() => {});
    if (problems.length) console.log("problems:\n  " + problems.join("\n  "));
    process.exitCode = 1;
  } finally {
    await browser.close();
  }
})().catch((e) => { console.error(e); process.exit(1); });
