import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { sermonThumbnailSrc } from "./thumbnailSrc.ts";

const SITE = "https://grace.flockandfund.com";

describe("sermonThumbnailSrc", () => {
  it("shows a website path from the church site", () => {
    assert.equal(sermonThumbnailSrc("/images/playlists/easter.jpg", SITE), SITE + "/images/playlists/easter.jpg");
    assert.equal(sermonThumbnailSrc("/images/a.jpg", SITE + "/"), SITE + "/images/a.jpg");
  });
  it("keeps full addresses and pasted pictures", () => {
    for (const u of ["https://i.ytimg.com/vi/x/hq.jpg", "http://x.org/a.png", "data:image/png;base64,AAA", "//cdn.x/a.png"]) assert.equal(sermonThumbnailSrc(u, SITE), u);
  });
  it("gives nothing for no picture, and leaves a path alone without a site", () => {
    assert.equal(sermonThumbnailSrc("", SITE), "");
    assert.equal(sermonThumbnailSrc(undefined, SITE), "");
    assert.equal(sermonThumbnailSrc("/images/a.jpg", ""), "/images/a.jpg");
    assert.equal(sermonThumbnailSrc("/images/a.jpg", "https://{subdomain}.flockandfund.com"), "/images/a.jpg");
  });
});
