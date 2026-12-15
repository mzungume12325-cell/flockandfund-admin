// node --test src/mobile/homeLinks/homeLinksModel.test.ts   (Node 22.18+ runs TypeScript directly)
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  bottomBar, canBeShortcut, changedLinks, countChanges, defaultShortcuts, inBottomBar, isWebAddress, kindOf, move, parseLayout, previewHome,
  serializeLayout, startingLayout, type HomeLink
} from "./homeLinksModel.ts";

// Grace, the local demo church, plus a few links a church might add.
const grace: HomeLink[] = [
  { id: "S", sort: 1, linkType: "sermons", text: "Sermons" },
  { id: "B", sort: 2, linkType: "bible", text: "Bible" },
  { id: "L", sort: 3, linkType: "stream", text: "Live" },
  { id: "G", sort: 4, linkType: "donation", text: "Give" },
  { id: "V", sort: 5, linkType: "votd", text: "Verse of the Day" }
];

describe("the bottom bar", () => {
  it("has Give, then the Calendar, then the church's next own tab", () => {
    assert.deepEqual(bottomBar(grace).map((t) => t.label), ["Give", "Calendar", "Sermons"]);
    assert.equal(inBottomBar(grace, grace[0]), true);
    assert.equal(inBottomBar(grace, grace[1]), false);
  });

  it("puts Check-in after Give and leaves web links and staff-only links out", () => {
    const links: HomeLink[] = [
      { id: "U", linkType: "url", url: "https://example.org", text: "Website" },
      { id: "X", linkType: "groups", text: "Staff groups", visibility: "staff" },
      { id: "C", linkType: "checkin", text: "Check in" },
      { id: "G", linkType: "donation", text: "Give" }
    ];
    assert.deepEqual(bottomBar(links).map((t) => t.label), ["Give", "Check in", "Calendar"]);
  });
});

describe("shortcuts", () => {
  it("picks what Home picks by itself when the church has not chosen", () => {
    // Give and Sermons are in the bottom bar, so Bible and Live are the shortcuts.
    assert.deepEqual(defaultShortcuts(grace), ["B", "L"]);
    assert.deepEqual(startingLayout(grace, null), { shortcuts: ["B", "L"], hidden: [] });
  });

  it("keeps what the church saved, minus links that are gone", () => {
    assert.deepEqual(startingLayout(grace, { shortcuts: ["L", "gone", "B"], hidden: ["V"] }), { shortcuts: ["L", "B"], hidden: ["V"] });
  });

  it("never offers the verse of the day, folders or bottom-bar links", () => {
    assert.equal(canBeShortcut(grace, grace[4]), false);
    assert.equal(canBeShortcut(grace, grace[3]), false);
    assert.equal(canBeShortcut(grace, { id: "F", linkType: "folder", text: "More" }), false);
    assert.equal(canBeShortcut(grace, grace[2]), true);
  });
});

describe("the preview", () => {
  it("shows the shortcuts, then the other links in the church's order", () => {
    const links = [...grace, { id: "W", sort: 6, linkType: "url", url: "https://grace.org/bulletin", text: "Bulletin" }];
    const p = previewHome(links, { shortcuts: ["L", "B"], hidden: [] });
    assert.deepEqual(p.shortcuts.map((l) => l.id), ["L", "B"]);
    assert.deepEqual(p.list.map((l) => l.id), ["W"]);
    assert.equal(p.give, true);
  });

  it("draws no shortcut row for one shortcut and lists that link instead", () => {
    const p = previewHome(grace, { shortcuts: ["L"], hidden: [] });
    assert.deepEqual(p.shortcuts, []);
    assert.deepEqual(p.list.map((l) => l.id), ["B", "L"]);
  });

  it("leaves switched-off links off Home", () => {
    const p = previewHome(grace, { shortcuts: [], hidden: ["B"] });
    assert.deepEqual(p.list.map((l) => l.id), ["L"]);
  });

  it("lists a folder's links under its name", () => {
    const links: HomeLink[] = [...grace, { id: "F", sort: 6, linkType: "folder", text: "Ministries" }, { id: "Y", parentId: "F", linkType: "url", url: "https://grace.org/youth", text: "Youth" }];
    const p = previewHome(links, { shortcuts: [], hidden: [] });
    assert.deepEqual(p.folders.map((g) => [g.folder.text, g.children.map((c) => c.text)]), [["Ministries", ["Youth"]]]);
    // Give, Calendar and Sermons fill the bar, so the folder stays on Home.
    assert.deepEqual(p.bar.map((t) => t.label), ["Give", "Calendar", "Sermons"]);
  });
});

describe("saving", () => {
  it("reads and writes the setting", () => {
    assert.deepEqual(parseLayout(serializeLayout({ shortcuts: ["A", "B", "C", "D", "E"], hidden: ["F"] })), { shortcuts: ["A", "B", "C", "D"], hidden: ["F"] });
    assert.equal(parseLayout("nope"), null);
    assert.equal(parseLayout(""), null);
  });

  it("sends every top-level link in its new place when the order changes, so old and new numbers never mix", () => {
    const after = move(grace.map((l) => (l.id === "L" ? { ...l, text: "Watch live" } : l)), 0, 1);
    const changed = changedLinks(grace, [...after, { tempId: "new1", linkType: "url", url: "https://x.org", text: "X" }]);
    assert.deepEqual(changed.map((l) => [l.id || l.tempId, l.sort, l.text]), [["B", 1, "Bible"], ["S", 2, "Sermons"], ["L", 3, "Watch live"], ["G", 4, "Give"], ["V", 5, "Verse of the Day"], ["new1", 6, "X"]]);
    assert.equal(countChanges(grace, [...after, { tempId: "new1", linkType: "url", url: "https://x.org", text: "X" }]), 4); // B and S swapped, L renamed, X new
  });

  it("sends only a renamed link when the order is the same, whatever numbers the server used", () => {
    const fromServer = grace.map((l, i) => ({ ...l, sort: i })); // the server numbers from 0 after a save
    const renamed = fromServer.map((l) => (l.id === "B" ? { ...l, text: "Scripture" } : l));
    assert.deepEqual(changedLinks(fromServer, renamed).map((l) => [l.id, l.sort, l.text]), [["B", 1, "Scripture"]]);
    assert.deepEqual(changedLinks(fromServer, fromServer), []);
    assert.equal(countChanges(fromServer, renamed), 1);
    assert.equal(countChanges(fromServer, fromServer), 0);
  });

  it("moves within the list only", () => {
    assert.deepEqual(move([1, 2, 3], 0, -1), [1, 2, 3]);
    assert.deepEqual(move([1, 2, 3], 2, 1), [1, 2, 3]);
    assert.deepEqual(move([1, 2, 3], 1, 1), [1, 3, 2]);
  });
});

describe("words for staff", () => {
  it("says what a link opens", () => {
    assert.equal(kindOf({ linkType: "url", url: "https://grace.org/bulletin/" }), "Web page · grace.org/bulletin");
    assert.equal(kindOf({ linkType: "stream" }), "Live stream");
    assert.equal(kindOf({ linkType: "mystery" }), "Screen");
  });

  it("only takes full web addresses", () => {
    assert.equal(isWebAddress("https://grace.org/youth"), true);
    assert.equal(isWebAddress("grace.org"), false);
    assert.equal(isWebAddress("https://nothing"), false);
  });
});
