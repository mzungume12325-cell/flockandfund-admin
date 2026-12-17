// Flock & Fund: sermon pictures saved as a path on the church website ("/images/playlists/easter.jpg", as the demo
// sermons and some imports have) only exist on the member site, so in this app they showed as a broken picture.
// Such a path is shown from the church's own site; a full address or a data: picture is used as it is.
export const sermonThumbnailSrc = (thumbnail: string | null | undefined, siteUrl: string): string => {
  const t = (thumbnail || "").trim();
  if (!t) return "";
  if (/^(https?:|data:|blob:)/i.test(t) || t.startsWith("//")) return t;
  if (t.startsWith("/") && siteUrl && !siteUrl.includes("{subdomain}")) return siteUrl.replace(/\/$/, "") + t;
  return t;
};

/** The picture shown when a sermon has none, or its picture cannot be loaded. */
export const NO_THUMBNAIL = "/images/no-image.png";
