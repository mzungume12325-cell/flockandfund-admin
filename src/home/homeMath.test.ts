import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { attendanceWeeks, givingWeeks, newPeopleWeeks, weekStart } from "./homeMath.ts";

// Monday 14 December 2026: this week began Sunday the 13th, last week Sunday the 6th.
const today = new Date(2026, 11, 14, 9, 30);

describe("weekStart", () => {
  it("is the Sunday of the week, at midnight", () => {
    const s = weekStart(today);
    assert.equal(s.getDay(), 0);
    assert.equal(s.getDate(), 13);
    assert.equal(s.getHours(), 0);
  });
  it("is the same day on a Sunday", () => assert.equal(weekStart(new Date(2026, 11, 13, 23)).getDate(), 13));
});

describe("givingWeeks", () => {
  const gifts = [
    { amount: 100, donationDate: "2026-12-13", batchId: "online" },
    { amount: "50.10", donationDate: "2026-12-14T00:00:00.000Z", batchId: "cash" },
    { amount: 200, donationDate: "2026-12-12", batchId: "cash" },
    { amount: 25, donationDate: "2026-12-06", batchId: "online" },
    { amount: 999, donationDate: "2026-12-05", batchId: "cash" }
  ];
  it("splits this week from last week by Sunday and leaves out older gifts", () => {
    const w = givingWeeks(gifts, new Set(["online"]), today);
    assert.equal(w.thisWeek, 150.1);
    assert.equal(w.lastWeek, 225);
  });
  it("counts only this week's gifts in the online batch as online", () => {
    const w = givingWeeks(gifts, new Set(["online"]), today);
    assert.equal(w.onlineThisWeek, 100);
    assert.equal(w.onlineCount, 1);
  });
  it("is all zero with no gifts", () => assert.deepEqual(givingWeeks([], new Set(), today), { thisWeek: 0, lastWeek: 0, onlineThisWeek: 0, onlineCount: 0, currency: "USD" }));
});

describe("attendanceWeeks", () => {
  it("reads this week's Sunday and the one before, whatever the time zone of the row", () => {
    const rows = [{ week: "2026-12-13T00:00:00.000Z", visits: "132" }, { week: "2026-12-06", visits: 141 }, { week: "2026-11-29", visits: 120 }];
    assert.deepEqual(attendanceWeeks(rows, today), { last: 132, before: 141 });
  });
  it("is zero for a week with no row", () => assert.deepEqual(attendanceWeeks([{ week: "2026-11-29", visits: 9 }], today), { last: 0, before: 0 }));
});

describe("newPeopleWeeks", () => {
  it("counts people added this week and last week", () => {
    const recent = [{ dateAdded: "2026-12-14T08:00:00" }, { dateAdded: "2026-12-13T10:00:00" }, { dateAdded: "2026-12-07T10:00:00" }, { dateAdded: "2026-11-01T10:00:00" }, {}];
    assert.deepEqual(newPeopleWeeks(recent, today), { thisWeek: 2, lastWeek: 1, capped: false });
  });
  it("says the count may be higher when every one of the newest 25 is from these two weeks", () => {
    const recent = Array.from({ length: 25 }, () => ({ dateAdded: "2026-12-14T08:00:00" }));
    assert.equal(newPeopleWeeks(recent, today).capped, true);
  });
});
