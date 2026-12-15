// GENERATED from templates/site in the Flock & Fund repo by sync.mjs. Do not edit here.
// Flock & Fund: the Cornerstone website template (Figma page 160:29, ids under `siteTemplate` in design/figma-state.json).
// One source file, copied as-is into the staff app (creates the pages) and the member site (live preview) by
// `node templates/site/sync.mjs`. Edit it here, never in the copies. No imports, so both apps can use it.
//
// Every page is made of the builder's own blocks (rows, text, buttons, boxes, photos), so a church can change
// any word or photo afterwards. The look comes from the `ffc-` style classes on sections and blocks; the member
// site ships those styles (B1App src/templates/cornerstoneCss.ts). Words in {braces} are filled in from the
// church's record when the pages are made: {churchName}, {city}, {address}, {phone}, {email}, {year}.

export interface CsElement {
  elementType: string;
  answers?: Record<string, unknown>;
  styles?: { all?: Record<string, string>; desktop?: Record<string, string>; mobile?: Record<string, string> };
  elements?: CsElement[];
}

export interface CsSection {
  section: { background: string; textColor: string; headingColor?: string; linkColor?: string; answers?: Record<string, unknown> };
  elements: CsElement[];
}

export interface CsPage {
  key: string;
  title: string;
  url: string;
  nav: string;
  navIcon: string;
  sections?: CsSection[]; // none: a menu link to one of the site's built-in pages (sermons)
}

export const CORNERSTONE_KEY = "cornerstone";
// Photos ship with the member site (B1App public/templates/cornerstone). {photos} becomes the church site's address
// when pages are made, so the staff editor shows them too.
export const CORNERSTONE_PHOTOS = "/templates/cornerstone/";
const P = "{photos}";

export const cornerstoneTheme = {
  // `template` turns on the Cornerstone header, footer and fonts in the member site (Theme.tsx).
  palette: { template: CORNERSTONE_KEY, light: "#ffffff", lightAccent: "#e8f2ea", accent: "#2d5e3a", darkAccent: "#1b3a28", dark: "#0f241c", primary: "#2d5e3a", secondary: "#c9a227", radius: { sm: "6px", md: "8px", lg: "16px", xl: "24px" } },
  fonts: { heading: "Cormorant Garamond", body: "Outfit" }
};

// ---- building blocks ----

const NAVY_FADE = "linear-gradient(90deg, rgba(12,26,36,.94) 0%, rgba(12,26,36,.72) 45%, rgba(12,26,36,.38) 100%)";

const cols = (sizes: number[], children: CsElement[][], mobileSizes: number[] = sizes.map(() => 12)): CsElement => ({
  elementType: "row",
  answers: { columns: sizes.join(","), mobileSizes: mobileSizes.join(",") },
  elements: sizes.map((size, i) => ({ elementType: "column", answers: { size, mobileSize: mobileSizes[i] }, elements: children[i] || [] }))
});

const text = (html: string, cssClass = "", textAlignment = "left"): CsElement => ({ elementType: "text", answers: { text: html, textAlignment, ...(cssClass ? { cssClass } : {}) } });

// Kicker (small tracked capitals), heading, optional lede.
const head = (kicker: string, heading: string, lede = "", center = false, level = "h2"): CsElement =>
  text(`<p>${kicker}</p><${level}>${heading}</${level}>${lede ? `<p>${lede}</p>` : ""}`, "ffc-head" + (center ? " ffc-center" : ""), center ? "center" : "left");

// One or two buttons. The first is filled, the second outlined; `tone` picks the colours.
const buttons = (tone: "gold" | "green" | "leaf" | "light", first: [string, string], second?: [string, string], align: "left" | "center" = "left"): CsElement => ({
  elementType: "buttonLink",
  answers: {
    cssClass: "ffc-btns ffc-btns-" + tone,
    buttonLinkText: first[0],
    buttonLinkUrl: first[1],
    buttonLinkVariant: "contained",
    buttonLinkColor: "primary",
    buttonLinkAlign: align,
    external: "false",
    fullWidth: "false",
    ...(second ? { button2Text: second[0], button2Url: second[1], button2Variant: "outlined" } : {})
  }
});

const photo = (file: string, alt: string): CsElement => ({ elementType: "image", answers: { photo: P + file, photoAlt: alt, cssClass: "ffc-photo", noResize: "true" } });

const box = (cssClass: string, elements: CsElement[], background = "#ffffff", textColor = "var(--dark)", headingColor = "var(--darkAccent)"): CsElement => ({
  elementType: "box",
  answers: { cssClass, background, textColor, ...(headingColor ? { headingColor } : {}) },
  elements
});

const icon = (iconName: string, title: string, html: string, cssClass = "ffc-icon"): CsElement => ({
  elementType: "iconFeature",
  answers: { icon: iconName, iconColor: "#2d5e3a", iconSize: "small", title, description: html, textAlignment: "left", cssClass }
});

const section = (cssClass: string, elements: CsElement[], background = "#ffffff", textColor = "dark", extra: Record<string, unknown> = {}): CsSection => ({
  section: { background, textColor, answers: { cssClass, ...extra } },
  elements
});

// Photo hero at the top of every inner page.
const pageHero = (file: string, kicker: string, title: string, lede: string): CsSection =>
  section("ffc-hero ffc-pagehero", [cols([8, 4], [[text(`<p>${kicker}</p><h1>${title}</h1><p>${lede}</p>`, "ffc-hero-text")], []])], P + file, "light", { overlayColor: NAVY_FADE, backgroundOpacity: "1", focalPoint: "center" });

// The forest-green band at the end of every page.
const connectBand: CsSection = section("ffc-connect", [
  cols([7, 5], [
    [text("<p>Your next step starts here.</p><p>Whether you're exploring faith, looking for a church home or ready to serve, we'd love to walk with you.</p>", "ffc-connect-text")],
    [buttons("leaf", ["Plan your visit", "/visit"], ["Contact us", "/contact"])]
  ])
], "#1b3a28", "light");

const verse = (quote: string, ref: string, background = "#f4f7f4"): CsSection =>
  section("ffc-verse", [text(`<p>“${quote}”</p><p>${ref}</p>`, "ffc-verse-text", "center")], background);

const directions: CsElement = {
  elementType: "buttonLink",
  answers: { cssClass: "ffc-btns ffc-btns-green", buttonLinkText: "Get directions", buttonLinkUrl: "https://www.google.com/maps/search/?api=1&query={addressQuery}", buttonLinkVariant: "contained", buttonLinkColor: "primary", buttonLinkAlign: "left", external: "true", fullWidth: "false" }
};

// Social media. The Facebook feed is Facebook's own page plugin, so new posts appear by themselves; sermons come
// from the YouTube auto-import (Api SermonAutoImportJob) and show in the sermons blocks. An element whose
// answers say ffcRequires: "facebook" is swapped for its ffcFallback (or dropped) when the church gave no link.
const socialIcons = (color: string, cssClass = "ffc-social"): CsElement => ({ elementType: "socialIcons", answers: { facebook: "{facebook}", youtube: "{youtube}", iconStyle: "outlined", color, size: "medium", cssClass } });

const facebookFeed = (fallback: CsElement): CsElement => ({
  elementType: "iframe",
  answers: {
    iframeSrc: "https://www.facebook.com/plugins/page.php?href={facebookQuery}&tabs=timeline&width=500&height=640&small_header=true&adapt_container_width=true&hide_cover=false&show_facepile=false",
    iframeHeight: "640",
    cssClass: "ffc-fbfeed",
    ffcRequires: "facebook",
    ffcFallback: fallback
  }
});

const serviceCard = box("ffc-card ffc-times", [text("<p>Service times</p><h3>Sundays</h3><p><strong>Worship</strong> 10:00 AM</p><p><strong>Kids &amp; youth</strong> During the service</p><p><strong>Prayer</strong> 9:30 AM</p><p><strong>Wednesdays</strong> 7:00 PM, Bible study</p>", "ffc-times-text")]);

// ---- pages ----

const home: CsPage = {
  key: "home",
  title: "Home",
  url: "/",
  nav: "Home",
  navIcon: "home",
  sections: [
    section("ffc-hero ffc-hero-home", [
      cols([8, 4], [
        [
          text("<p>Welcome to</p><h1>{churchName}</h1><p>Worship · Grow · Serve</p><p>A warm, Bible-centred church family in {city}. Come as you are.</p>", "ffc-hero-text"),
          buttons("gold", ["Plan your visit", "/visit"], ["Watch online", "/sermons"])
        ], []
      ])
    ], P + "building.jpg", "light", { overlayColor: NAVY_FADE, backgroundOpacity: "1", focalPoint: "center" }),
    section("ffc-infobar", [
      cols([3, 3, 3, 3], [
        [icon("schedule", "Sunday worship", "<p>10:00 AM</p>")],
        [icon("place", "Find us", "<p>{address}</p>")],
        [icon("call", "Call us", "<p>{phone}</p>")],
        [icon("smart_display", "Watch", "<p><a href=\"/sermons\">Sermons online</a></p>")]
      ], [6, 6, 6, 6])
    ]),
    section("ffc-band", [
      head("Our heart", "Worship. Grow. Serve.", "Three simple things shape everything we do together.", true),
      cols([4, 4, 4], [
        [box("ffc-pillar", [photo("worship.jpg", "People worshipping together"), text("<p>Worship</p><h3>Meet with God</h3><p>Sundays are joyful, simple and centred on Jesus.</p>", "ffc-pillar-text")], "#0c1a24", "#ffffff", "")],
        [box("ffc-pillar", [photo("group.jpg", "A small group around a table"), text("<p>Grow</p><h3>Go deeper</h3><p>Small groups and classes for every stage of life.</p>", "ffc-pillar-text")], "#0c1a24", "#ffffff", "")],
        [box("ffc-pillar", [photo("serving.jpg", "Volunteers serving a meal"), text("<p>Serve</p><h3>Love our neighbours</h3><p>Use your gifts to care for {city} and beyond.</p>", "ffc-pillar-text")], "#0c1a24", "#ffffff", "")]
      ])
    ], "#f4f7f4"),
    section("ffc-split", [
      cols([6, 6], [
        [head("This Sunday", "There's a place for you here", "Come a few minutes early for coffee. Our friendly team will help you find your way and get your kids checked in."), buttons("green", ["Plan your visit", "/visit"])],
        [serviceCard]
      ])
    ], "#ffffff"),
    section("ffc-band", [
      head("Latest messages", "Hear the Word", "Missed a Sunday? Catch up on recent sermons any time.", true),
      { elementType: "sermons", answers: { itemCount: "3", layout: "grid", showDates: "true", showTitles: "true", cssClass: "ffc-sermons" } },
      buttons("green", ["All sermons", "/sermons"], undefined, "center")
    ], "#f4f7f4"),
    section("ffc-band", [
      head("Every week", "Find your rhythm", "", true),
      cols([4, 4, 4], [
        [box("ffc-card ffc-event", [photo("preaching.jpg", "Sunday worship"), text("<p>Sundays · 10:00 AM</p><h3>Sunday worship</h3><p>Songs, prayer and teaching from the Bible, with kids' classes during the service.</p>")])],
        [box("ffc-card ffc-event", [photo("bible.jpg", "An open Bible"), text("<p>Wednesdays · 7:00 PM</p><h3>Bible study</h3><p>Open the Scriptures together and pray for one another.</p>")])],
        [box("ffc-card ffc-event", [photo("group.jpg", "Friends talking"), text("<p>Through the week</p><h3>Small groups</h3><p>Meet in homes around {city} to share life and grow in faith.</p>")])]
      ])
    ]),
    section("ffc-follow", [
      cols([5, 7], [
        [
          head("Follow along", "Stay connected", "See what's happening this week on Facebook, and catch every Sunday message on YouTube."),
          socialIcons("#2d5e3a"),
          buttons("green", ["Watch sermons", "/sermons"])
        ],
        [facebookFeed(photo("worship.jpg", "Our church family worshipping"))]
      ])
    ], "#ffffff"),
    connectBand
  ]
};

const about: CsPage = {
  key: "about",
  title: "About",
  url: "/about",
  nav: "About",
  navIcon: "info",
  sections: [
    pageHero("worship.jpg", "About us", "Who we are", "A family of ordinary people following an extraordinary Saviour."),
    verse("Let us not give up meeting together, but encourage one another.", "Hebrews 10:25"),
    section("ffc-split", [
      cols([6, 6], [
        [photo("group.jpg", "Friends from church sharing a meal")],
        [head("Our story", "Rooted in {city}", "We started as a handful of families meeting in a living room. Today we're a growing church that still feels like home, where people are known by name and every generation has a place.")]
      ])
    ], "#ffffff"),
    section("ffc-split ffc-split-flip", [
      cols([6, 6], [
        [head("What we believe", "Centred on Jesus", "We believe the Bible is God's Word, that Jesus died and rose again so we can be made new, and that the Holy Spirit is at work in us today. Everything else flows from that.")],
        [photo("bible.jpg", "An open Bible with coffee")]
      ], [12, 12])
    ], "#f4f7f4"),
    section("ffc-steps", [
      head("Your next steps", "Find your place", "", true),
      cols([3, 3, 3, 3], [
        [text("<p>01</p><h3>Visit</h3><p>Join us on a Sunday. No pressure, just a warm welcome.</p>", "ffc-step")],
        [text("<p>02</p><h3>Connect</h3><p>Grab a coffee after the service and meet the pastor.</p>", "ffc-step")],
        [text("<p>03</p><h3>Grow</h3><p>Find a small group or class that fits your week.</p>", "ffc-step")],
        [text("<p>04</p><h3>Serve</h3><p>Use your gifts on a team that makes Sundays happen.</p>", "ffc-step")]
      ], [6, 6, 6, 6])
    ], "#e8f2ea"),
    section("ffc-band", [
      head("Leadership", "Meet our pastors", "", true),
      cols([6, 6], [
        [box("ffc-card ffc-leader", [photo("preaching.jpg", "Our lead pastor"), text("<h3>Pastor's name</h3><p>Lead pastor</p><p>A short note about your pastor: how long they've served here and what they love about this church.</p>")])],
        [box("ffc-card ffc-leader", [photo("serving.jpg", "Our associate pastor"), text("<h3>Pastor's name</h3><p>Associate pastor</p><p>A short note about this leader and the ministries they look after.</p>")])]
      ])
    ]),
    connectBand
  ]
};

const visit: CsPage = {
  key: "visit",
  title: "Plan a visit",
  url: "/visit",
  nav: "Plan a visit",
  navIcon: "location_on",
  sections: [
    pageHero("building.jpg", "Plan a visit", "We saved you a seat", "Here's everything you need to know before your first Sunday."),
    section("ffc-band", [
      head("What to expect", "Your first Sunday", "", true),
      cols([6, 6], [
        [
          icon("coffee", "A warm welcome", "<p>Our greeters will meet you at the door. Grab a coffee and make yourself at home.</p>", "ffc-icon ffc-card"),
          icon("music_note", "About an hour", "<p>Worship songs, prayer and a message from the Bible that connects with everyday life.</p>", "ffc-icon ffc-card")
        ],
        [
          icon("child_care", "Kids are welcome", "<p>Safe, fun classes for babies to pre-teens, with a simple check-in when you arrive.</p>", "ffc-icon ffc-card"),
          icon("checkroom", "Come as you are", "<p>Jeans or your Sunday best: wear whatever you're comfortable in.</p>", "ffc-icon ffc-card")
        ]
      ])
    ]),
    section("ffc-split", [
      cols([5, 7], [
        [serviceCard],
        [
          head("Find us", "{address}", "Free parking is right by the main entrance. Look for the welcome signs."),
          directions
        ]
      ])
    ], "#f4f7f4"),
    section("ffc-band ffc-faq", [
      head("Questions", "Good to know", "", true),
      box("ffc-card ffc-faq-card", [
        { elementType: "faq", answers: { headingType: "h6", title: "Where do I park?", description: "<p>Our parking lot is free. A few spaces near the door are kept for guests and families with small children.</p>", iconColor: "#2d5e3a" } },
        { elementType: "faq", answers: { headingType: "h6", title: "What about my kids?", description: "<p>Children are welcome in the service, and we have classes for every age. Our team will help you check them in.</p>", iconColor: "#2d5e3a" } },
        { elementType: "faq", answers: { headingType: "h6", title: "How long is the service?", description: "<p>About an hour and fifteen minutes, and there's coffee afterwards.</p>", iconColor: "#2d5e3a" } },
        { elementType: "faq", answers: { headingType: "h6", title: "Can I watch online first?", description: "<p>Of course. Our recent sermons are on the <a href=\"/sermons\">Sermons</a> page.</p>", iconColor: "#2d5e3a" } }
      ])
    ]),
    connectBand
  ]
};

const ministry = (file: string, kicker: string, title: string, body: string): CsElement =>
  box("ffc-card ffc-hcard", [cols([5, 7], [[photo(file, title)], [text(`<p>${kicker}</p><h3>${title}</h3><p>${body}</p>`), buttons("green", ["Get involved", "/contact"])]])]);

const ministries: CsPage = {
  key: "ministries",
  title: "Ministries",
  url: "/ministries",
  nav: "Ministries",
  navIcon: "groups",
  sections: [
    pageHero("group.jpg", "Ministries", "Grow together", "There's a place for every age and every stage of life."),
    section("ffc-band", [
      head("Get connected", "Something for everyone", "", true),
      ministry("worship.jpg", "Sundays", "Worship team", "Singers, musicians and tech volunteers who help us worship together each week."),
      ministry("group.jpg", "Through the week", "Small groups", "Meet in homes around {city} to study the Bible, pray and share life."),
      ministry("bible.jpg", "Ages 0 to 12", "Kids", "Safe, fun and Bible-centred classes during the Sunday service."),
      ministry("serving.jpg", "Every month", "Outreach", "Serve meals, visit neighbours and support families in our community.")
    ], "#f4f7f4"),
    section("ffc-band", [
      head("Serve with us", "Use your gifts", "Every team has room for one more. Tell us what you love to do and we'll help you find your place.", true),
      buttons("green", ["Talk to us", "/contact"], ["Plan a visit", "/visit"], "center")
    ]),
    connectBand
  ]
};

const events: CsPage = {
  key: "events",
  title: "Events",
  url: "/events",
  nav: "Events",
  navIcon: "event",
  sections: [
    pageHero("serving.jpg", "Events", "What's coming up", "Gather, grow and serve together through the year."),
    section("ffc-band", [
      head("Every week", "Our weekly rhythm", "", true),
      cols([4, 4, 4], [
        [box("ffc-card ffc-event", [photo("preaching.jpg", "Sunday worship"), text("<p>Sundays · 10:00 AM</p><h3>Sunday worship</h3><p>Worship, prayer and teaching for the whole family.</p>")])],
        [box("ffc-card ffc-event", [photo("bible.jpg", "Bible study"), text("<p>Wednesdays · 7:00 PM</p><h3>Bible study</h3><p>Dig into the Scriptures and pray together.</p>")])],
        [box("ffc-card ffc-event", [photo("group.jpg", "Small groups"), text("<p>Through the week</p><h3>Small groups</h3><p>Groups meet across {city}. Ask us which one fits you.</p>")])]
      ])
    ], "#e8f2ea"),
    section("ffc-split", [
      cols([7, 5], [
        [head("Special events", "Join us for something special", "Retreats, celebrations, serve days and seasonal services. Members see every event, and can sign up, in our church app.")],
        [buttons("green", ["Open the church app", "/mobile"], ["Ask a question", "/contact"])]
      ])
    ]),
    connectBand
  ]
};

const give: CsPage = {
  key: "give",
  title: "Give",
  url: "/give",
  nav: "Give",
  navIcon: "favorite",
  sections: [
    pageHero("serving.jpg", "Give", "Generosity changes lives", "Your giving helps us worship, serve our neighbours and share the hope of Jesus."),
    section("ffc-split", [
      cols([6, 6], [
        [
          head("Why we give", "Joyful, not obligated", "We give because God first gave to us. Every gift supports Sunday worship, kids and youth, care for families in need and outreach across {city}."),
          text("<p>Worship · Kids &amp; youth · Outreach · Care</p>", "ffc-chips")
        ],
        [photo("worship.jpg", "Our church family worshipping")]
      ])
    ]),
    section("ffc-giveband", [
      cols([7, 5], [
        [text("<p>Give online</p><p>Safe, simple and quick. Give once or set up a regular gift.</p>", "ffc-connect-text")],
        [buttons("gold", ["Give now", "/donate"])]
      ])
    ], "#1b3a28", "light"),
    section("ffc-band", [
      head("Other ways", "More ways to give", "", true),
      cols([3, 3, 3, 3], [
        [icon("church", "In person", "<p>Use the giving box during any Sunday service.</p>", "ffc-icon ffc-card")],
        [icon("mail", "By mail", "<p>Send a check to {address}.</p>", "ffc-icon ffc-card")],
        [icon("autorenew", "Regular giving", "<p>Set up a weekly or monthly gift online.</p>", "ffc-icon ffc-card")],
        [icon("help", "Questions", "<p>{phone}</p><p>Just ask: our church office will gladly help.</p>", "ffc-icon ffc-card")]
      ], [6, 6, 6, 6])
    ], "#f4f7f4"),
    verse("Each of you should give what you have decided in your heart to give.", "2 Corinthians 9:7", "#ffffff"),
    connectBand
  ]
};

const sermons: CsPage = { key: "sermons", title: "Sermons", url: "/sermons", nav: "Sermons", navIcon: "play_circle" };

const contact: CsPage = {
  key: "contact",
  title: "Contact",
  url: "/contact",
  nav: "Contact",
  navIcon: "mail",
  sections: [
    pageHero("bible.jpg", "Contact", "We'd love to hear from you", "Questions, prayer requests or just saying hello: reach out any time."),
    section("ffc-split", [
      cols([5, 7], [
        [box("ffc-card ffc-times", [text("<p>Church office</p><h3>Get in touch</h3><p><strong>Phone</strong> {phone}</p><p><strong>Email</strong> {email}</p><p><strong>Address</strong> {address}</p><p><strong>Office hours</strong> Tue to Thu, 9 AM to 3 PM</p>", "ffc-times-text")])],
        [photo("building.jpg", "Our church building"), directions]
      ])
    ], "#f4f7f4"),
    connectBand
  ]
};

export const cornerstonePages: CsPage[] = [
  home, about, visit, ministries, events, sermons, give, contact
];

// The site-wide footer (a footer block in the builder).
export const cornerstoneFooter: CsSection[] = [
  section("ffc-footer", [
    cols([4, 3, 2, 3], [
      [text("<h3>{churchName}</h3><p>A church family in {city} that loves God, loves people and serves our neighbours.</p>"), socialIcons("#ffffff", "ffc-social ffc-social-footer")],
      [text("<p>Explore</p><p><a href=\"/about\">About</a><br><a href=\"/visit\">Plan a visit</a><br><a href=\"/ministries\">Ministries</a><br><a href=\"/events\">Events</a><br><a href=\"/sermons\">Sermons</a><br><a href=\"/give\">Give</a></p>")],
      [text("<p>Gather</p><p>Sundays 10:00 AM<br>Wednesdays 7:00 PM</p>")],
      [text("<p>Visit</p><p>{address}<br>{phone}<br>{email}</p>")]
    ], [12, 6, 6, 12]),
    text("<p>© {year} {churchName}</p>", "ffc-copyright", "center")
  ], "#0f241c", "light")
];

export interface CsChurchFacts { churchName?: string; city?: string; address?: string; phone?: string; email?: string; photos?: string; facebook?: string; youtube?: string }

// A Facebook page address, or "" when it isn't one (only facebook.com pages can go in the feed).
export const cleanFacebookUrl = (input?: string): string => {
  const v = (input || "").trim().replace(/^http:\/\//i, "https://");
  const withScheme = /^https:\/\//i.test(v) ? v : v ? "https://" + v : "";
  const m = withScheme.match(/^https:\/\/(?:www\.|m\.|web\.)?(?:facebook|fb)\.com\/([A-Za-z0-9.\-_/?=&%]+)$/i);
  return m ? "https://www.facebook.com/" + m[1].replace(/\/+$/, "") : "";
};

// A YouTube channel link from a link, @handle or channel id, or "" when it isn't one.
export const cleanYoutubeUrl = (input?: string): string => {
  const v = (input || "").trim();
  if (/^@[A-Za-z0-9._-]{3,}$/.test(v)) return "https://www.youtube.com/" + v;
  if (/^UC[A-Za-z0-9_-]{22}$/.test(v)) return "https://www.youtube.com/channel/" + v;
  const m = v.replace(/^http:\/\//i, "https://").replace(/^(?!https:\/\/)/, "https://").match(/^https:\/\/(?:www\.|m\.)?youtube\.com\/(@[A-Za-z0-9._-]+|channel\/UC[A-Za-z0-9_-]{22}|c\/[A-Za-z0-9._-]+|user\/[A-Za-z0-9._-]+)\/?$/i);
  return m ? "https://www.youtube.com/" + m[1] : "";
};

// Swaps or drops the parts that need a link the church hasn't given (see facebookFeed).
export const pruneCornerstone = <T>(value: T, facts: CsChurchFacts, placeholder?: (needs: string) => CsElement | null): T => {
  const has = (k: string) => (k === "facebook" ? !!cleanFacebookUrl(facts.facebook) : true);
  const walk = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(walk).filter((x) => x !== undefined);
    if (!v || typeof v !== "object") return v;
    const o = v as { answers?: Record<string, unknown> } & Record<string, unknown>;
    const needs = o.answers?.ffcRequires as string | undefined;
    if (needs && !has(needs)) {
      const swap = placeholder ? placeholder(needs) : (o.answers?.ffcFallback as CsElement | undefined) || null;
      return swap ? walk(swap) : undefined;
    }
    const out: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(o)) {
      if (k === "answers" && x && typeof x === "object") {
        const a = { ...(x as Record<string, unknown>) }; delete a.ffcRequires; delete a.ffcFallback; out[k] = walk(a);
      } else out[k] = walk(x);
    }
    return out;
  };
  return walk(value) as T;
};

// Fills {churchName} and the rest in every word of a section, with sensible stand-ins when the church record is empty.
export const fillCornerstone = <T>(value: T, facts: CsChurchFacts): T => {
  const words: Record<string, string> = {
    churchName: facts.churchName || "Our church",
    city: facts.city || "our town",
    address: facts.address || "Our church building",
    phone: facts.phone || "Call the church office",
    email: facts.email || "Email the church office",
    year: String(new Date().getFullYear()),
    photos: (facts.photos || CORNERSTONE_PHOTOS).replace(/\/?$/, "/"),
    addressQuery: encodeURIComponent(facts.address || facts.churchName || ""),
    facebook: cleanFacebookUrl(facts.facebook),
    facebookQuery: encodeURIComponent(cleanFacebookUrl(facts.facebook)),
    youtube: cleanYoutubeUrl(facts.youtube)
  };
  const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  return JSON.parse(JSON.stringify(value).replace(/\{(churchName|city|address|phone|email|year|photos|addressQuery|facebook|facebookQuery|youtube)\}/g, (_m, k: string) => JSON.stringify(esc(words[k])).slice(1, -1)));
};

// ---- live preview (member site, before anything is saved) ----

export const CORNERSTONE_PREVIEW_BASE = "/site-preview/cornerstone";

// Sermons is the site's built-in page on a real site; the preview shows a stand-in so visitors stay in the preview.
const previewSermons: CsSection[] = [
  pageHero("preaching.jpg", "Sermons", "Hear the Word", "Catch up on recent messages any time, anywhere."),
  section("ffc-band", [
    head("Recent messages", "Latest sermons", "", true),
    { elementType: "sermons", answers: { itemCount: "6", layout: "grid", showDates: "true", showTitles: "true", cssClass: "ffc-sermons" } }
  ], "#f4f7f4"),
  connectBand
];

export interface CsPreviewElement { id: string; elementType: string; sort: number; answers: Record<string, unknown>; elements?: CsPreviewElement[] }
export interface CsPreviewSection { id: string; zone: string; sort: number; background: string; textColor: string; answers: Record<string, unknown>; elements: CsPreviewElement[] }
export interface CsPreview { key: string; title: string; url: string; sections: CsPreviewSection[]; nav: { id: string; text: string; url: string; sort: number }[] }

export const cornerstonePreviewUrl = (url: string, base = CORNERSTONE_PREVIEW_BASE) => base + (url === "/" ? "" : url);

const toPreviewElement = (e: CsElement, id: string, sort: number): CsPreviewElement => ({
  id,
  elementType: e.elementType,
  sort,
  answers: { ...(e.answers || {}) },
  ...(e.elements ? { elements: e.elements.map((c, i) => toPreviewElement(c, id + "-" + (i + 1), i + 1)) } : {})
});

const toPreviewSection = (s: CsSection, id: string, zone: string, sort: number): CsPreviewSection => ({
  id,
  zone,
  sort,
  background: s.section.background,
  textColor: s.section.textColor,
  answers: { ...(s.section.answers || {}) },
  elements: s.elements.map((e, i) => toPreviewElement(e, id + "-" + (i + 1), i + 1))
});

// One page of the template as the member site renders it, filled with the church's details. Links between
// template pages point at the preview; anything else (the church's giving page, the app) is left alone.
// The church's own social links travel along in the preview's address, so every page keeps them.
export const cornerstonePreviewQuery = (facts: CsChurchFacts): string => {
  const q: string[] = [];
  const fb = cleanFacebookUrl(facts.facebook); const yt = cleanYoutubeUrl(facts.youtube);
  if (fb) q.push("facebook=" + encodeURIComponent(fb));
  if (yt) q.push("youtube=" + encodeURIComponent(yt));
  return q.length ? "?" + q.join("&") : "";
};

export const buildCornerstonePreview = (pageKey: string | undefined, facts: CsChurchFacts, base = CORNERSTONE_PREVIEW_BASE): CsPreview | null => {
  const query = cornerstonePreviewQuery(facts);
  const page = cornerstonePages.find(p => p.key === (pageKey || "home"));
  if (!page) return null;
  const urls = cornerstonePages.map(p => p.url);
  const feedPlaceholder = (): CsElement => box("ffc-card ffc-fbplaceholder", [text("<p>Facebook</p><h3>Your latest posts show here</h3><p>Add your church's Facebook page when you use this template, and new posts appear on your website by themselves.</p>")]);
  // Swap the parts that need a missing link first, so every block, stand-ins included, gets an id.
  const main = pruneCornerstone(page.sections || previewSermons, facts, feedPlaceholder);
  const footer = pruneCornerstone(cornerstoneFooter, facts, feedPlaceholder);
  const sections = [
    ...main.map((s, i) => toPreviewSection(s, `ffc-${page.key}-${i + 1}`, "main", i + 1)),
    ...footer.map((s, i) => toPreviewSection(s, `ffc-footer-${i + 1}`, "siteFooter", i + 1))
  ];
  const retarget = (url: string) => (urls.includes(url) ? cornerstonePreviewUrl(url, base) + query : url);
  const linked = JSON.parse(JSON.stringify(sections)
    .replace(/"(buttonLinkUrl|button2Url)":"(\/[a-z]*)"/g, (_m, k: string, u: string) => `"${k}":"${retarget(u)}"`)
    .replace(/href=\\"(\/[a-z]*)\\"/g, (_m, u: string) => `href=\\"${retarget(u)}\\"`));
  return {
    key: page.key,
    title: page.title,
    url: page.url,
    sections: fillCornerstone(linked, facts),
    nav: cornerstonePages.map((p, i) => ({ id: "ffc-nav-" + p.key, text: p.nav, url: cornerstonePreviewUrl(p.url, base) + query, sort: i + 1 }))
  };
};
