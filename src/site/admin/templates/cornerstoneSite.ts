import { ApiHelper } from "@churchapps/apphelper";
import type { BlockInterface, LinkInterface } from "@churchapps/helpers";
import type { GlobalStyleInterface } from "../../../helpers";
import { EnvironmentHelper } from "../../../helpers/EnvironmentHelper";
import { clearSiteCache } from "../../siteCache";
import { buildTemplateSection, type SectionContentDef } from "./sectionTemplates";
import { cleanYoutubeUrl, cornerstoneFooter, cornerstonePages, CORNERSTONE_KEY, CORNERSTONE_PREVIEW_BASE, cornerstonePreviewQuery, cornerstoneTheme, fillCornerstone, pruneCornerstone, type CsChurchFacts, type CsPage, type CsSection } from "./cornerstone";

// Flock & Fund: makes the Cornerstone website (Figma page 160:29) for the church. Pages, menu links and the footer
// are only ever added: a page or menu link the church already has is left alone, and so is a footer it set up.

export interface CornerstoneExisting {
  pages: { id?: string; url?: string }[];
  links: LinkInterface[];
  style: GlobalStyleInterface | null;
}

export interface CornerstoneResult {
  firstPageId: string | null;
  created: string[];
  skipped: string[];
  footer: "added" | "kept";
  colours: "template" | "kept";
  youtube: "on" | "not-asked" | "failed";
  youtubeError?: string;
}

/** The church's public site, e.g. https://grace.flockandfund.com (http://grace.localhost:3301 on a dev machine). */
export const churchSiteOrigin = (subDomain?: string): string => {
  if (!subDomain) return "";
  const url = EnvironmentHelper.B1Url || "";
  const scheme = url.startsWith("http://") ? "http://" : "https://";
  const host = EnvironmentHelper.siteHost(subDomain);
  // A dev B1Url has no {subdomain}; churches are told apart by a subdomain of localhost there.
  if (!url.includes("{subdomain}") && /^localhost(:|$)/.test(host)) return scheme + subDomain + "." + host;
  return scheme + host;
};

export const cornerstonePreviewLink = (subDomain: string | undefined, facts: CsChurchFacts) => {
  const origin = churchSiteOrigin(subDomain);
  return origin ? origin + CORNERSTONE_PREVIEW_BASE + cornerstonePreviewQuery(facts) : "";
};

export const cornerstoneFacts = (church: { name?: string; address1?: string; city?: string; state?: string; zip?: string; subDomain?: string } | undefined, links: { facebook?: string; youtube?: string }): CsChurchFacts => {
  const place = [church?.city, [church?.state, church?.zip].filter(Boolean).join(" ")].filter(Boolean).join(", ");
  const origin = churchSiteOrigin(church?.subDomain);
  return {
    churchName: church?.name,
    city: church?.city,
    address: [church?.address1, place].filter(Boolean).join(", ") || undefined,
    photos: origin ? origin + "/templates/cornerstone/" : undefined,
    facebook: links.facebook,
    youtube: links.youtube
  };
};

const ready = (sections: CsSection[], facts: CsChurchFacts): SectionContentDef[] => fillCornerstone(pruneCornerstone(sections, facts), facts) as unknown as SectionContentDef[];

export const cornerstonePagesToMake = (existing: CornerstoneExisting) => cornerstonePages.filter((p) => p.sections && !existing.pages.some((e) => e.url === p.url));
export const cornerstonePagesKept = (existing: CornerstoneExisting) => cornerstonePages.filter((p) => p.sections && existing.pages.some((e) => e.url === p.url));

const linkExists = (existing: CornerstoneExisting, p: CsPage) =>
  existing.links.some((l) => l.url === p.url || (l.text || "").trim().toLowerCase() === p.nav.toLowerCase() || (p.key === "give" && l.url === "/donate"));

/** Merges the template's marker into the palette; a church's own colours stay unless it has none. */
export const cornerstoneStyle = (style: GlobalStyleInterface | null): { style: GlobalStyleInterface; colours: "template" | "kept" } => {
  const current = style || {};
  let palette: Record<string, unknown> | null;
  try { palette = current.palette ? JSON.parse(current.palette) : null; } catch { palette = null; }
  if (!palette) return { style: { ...current, palette: JSON.stringify(cornerstoneTheme.palette), fonts: JSON.stringify(cornerstoneTheme.fonts) }, colours: "template" };
  return { style: { ...current, palette: JSON.stringify({ ...palette, template: CORNERSTONE_KEY }) }, colours: "kept" };
};

export async function createCornerstoneSite(opts: { siteId: string; churchId: string; facts: CsChurchFacts; existing: CornerstoneExisting; onStatus: (pageTitle: string) => void }): Promise<CornerstoneResult> {
  const { siteId, churchId, facts, existing } = opts;
  const result: CornerstoneResult = { firstPageId: null, created: [], skipped: cornerstonePagesKept(existing).map((p) => p.title), footer: "kept", colours: "kept", youtube: "not-asked" };

  for (const page of cornerstonePagesToMake(existing)) {
    opts.onStatus(page.title);
    const saved = await ApiHelper.post("/pages", [{ churchId, siteId, title: page.title, url: page.url, layout: "headerFooter" }], "ContentApi");
    const pageId = saved[0].id;
    if (!result.firstPageId) result.firstPageId = pageId;
    let sort = 1;
    for (const def of ready(page.sections || [], facts)) {
      await ApiHelper.post("/sections/tree", { section: buildTemplateSection(def, { pageId, zone: "main", sort: sort++ }) }, "ContentApi");
    }
    result.created.push(page.title);
  }

  // Menu links for every template page the menu doesn't already have (Sermons is the site's own page).
  let navSort = existing.links.reduce((max, l) => Math.max(max, l.sort || 0), 0) + 1;
  for (const page of cornerstonePages) {
    if (linkExists(existing, page)) continue;
    await ApiHelper.post("/links", [{ churchId, siteId, category: "website", linkType: "url", linkData: "", icon: page.navIcon, text: page.nav, url: page.url, sort: navSort++ }], "ContentApi");
  }

  // The footer: only when the site has none with content yet.
  const blocks: BlockInterface[] = (await ApiHelper.get("/blocks/blockType/footerBlock" + (siteId ? "?siteId=" + siteId : ""), "ContentApi")) || [];
  let footer = siteId ? blocks.find((b) => (b.siteId || "") === siteId) : blocks[0];
  const footerTree = footer?.id ? await ApiHelper.get("/blocks/" + churchId + "/tree/" + footer.id, "ContentApi").catch((): null => null) : null;
  if (!footer || !(footerTree?.sections?.length)) {
    if (!footer) footer = (await ApiHelper.post("/blocks", [{ name: "Site footer", blockType: "footerBlock", siteId: siteId || undefined }], "ContentApi"))[0];
    let sort = 1;
    for (const def of ready(cornerstoneFooter, facts)) {
      await ApiHelper.post("/sections/tree", { section: buildTemplateSection(def, { blockId: footer!.id, zone: "block", sort: sort++ }) }, "ContentApi");
    }
    result.footer = "added";
  }

  // The look: the template's colours and fonts when the church has none yet, and the marker that switches on its styles.
  const { style, colours } = cornerstoneStyle(existing.style);
  if ((style.siteId || "") !== siteId) { delete style.id; style.siteId = siteId; }
  await ApiHelper.post("/globalStyles", [style], "ContentApi");
  result.colours = colours;
  clearSiteCache(); // the public site shows the new pages and look straight away

  // Sermons from YouTube, by the existing auto-import (Api SermonAutoImportJob).
  const channel = cleanYoutubeUrl(facts.youtube);
  if (channel) {
    try {
      const api = ApiHelper.getConfig("ContentApi");
      const res = await fetch((api?.url ?? "") + "/sermons/youtubeAutoImport", {
        method: "POST",
        headers: { Authorization: `Bearer ${api?.jwt ?? ""}`, "Content-Type": "application/json" },
        body: JSON.stringify({ channel, playlistId: "", enabled: true })
      });
      const data = await res.json().catch((): null => null);
      if (!res.ok) throw new Error(data?.error || "YouTube couldn't be connected.");
      result.youtube = "on";
    } catch (e) {
      result.youtube = "failed";
      result.youtubeError = e instanceof Error ? e.message : String(e);
    }
  }
  return result;
}
