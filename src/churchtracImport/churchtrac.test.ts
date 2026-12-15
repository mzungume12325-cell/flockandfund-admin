// node --test src/churchtracImport/churchtrac.test.ts   (Node 22.18+ runs TypeScript directly)
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import {
  ASSUMED_GIFT_COLUMNS, ASSUMED_PEOPLE_COLUMNS, batchName, donationPayload, groupByMonth, groupGivers, guessColumns, guessFund, importedMonths,
  joinSplitGifts, looksLikeHeader, matchGiver, missingFields, normalizeRole, parseCents, parseCsv, parseDate, parseGiftType, personPayload, planPeople,
  readGifts, readPeople, splitName, type ExistingPerson, type GiftField, type ImportGift, type PeopleField
} from "./churchtrac.ts";

const fixture = (name: string) => readFileSync(new URL(`../../../../scripts/fixtures/churchtrac/${name}`, import.meta.url), "utf8");

describe("parseCsv", () => {
  it("reads quotes, commas and line breaks inside quotes, CRLF and a BOM, and drops blank lines", () => {
    assert.deepEqual(parseCsv("\uFEFFa,\"b, c\",d\r\n\r\n\"say \"\"hi\"\"\",\"two\nlines\",\n"), [["a", "b, c", "d"], ["say \"hi\"", "two\nlines", ""]]);
  });
  it("keeps a last row with no line break", () => assert.deepEqual(parseCsv("1,2"), [["1", "2"]]));
});

describe("values", () => {
  it("dates are read as written", () => {
    assert.equal(parseDate("11/2/2026"), "2026-11-02");
    assert.equal(parseDate("2026-12-06"), "2026-12-06");
    assert.equal(parseDate("07/19/1990 12:00:00 AM"), "1990-07-19");
    assert.equal(parseDate("3/14/68", new Date(2026, 0, 1)), "1968-03-14");
    assert.equal(parseDate("3/14/12", new Date(2026, 0, 1)), "2012-03-14");
    for (const bad of ["", "2/30/2026", "13/1/2026", "soon", "1990"]) assert.equal(parseDate(bad), null, bad);
  });
  it("money in cents, refunds negative, never float drift", () => {
    assert.equal(parseCents("$1,000.00"), 100000);
    assert.equal(parseCents("($20.00)"), -2000);
    assert.equal(parseCents("-5"), -500);
    assert.equal(parseCents("19.99"), 1999);
    assert.equal(parseCents(".5"), 50);
    for (const bad of ["", "abc", "1.234", "$"]) assert.equal(parseCents(bad), null, bad);
  });
  it("the type column: Cash, Card, ACH or a check number", () => {
    assert.deepEqual(parseGiftType("1204"), { method: "Check", details: "1204" });
    assert.deepEqual(parseGiftType("Cash"), { method: "Cash", details: "" });
    assert.deepEqual(parseGiftType("Credit Card"), { method: "Card", details: "" });
    assert.deepEqual(parseGiftType("ACH"), { method: "ACH", details: "" });
    assert.deepEqual(parseGiftType("Check #455"), { method: "Check", details: "455" });
    assert.deepEqual(parseGiftType("Cash", "88"), { method: "Check", details: "88" });
    assert.deepEqual(parseGiftType("Stock"), { method: "Other", details: "Stock" });
  });
  it("family roles", () => {
    assert.equal(normalizeRole("Head"), "Head");
    assert.equal(normalizeRole("wife"), "Spouse");
    assert.equal(normalizeRole("Daughter"), "Child");
    assert.equal(normalizeRole("Grandparent"), "Other");
    assert.equal(normalizeRole(""), null);
  });
  it("names in the ways givers are written", () => {
    assert.deepEqual(splitName("Whitfield, Marion"), { first: "Marion", last: "Whitfield" });
    assert.deepEqual(splitName("Okafor, Adaeze & Chidi"), { first: "Adaeze", last: "Okafor" });
    assert.deepEqual(splitName("John & Mary Smith"), { first: "John", last: "Smith" });
    assert.deepEqual(splitName("Mr. and Mrs. John Smith"), { first: "John", last: "Smith" });
    assert.deepEqual(splitName("Ruth Ann Baker"), { first: "Ruth", last: "Baker" });
    assert.deepEqual(splitName("Smith"), { first: "", last: "Smith" });
  });
});

describe("columns", () => {
  it("the people fixture gets our assumed ChurchTrac order", () => {
    const rows = parseCsv(fixture("everyone.csv"));
    assert.equal(looksLikeHeader(rows[0], "people"), false);
    assert.deepEqual(guessColumns(rows, "people", false), ASSUMED_PEOPLE_COLUMNS);
  });
  it("the gifts fixture gets our assumed order", () => {
    const rows = parseCsv(fixture("category-detail-by-date.csv"));
    assert.deepEqual(guessColumns(rows, "gifts", false), ASSUMED_GIFT_COLUMNS);
  });
  it("a different column count falls back to what the values look like", () => {
    const rows = [["Marion", "marion@example.org", "3/14/1968", "62286"], ["Theo", "theo@example.org", "9/2/2012", "62286"]];
    assert.deepEqual(guessColumns(rows, "people", false), ["skip", "email", "birthDate", "zip"]);
  });
  it("an assumed column that doesn't fit its values is not kept", () => {
    const rows = parseCsv(fixture("category-detail-by-date.csv")).map((r) => { const c = [...r]; [c[0], c[5]] = [c[5], c[0]]; return c; });
    const g = guessColumns<GiftField>(rows, "gifts", false);
    assert.equal(g[0], "amount");
    assert.equal(g[5], "date");
  });
  it("a header row is spotted and read", () => {
    const rows = [["First Name", "Last Name", "Email", "Envelope #"], ["Marion", "Whitfield", "m@example.org", "17"]];
    assert.equal(looksLikeHeader(rows[0], "people"), true);
    assert.equal(looksLikeHeader(rows[1], "people"), false);
    assert.deepEqual(guessColumns(rows, "people", true), ["firstName", "lastName", "email", "envelope"]);
  });
  it("says what is still missing", () => {
    assert.deepEqual(missingFields("people", ["firstName", "skip"]), ["First and last name (or a whole-name column)"]);
    assert.deepEqual(missingFields("people", ["fullName"]), []);
    assert.deepEqual(missingFields("gifts", ["date", "amount"]), ["Giver's name or envelope number", "Category"]);
  });
});

const existing: ExistingPerson[] = [
  { id: "P1", first: "Elizabeth", last: "Anderson", email: "elizabeth.anderson@email.com", householdId: "H1" },
  { id: "P2", first: "Walter", last: "Brandt", nick: "Walt", householdId: "H2" },
  { id: "P3", first: "Rosa", last: "Delgado", email: "rosa@example.org", donorNumber: "007", householdId: "H3" }
];

describe("people", () => {
  const rows = parseCsv(fixture("everyone.csv"));
  const { people, problems } = readPeople(rows, ASSUMED_PEOPLE_COLUMNS as PeopleField[]);
  it("reads every named row and lists the rest", () => {
    assert.equal(people.length, 10);
    assert.deepEqual(problems, [{ row: 11, reason: "No first or last name" }]);
    const ada = people.find((p) => p.first === "Adaeze")!;
    assert.equal(ada.nick, "Ada");
    assert.equal(ada.birthDate, "1979-11-30");
    assert.equal(ada.envelope, "42");
    assert.equal(people.find((p) => p.first === "Josiah")!.address1, "5 Oak Ct, Apt 2");
  });
  it("skips people already here and groups the rest into families", () => {
    const plan = planPeople(people, existing);
    assert.deepEqual(plan.alreadyHere.map((a) => [a.person.first, a.existingId, a.how]), [["Elizabeth", "P1", "email"]]);
    assert.equal(plan.newCount, 9);
    assert.deepEqual(plan.families.map((f) => [f.name, f.members.map((m) => `${m.first}:${m.role}`).join(",")]), [
      ["Whitfield", "Marion:Head,Theo:Child,Ivy:Child"],
      ["Okafor", "Adaeze:Head,Chidi:Spouse"],
      ["Lindqvist", "Pernille:Head"],
      ["Bell-Harper", "Josiah:Head,Naomi:Spouse,Ezra:Child"]
    ]);
  });
  it("matches by name (or goes-by name) when there is no email", () => {
    const plan = planPeople([{ ...people[0], first: "Walt", last: "Brandt", email: "", familyKey: "id:9" }], existing);
    assert.equal(plan.alreadyHere[0].how, "name");
    assert.equal(plan.alreadyHere[0].existingId, "P2");
  });
  it("new family members join the household of one already here", () => {
    const pair = [{ ...people[0], email: "", first: "Rosa", last: "Delgado", familyKey: "id:77" }, { ...people[1], first: "Lucia", last: "Delgado", familyKey: "id:77", role: null }];
    const plan = planPeople(pair, existing);
    assert.equal(plan.families.length, 1);
    assert.equal(plan.families[0].householdId, "H3");
    assert.equal(plan.families[0].members[0].role, "Other");
  });
  it("the first person is the head when the file gives no roles", () => {
    const plan = planPeople(people.slice(0, 2).map((p) => ({ ...p, role: null })), []);
    assert.deepEqual(plan.families[0].members.map((m) => m.role), ["Head", "Other"]);
  });
  it("builds the person the server expects", () => {
    const plan = planPeople(people, existing);
    const body = personPayload(plan.families[1].members[0], "HOU1");
    assert.equal(body.householdId, "HOU1");
    assert.equal(body.householdRole, "Head");
    assert.deepEqual(body.name, { first: "Adaeze", last: "Okafor", middle: undefined, nick: "Ada", display: "Ada Okafor" });
    assert.equal(body.contactInfo.mobilePhone, "(618) 555-0170");
    assert.equal(body.birthDate, "1979-11-30T12:00:00.000Z");
    assert.equal(body.donorNumber, "42");
    assert.equal(body.membershipStatus, "Member");
    assert.equal(body.gender, "Female");
    assert.equal(body.importKey, "churchtrac");
  });
});

describe("gifts", () => {
  const rows = parseCsv(fixture("category-detail-by-date.csv"));
  const { gifts, problems } = readGifts(rows, ASSUMED_GIFT_COLUMNS as GiftField[]);
  const donations = joinSplitGifts(gifts);
  const people: ExistingPerson[] = [...existing, { id: "W", first: "Marion", last: "Whitfield", donorNumber: "17" }, { id: "O", first: "Adaeze", last: "Okafor", donorNumber: "42" }, { id: "B", first: "Josiah", last: "Bell-Harper", donorNumber: "63", email: "josiah.bh@example.org" }];
  it("reads gifts and leaves out the refund", () => {
    assert.equal(gifts.length, 12);
    assert.deepEqual(problems, [{ row: 13, reason: "-$20.00 is a refund or zero, so it is left out" }]);
    assert.deepEqual({ ...gifts[7] }, { row: 8, date: "2026-11-23", giver: "Whitfield, Marion", envelope: "17", email: "", cents: 100000, feeCents: 0, category: "Building", method: "Check", methodDetails: "1219", memo: "roof fund" });
  });
  it("matches givers by envelope, then email, then name, and sends the rest to review", () => {
    assert.deepEqual(matchGiver({ giver: "Anything", envelope: "0017", email: "" }, people), { kind: "person", personId: "W", how: "envelope" });
    assert.deepEqual(matchGiver({ giver: "", envelope: "", email: "JOSIAH.BH@example.org" }, people), { kind: "person", personId: "B", how: "email" });
    assert.deepEqual(matchGiver({ giver: "Anderson, Elizabeth", envelope: "", email: "" }, people), { kind: "person", personId: "P1", how: "name" });
    assert.deepEqual(matchGiver({ giver: "Anonymous", envelope: "", email: "" }, people), { kind: "anonymous" });
    assert.deepEqual(matchGiver({ giver: "Visitor, Jamie", envelope: "", email: "" }, people), { kind: "review", candidates: [] });
    assert.deepEqual(matchGiver({ giver: "W. Brandt", envelope: "", email: "" }, people), { kind: "review", candidates: ["P2"] });
    assert.deepEqual(matchGiver({ giver: "Nobody, Known", envelope: "99", email: "" }, people), { kind: "review", candidates: [] });
  });
  it("one line per giver with count and total", () => {
    const g = groupGivers(donations, people);
    const jamie = g.find((x) => x.label === "Visitor, Jamie")!;
    assert.equal(jamie.count, 2);
    assert.equal(jamie.cents, 7500);
    assert.equal(g.filter((x) => x.match.kind === "review").length, 2);
    assert.equal(g.find((x) => x.label.startsWith("Okafor"))!.count, 1, "the split gift counts once");
    assert.equal(g.find((x) => x.label.startsWith("Okafor"))!.cents, 22500);
  });
  it("guesses funds from category names", () => {
    const funds = [{ id: "G", name: "General Fund" }, { id: "B", name: "Building Fund" }, { id: "M", name: "Missions Fund" }, { id: "Y", name: "Youth Ministry" }];
    assert.equal(guessFund("Tithes & Offerings", funds), "G");
    assert.equal(guessFund("Building", funds), "B");
    assert.equal(guessFund("missions", funds), "M");
    assert.equal(guessFund("Youth Camp", funds), "Y");
    assert.equal(guessFund("Coffee", funds), "");
  });
  it("one batch a month, and months already brought in are marked", () => {
    assert.equal(batchName("2026-11"), "From ChurchTrac, November 2026");
    const done = importedMonths([{ name: "From ChurchTrac, December 2026" }, { name: "Dec 6 Batch" }, { name: null }]);
    assert.deepEqual([...done], ["2026-12"]);
    const months = groupByMonth(donations, done);
    assert.deepEqual(months.map((m) => [m.month, m.gifts.length, m.cents, m.already, m.batchDate]), [
      ["2026-12", 3, 17000, true, "2026-12-06T12:00:00.000Z"],
      ["2026-11", 7, 170700, false, "2026-11-23T12:00:00.000Z"]
    ]);
  });
  const fundOf = (c: string) => ({ "Tithes & Offerings": "G", Missions: "M", Building: "B" } as Record<string, string>)[c] ?? "Y";
  it("builds the gift the server expects, fee and memo in the note", () => {
    const body = donationPayload(donations[3], "BAT1", "B", fundOf);
    assert.deepEqual(body, { batchId: "BAT1", personId: "B", donationDate: "2026-11-09T12:00:00.000Z", amount: 100, method: "ACH", methodDetails: "", notes: "From ChurchTrac · category Building · fee $0.80", fundDonations: [{ fundId: "B", amount: 100 }] });
    assert.equal(donationPayload(donations[2], "BAT1", null, fundOf).personId, null);
  });
  it("split gifts: rows of one gift come back as one gift with a fund line per category", () => {
    assert.deepEqual(donations.map((d) => d.rows), [
      [1], [2, 3], [4], [5], [6], [7], [8, 9], [10], [11], [12]
    ]);
    const card = donationPayload(donations[1], "BAT1", "O", fundOf);
    assert.deepEqual(card, { batchId: "BAT1", personId: "O", donationDate: "2026-11-02T12:00:00.000Z", amount: 225, method: "Card", methodDetails: "", notes: "From ChurchTrac · split: Tithes & Offerings $200.00, Missions $25.00 · fee $7.08 · Uganda team", fundDonations: [{ fundId: "G", amount: 200 }, { fundId: "M", amount: 25 }] });
    const check = donationPayload(donations[6], "BAT1", "W", fundOf);
    assert.equal(check.amount, 1050);
    assert.equal(check.method, "Check");
    assert.equal(check.methodDetails, "1219");
    assert.deepEqual(check.fundDonations, [{ fundId: "B", amount: 1000 }, { fundId: "M", amount: 50 }]);
    // Two categories that go to the same fund make one fund line.
    assert.deepEqual(donationPayload(donations[1], "BAT1", "O", () => "G").fundDonations, [{ fundId: "G", amount: 225 }]);
  });
  it("split gifts: only rows next to each other, same day, giver, method and check number, and a new category, join", () => {
    const base: ImportGift = { row: 1, date: "2026-11-02", giver: "Okafor, Adaeze", envelope: "42", email: "", cents: 1000, feeCents: 0, category: "Tithes", method: "Check", methodDetails: "500", memo: "" };
    const two = (b: Partial<ImportGift>) => joinSplitGifts([base, { ...base, row: 2, category: "Missions", ...b }]).map((d) => d.rows);
    assert.deepEqual(two({}), [[1, 2]]);
    assert.deepEqual(two({ row: 3 }), [[1], [3]], "a row between them (even one left out) keeps them apart");
    assert.deepEqual(two({ date: "2026-11-03" }), [[1], [2]]);
    assert.deepEqual(two({ envelope: "43" }), [[1], [2]]);
    assert.deepEqual(two({ methodDetails: "501" }), [[1], [2]], "another check is another gift");
    assert.deepEqual(two({ method: "Cash", methodDetails: "" }), [[1], [2]]);
    assert.deepEqual(two({ category: "Tithes" }), [[1], [2]], "the same category twice is two gifts");
    assert.deepEqual(two({ category: "tithes" }), [[1], [2]]);
    const plate = { ...base, giver: "Anonymous", envelope: "", method: "Cash" as const, methodDetails: "" };
    assert.deepEqual(joinSplitGifts([plate, { ...plate, row: 2, category: "Missions" }]).map((d) => d.rows), [[1], [2]], "gifts without a giver never join");
    const three = joinSplitGifts([base, { ...base, row: 2, category: "Missions", feeCents: 30 }, { ...base, row: 3, category: "Building", memo: "roof" }]);
    assert.equal(three.length, 1);
    assert.deepEqual([three[0].cents, three[0].feeCents, three[0].parts.map((p) => p.category)], [3000, 30, ["Tithes", "Missions", "Building"]]);
  });
});
