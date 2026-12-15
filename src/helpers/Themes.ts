import { createTheme, type ThemeOptions, type PaletteMode, type Shadows } from "@mui/material";

declare module "@mui/material/styles" {
  interface Palette {
    InputBox: {
      headerText: string;
    };
  }
  interface PaletteOptions {
    InputBox?: {
      headerText?: string;
    };
  }
  interface TypeBackground {
    subtle: string;
  }
}

// Semantic tokens, exposed to page code as var(--b1-<kebab-name>). `soft` is the default; `classic` recreates the pre-redesign
// look (gradient page banner, shadowed cards, grey canvas); `custom` is Soft mixed from the church's B1 Mobile primary color,
// the same derivation B1App's MobileThemeProvider uses. Both modes of a theme share one key set.
export type ThemeId = "soft" | "classic" | "custom";
export const themeIds: ThemeId[] = ["soft", "classic", "custom"];

interface ThemeShape {
  radius: number;
  avatar: string;
  tick: string;
  tickGap: string;
  panel: string;
  control: string;
  shadow: string;
  dialog: string;
}

export const themeShape: Record<ThemeId, ThemeShape> = {
  soft: { radius: 10, avatar: "999px", tick: "0px", tickGap: "0px", panel: "16px", control: "10px", shadow: "rgba(26, 25, 23, 0.12)", dialog: "rgba(26, 25, 23, 0.2)" },
  classic: { radius: 6, avatar: "999px", tick: "0px", tickGap: "0px", panel: "8px", control: "6px", shadow: "rgba(0, 0, 0, 0.14)", dialog: "rgba(0, 0, 0, 0.24)" },
  custom: { radius: 10, avatar: "999px", tick: "0px", tickGap: "0px", panel: "16px", control: "10px", shadow: "rgba(16, 24, 40, 0.12)", dialog: "rgba(16, 24, 40, 0.2)" }
};

export const b1Tokens = {
  // Flock & Fund look (Figma "Staff app shell (redesign)" 115:2, theme mapping 127:1315): warm paper, navy, gold focus.
  // Same values as the --fhg-… tokens in src/accounting/accounting.css.
  soft: {
    light: {
      canvas: "#FBFAF8",
      surface: "#FFFFFF",
      sidebar: "#FFFFFF",
      header: "#213C66",
      headerHover: "#2B4C7E",
      onHeader: "#FFFFFF",
      headerMuted: "#C9D4E5",
      primary: "#2B4C7E",
      primaryHover: "#213C66",
      primaryPressed: "#1A3052",
      onPrimary: "#FFFFFF",
      selected: "#EEF2F8",
      onSelected: "#2B4C7E",
      hover: "#F6F4F0",
      text: "#1A1917",
      muted: "#6B675F",
      border: "#DCD8CF",
      controlBorder: "#A39E93",
      focus: "#C8922A",
      success: "#23633E",
      successBg: "#ECF7F0",
      warning: "#8C6417",
      warningBg: "#FBF1DC",
      danger: "#C0392B",
      dangerBg: "#FDEEEE",
      neutral: "#4A4741",
      neutralBg: "#ECE9E3",
      violet: "#5B3FA6",
      violetBg: "#EFEAF9",
      teal: "#0E6B6B",
      tealBg: "#E3F3F3",
      slate: "#F3F4F6",
      slateBg: "#4B5563",
      disabledBg: "#ECE9E3",
      disabledText: "#77736B",
      link: "#2B4C7E",
      accent: "#C8922A",
      onAccent: "#3E2C08",
      accentBg: "#FBF1DC",
      mark: "#8AA3C7",
      markEmpty: "#ECE9E3",
      wash: "#EEF2F8",
      tick: "transparent",
      avatar: "#2B4C7E",
      onAvatar: "#FFFFFF",
      chip: "#EEF2F8",
      onChip: "#2B4C7E",
      chipAlt: "#FBF1DC",
      onChipAlt: "#8C6417",
      eyebrow: "#2B4C7E",
      pillBg: "#EEF2F8",
      pillFg: "#2B4C7E",
      pillBorder: "transparent"
    },
    dark: {
      canvas: "#1A1917",
      surface: "#2A2926",
      sidebar: "#22211E",
      header: "#142540",
      headerHover: "#213C66",
      onHeader: "#FFFFFF",
      headerMuted: "#C9D4E5",
      primary: "#8AA3C7",
      primaryHover: "#A5BAD6",
      primaryPressed: "#BFCEE3",
      onPrimary: "#142540",
      selected: "#22314A",
      onSelected: "#CFDCEE",
      hover: "#33312D",
      text: "#FBFAF8",
      muted: "#B3AEA4",
      border: "#4A4741",
      controlBorder: "#7D786F",
      focus: "#E0A93B",
      success: "#7CC49A",
      successBg: "#1C3327",
      warning: "#E0A93B",
      warningBg: "#3A2F16",
      danger: "#E8958C",
      dangerBg: "#3A1F1C",
      neutral: "#CFCAC0",
      neutralBg: "#3A3834",
      violet: "#C3B1F0",
      violetBg: "#2A2144",
      teal: "#7FD3D3",
      tealBg: "#0F3333",
      slate: "#111827",
      slateBg: "#CBD5E1",
      disabledBg: "#33312D",
      disabledText: "#8F8A80",
      link: "#8AA3C7",
      accent: "#E0A93B",
      onAccent: "#2A220C",
      accentBg: "#3A2F16",
      mark: "#3A5F95",
      markEmpty: "#33312D",
      wash: "#22314A",
      tick: "transparent",
      avatar: "#3A5F95",
      onAvatar: "#FFFFFF",
      chip: "#22314A",
      onChip: "#CFDCEE",
      chipAlt: "#3A2F16",
      onChipAlt: "#E0A93B",
      eyebrow: "#8AA3C7",
      pillBg: "#22314A",
      pillFg: "#CFDCEE",
      pillBorder: "transparent"
    }
  },
  classic: {
    light: {
      canvas: "#E5E8EE",
      surface: "#FFFFFF",
      sidebar: "#F5F7FA",
      header: "#09245F",
      headerHover: "#114A99",
      onHeader: "#FFFFFF",
      headerMuted: "#C9D8EC",
      primary: "#1565C0",
      primaryHover: "#1358AD",
      primaryPressed: "#114A99",
      onPrimary: "#FFFFFF",
      selected: "#E3EDF9",
      onSelected: "#114A99",
      hover: "#F5F5F5",
      text: "#212121",
      muted: "#666666",
      border: "#E0E0E0",
      controlBorder: "#B0B0B0",
      focus: "#1565C0",
      success: "#2E7D32",
      successBg: "#E8F5E9",
      warning: "#805000",
      warningBg: "#FFF3D6",
      danger: "#AC2834",
      dangerBg: "#FDEDEF",
      neutral: "#555555",
      neutralBg: "#EEEEEE",
      violet: "#5B3FA6",
      violetBg: "#EFEAF9",
      teal: "#0E6B6B",
      tealBg: "#E3F3F3",
      slate: "#F3F4F6",
      slateBg: "#4B5563",
      disabledBg: "#EEEEEE",
      disabledText: "#757575",
      link: "#1565C0",
      accent: "#D9A441",
      onAccent: "#3E2C08",
      accentBg: "#FFF3D6",
      mark: "#90B8E8",
      markEmpty: "#ECEFF3",
      wash: "#EEF3FA",
      tick: "transparent",
      avatar: "#BDBDBD",
      onAvatar: "#FFFFFF",
      chip: "#E3EDF9",
      onChip: "#114A99",
      chipAlt: "#F8E7C0",
      onChipAlt: "#7A5410",
      eyebrow: "#1565C0",
      pillBg: "#E3EDF9",
      pillFg: "#114A99",
      pillBorder: "transparent"
    },
    dark: {
      canvas: "#121212",
      surface: "#1E1E1E",
      sidebar: "#181818",
      header: "#09245F",
      headerHover: "#114A99",
      onHeader: "#FFFFFF",
      headerMuted: "#C9D8EC",
      primary: "#64A3EA",
      primaryHover: "#8AB9F0",
      primaryPressed: "#A6CAF4",
      onPrimary: "#0B1F3D",
      selected: "#1E3550",
      onSelected: "#CFE2FB",
      hover: "#262626",
      text: "#EDEDED",
      muted: "#A8A8A8",
      border: "#333333",
      controlBorder: "#6B6B6B",
      focus: "#7AAEFF",
      success: "#80D0A0",
      successBg: "#16301F",
      warning: "#F2C063",
      warningBg: "#3A2C0E",
      danger: "#F2939B",
      dangerBg: "#3D1A1E",
      neutral: "#B4C2D2",
      neutralBg: "#243142",
      violet: "#C3B1F0",
      violetBg: "#2A2144",
      teal: "#7FD3D3",
      tealBg: "#0F3333",
      slate: "#111827",
      slateBg: "#CBD5E1",
      disabledBg: "#232E3C",
      disabledText: "#7F8FA2",
      link: "#7DB3EF",
      accent: "#E2C27A",
      onAccent: "#2A220C",
      accentBg: "#3A2C0E",
      mark: "#3D7EBE",
      markEmpty: "#243044",
      wash: "#1A2C40",
      tick: "transparent",
      avatar: "#5A5A5A",
      onAvatar: "#FFFFFF",
      chip: "#1E3A5F",
      onChip: "#CFE2FB",
      chipAlt: "#3A2C0E",
      onChipAlt: "#F2C063",
      eyebrow: "#8EBEFA",
      pillBg: "#1E3A5F",
      pillFg: "#CFE2FB",
      pillBorder: "transparent"
    }
  }
} as const;

export type B1Tokens = { [K in keyof typeof b1Tokens.soft.light]: string };

export const DEFAULT_BRAND = "#2B4C7E"; // Flock & Fund navy (B1 default was #1765C1)

const hexRgb = (hex: string) => {
  const h = hex.replace("#", "");
  const full = h.length === 3 ? h.split("").map((c) => c + c).join("") : h;
  return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16) || 0);
};

export const isHexColor = (v?: string | null): v is string => !!v && /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(v.trim());

const mix = (a: string, b: string, t: number) => {
  const x = hexRgb(a), y = hexRgb(b);
  return "#" + x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, "0")).join("").toUpperCase();
};

const luminance = (hex: string) => {
  const [r, g, b] = hexRgb(hex).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

// Same precedence as B1App's mobile theme: the B1 Mobile light primary, then the website primary.
export const churchBrandColor = (settings?: { appTheme?: string; primaryColor?: string } | null) => {
  let appPrimary: string | undefined;
  try { appPrimary = settings?.appTheme ? JSON.parse(settings.appTheme)?.light?.primary : undefined; } catch { /* malformed setting */ }
  return [appPrimary, settings?.primaryColor].find(isHexColor) || DEFAULT_BRAND;
};

// Every surface, hairline and chip is mixed from the church primary; status and accent colors stay Soft's.
export const customTokens = (brand: string, mode: PaletteMode): B1Tokens => {
  const b = isHexColor(brand) ? brand : DEFAULT_BRAND;
  const W = "#FFFFFF", K = "#000000";
  const base = b1Tokens.soft[mode];
  if (mode === "dark") {
    const primary = mix(b, W, 0.4);
    const surface = mix(b, "#141a22", 0.88);
    const chip = mix(b, "#141a22", 0.65);
    const onChip = mix(b, W, 0.78);
    return {
      ...base,
      canvas: mix(b, "#0b0f15", 0.9),
      surface,
      sidebar: mix(b, "#0b0f15", 0.86),
      header: mix(b, K, 0.72),
      headerHover: mix(b, K, 0.6),
      headerMuted: mix(b, W, 0.75),
      primary,
      primaryHover: mix(b, W, 0.55),
      primaryPressed: mix(b, W, 0.65),
      onPrimary: "#0C1118",
      selected: mix(b, "#141a22", 0.6),
      onSelected: mix(b, W, 0.8),
      hover: mix(b, "#141a22", 0.8),
      text: "#E6EBF1",
      muted: "#A7B1BD",
      border: mix(b, "#2a323d", 0.85),
      controlBorder: mix(b, "#6d7785", 0.85),
      focus: mix(b, W, 0.5),
      link: mix(b, W, 0.5),
      mark: mix(b, K, 0.15),
      markEmpty: mix(b, "#141a22", 0.82),
      wash: mix(b, "#141a22", 0.72),
      avatar: b,
      onAvatar: luminance(b) > 0.42 ? "#121820" : W,
      chip,
      onChip,
      eyebrow: mix(b, W, 0.5),
      pillBg: chip,
      pillFg: onChip
    };
  }
  const onPrimary = luminance(b) > 0.42 ? "#121820" : W;
  const chip = mix(b, W, 0.87);
  const onChip = mix(b, K, 0.45);
  return {
    ...base,
    canvas: mix(b, W, 0.955),
    surface: W,
    sidebar: mix(b, W, 0.92),
    header: mix(b, K, 0.58),
    headerHover: mix(b, K, 0.45),
    headerMuted: mix(b, W, 0.75),
    primary: b,
    primaryHover: mix(b, K, 0.18),
    primaryPressed: mix(b, K, 0.3),
    onPrimary,
    selected: mix(b, W, 0.85),
    onSelected: mix(b, K, 0.45),
    hover: mix(b, W, 0.93),
    text: mix(b, "#141b24", 0.9),
    muted: mix(b, "#566170", 0.88),
    border: mix(b, "#dfe4ea", 0.9),
    controlBorder: mix(b, "#7b8592", 0.88),
    focus: b,
    disabledBg: mix(b, "#e7ecf2", 0.9),
    disabledText: mix(b, "#66788d", 0.9),
    link: mix(b, K, 0.08),
    mark: mix(b, W, 0.45),
    markEmpty: mix(b, W, 0.9),
    wash: mix(b, W, 0.9),
    avatar: b,
    onAvatar: onPrimary,
    chip,
    onChip,
    eyebrow: mix(b, K, 0.05),
    pillBg: chip,
    pillFg: onChip
  };
};

export const b1Layout = {
  headerHeight: 64,
  sidebarWidth: 272,
  sidebarWidthMedium: 232,
  contentMax: 1480,
  identityColumn: 304,
  formWidth: 640,
  controlHeight: 44,
  rowHeight: 56,
  radiusControl: 6,
  radiusPanel: 10
} as const;

const kebab = (s: string) => s.replace(/[A-Z]/g, (c) => "-" + c.toLowerCase());

export const FONT_SANS = "Inter, \"Segoe UI\", system-ui, sans-serif";
export const FONT_SERIF = "\"Source Serif 4\", Georgia, serif";
const FONT_ROBOTO = "\"Roboto\", \"Helvetica\", \"Arial\", sans-serif";

const cssVars = (t: B1Tokens, shape: ThemeShape, font: string) => {
  const vars: Record<string, string> = {};
  Object.entries(t).forEach(([k, v]) => { vars["--b1-" + kebab(k)] = v; });
  Object.assign(vars, {
    "--b1-font": font,
    "--b1-radius-control": shape.control,
    "--b1-radius-panel": shape.panel,
    "--b1-radius-avatar": shape.avatar,
    "--b1-tick-width": shape.tick,
    "--b1-tick-gap": shape.tickGap,
    "--b1-radius-pill": "999px",
    "--b1-shadow-popover": `0 8px 24px ${shape.shadow}`,
    "--b1-header-height": "64px",
    "--b1-sidebar-width": "272px",
    "--b1-content-max": "1480px",
    "--b1-duration": "140ms",
    // legacy public/css/all.css variables, re-pointed so unconverted pages pick up the palette
    "--bg-main": t.canvas,
    "--bg-card": t.surface,
    "--bg-sub": t.canvas,
    "--text-main": t.text,
    "--text-muted": t.muted,
    "--border-main": t.border,
    "--border-light": t.border,
    "--link": t.link,
    "--focus": t.focus,
    "--c1": t.primary,
    "--c1d5": t.header
  });
  return vars;
};

// Classic-only global rules: the old full-width gradient page banner (ui/PageHeader renders .b1-banner), shadowed panels and plainer links.
const classicCss = (cardShadow: string) => ({
  ".b1-banner": {
    position: "relative",
    overflow: "hidden",
    paddingBottom: 28,
    color: "#FFFFFF",
    background: "linear-gradient(180deg, #09245F 0%, #114A99 55%, #3578CC 100%)",
    "&::before": { content: '""', position: "absolute", top: -100, right: -100, width: 400, height: 400, borderRadius: "50%", background: "rgba(255, 255, 255, 0.04)", pointerEvents: "none" }
  },
  ".b1-banner #page-header": { position: "relative" },
  ".b1-banner #page-header-title": { color: "#FFFFFF", fontSize: "1.25rem", lineHeight: "28px" },
  ".b1-banner #page-header-subtitle, .b1-banner #page-header-statistics .MuiTypography-caption": { color: "rgba(255, 255, 255, 0.75) !important" },
  ".b1-banner #page-header-statistics, .b1-banner #page-header-chips": { color: "#FFFFFF" },
  ".b1-banner .MuiButton-text, .b1-banner .MuiIconButton-root, .b1-banner .MuiButton-text .MuiSvgIcon-root": { color: "#FFFFFF" },
  ".b1-banner .MuiButton-text:hover, .b1-banner .MuiIconButton-root:hover": { backgroundColor: "rgba(255, 255, 255, 0.12)" },
  ".b1-banner .MuiButton-outlined": { color: "#FFFFFF !important", borderColor: "rgba(255, 255, 255, 0.55) !important", backgroundColor: "transparent !important" },
  ".b1-banner .MuiButton-outlined:hover": { borderColor: "rgba(255, 255, 255, 0.8)", backgroundColor: "rgba(255, 255, 255, 0.12)" },
  ".b1-banner-icon": { width: 56, height: 56, borderRadius: 12, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0, backgroundColor: "rgba(255, 255, 255, 0.18)", color: "#FFFFFF", "& .MuiSvgIcon-root, & .material-icons": { fontSize: 32, color: "#FFFFFF" } },
  ".b1-surface": { borderColor: "transparent !important", boxShadow: cardShadow, borderRadius: 8 },
  "td a, td .MuiLink-root, td .MuiTypography-root a": { fontWeight: 400 }
});

const getBaseThemeOptions = (mode: PaletteMode, themeId: ThemeId, brand: string): ThemeOptions => {
  const t: B1Tokens = themeId === "custom" ? customTokens(brand, mode) : b1Tokens[themeId][mode];
  const shape = themeShape[themeId];
  const popoverShadow = `0 8px 24px ${shape.shadow}`;
  const dialogShadow = `0 16px 48px ${shape.dialog}`;
  const classic = themeId === "classic";
  // Panels are bordered, not shadowed (Classic keeps the old soft card shadow); floating layers (menus, popovers, dialogs: elevation >= 8) cast a bigger one.
  const cardShadow = classic ? (mode === "light" ? "0 2px 8px rgba(0, 0, 0, 0.1)" : "0 2px 8px rgba(0, 0, 0, 0.4)") : "none";
  const shadows = Array.from({ length: 25 }, (_, i) => (i === 0 ? "none" : i < 8 ? cardShadow : i >= 16 ? dialogShadow : popoverShadow)) as Shadows;
  const primaryLight = { soft: mode === "light" ? "#EEF2F8" : "#22314A", classic: mode === "light" ? "#3578CC" : "#9CC4F6", custom: mix(t.primary, "#FFFFFF", 0.3) }[themeId];
  return {
    palette: {
      mode,
      primary: { main: t.primary, dark: t.primaryHover, light: primaryLight, contrastText: t.onPrimary },
      secondary: { main: t.accent, contrastText: t.onAccent },
      success: { main: t.success },
      warning: { main: t.warning },
      error: { main: t.danger },
      info: { main: t.link },
      text: { primary: t.text, secondary: t.muted, disabled: t.disabledText },
      background: { default: t.canvas, paper: t.surface, subtle: t.canvas },
      divider: t.border,
      action: { hover: t.hover, selected: t.selected, disabled: t.disabledText, disabledBackground: t.disabledBg },
      InputBox: { headerText: t.text }
    },
    shape: { borderRadius: shape.radius },
    shadows,
    typography: {
      fontFamily: FONT_ROBOTO,
      h1: classic ? { fontSize: "1.5rem", lineHeight: "32px", fontWeight: 650 } : { fontSize: "1.875rem", lineHeight: "36px", fontWeight: 650, letterSpacing: "-0.02em" },
      h2: classic ? { fontSize: "1.25rem", lineHeight: "28px", fontWeight: 500 } : { fontSize: "1.375rem", lineHeight: "29px", fontWeight: 650 },
      h3: classic ? { fontSize: "1.25rem", lineHeight: "28px", fontWeight: 400 } : { fontSize: "1.125rem", lineHeight: "25px", fontWeight: 600 },
      h4: { fontSize: "1.375rem", lineHeight: "29px", fontWeight: 650 },
      h5: { fontSize: "1.125rem", lineHeight: "25px", fontWeight: 600 },
      h6: { fontSize: "1.125rem", lineHeight: "25px", fontWeight: 600 },
      subtitle1: { fontSize: "1rem", lineHeight: "24px", fontWeight: 600 },
      subtitle2: { fontSize: "0.875rem", lineHeight: "21px", fontWeight: 600 },
      body1: { fontSize: "1rem", lineHeight: "24px" },
      body2: { fontSize: "0.875rem", lineHeight: "21px" },
      caption: { fontSize: "0.75rem", lineHeight: "18px" },
      overline: { fontSize: "0.75rem", lineHeight: "18px", fontWeight: 650, letterSpacing: "0.07em", textTransform: "uppercase" },
      button: { fontSize: "0.875rem", fontWeight: 600, textTransform: "none" }
    },
    components: {
      MuiCssBaseline: {
        styleOverrides: {
          ":root:root, body.dark-theme.dark-theme": cssVars(t, shape, classic ? FONT_ROBOTO : FONT_SANS),
          body: { backgroundColor: t.canvas, color: t.text },
          ":root :is(a, button, [tabindex]):focus-visible": { outline: `3px solid ${t.focus}`, outlineOffset: 3 },
          "#site-header :focus-visible": { outlineColor: "#FFFFFF !important" },
          "#site-toolbar": { "--c1d2": t.headerHover, minHeight: "64px" },
          "#display-box-icon, #input-box-icon": { color: t.muted, fontSize: 20 },
          "#input-box-buttons .MuiButton-outlinedWarning": { color: t.text, borderColor: t.controlBorder },
          "@media (min-width: 900px)": { ".MuiPaper-root:has(> #display-box-header), .MuiPaper-root:has(> #input-box-header)": { padding: 24 } },
          "body.dark-theme #banner": { backgroundColor: t.surface, borderBottom: `1px solid ${t.border}` },
          ".google-visualization-tooltip, .google-visualization-tooltip *": { pointerEvents: "none" },
          ".rowActions .MuiIconButton-root": { opacity: 0.45, transition: "opacity 0.12s" },
          "tr:hover .rowActions .MuiIconButton-root, .rowActions .MuiIconButton-root:focus-visible": { opacity: 1 },
          "@media (prefers-reduced-motion: reduce)": { ".rowActions .MuiIconButton-root, .MuiButton-root, .MuiTableRow-root": { transition: "none" } },
          ...(classic ? classicCss(cardShadow) : {})
        }
      },
      MuiButton: {
        defaultProps: { disableElevation: true },
        styleOverrides: {
          root: { borderRadius: 6, minHeight: 44, padding: "9px 16px", transition: "background-color 140ms, border-color 140ms" },
          sizeSmall: { minHeight: 32, padding: "4px 10px" },
          sizeLarge: { minHeight: 48, padding: "11px 20px", fontSize: "1rem" },
          contained: { "&.Mui-disabled": { backgroundColor: t.disabledBg, color: t.disabledText } },
          containedPrimary: { "&:active": { backgroundColor: t.primaryPressed } },
          outlined: { backgroundColor: t.surface, "&.Mui-disabled": { borderColor: t.disabledBg } },
          outlinedPrimary: { color: t.text, borderColor: t.controlBorder, "&:hover": { backgroundColor: t.hover, borderColor: t.controlBorder } },
          outlinedSecondary: { color: t.text, borderColor: t.controlBorder, "&:hover": { backgroundColor: t.hover, borderColor: t.controlBorder } },
          text: { "&:hover": { backgroundColor: t.hover } }
        }
      },
      MuiIconButton: { styleOverrides: { root: { "&:hover": { backgroundColor: t.hover } } } },
      MuiTextField: { defaultProps: { margin: "normal" } },
      MuiFormControl: { defaultProps: { margin: "normal" } },
      // always-shrunk labels: react-hook-form reset() fills inputs without events, so MUI's filled-state detection misses them
      MuiInputLabel: { defaultProps: { shrink: true }, styleOverrides: { root: { color: t.muted, fontWeight: 500 } } },
      MuiOutlinedInput: {
        defaultProps: { notched: true },
        styleOverrides: {
          root: {
            backgroundColor: t.surface,
            borderRadius: 6,
            "& .MuiOutlinedInput-notchedOutline": { borderColor: t.controlBorder },
            "&:hover:not(.Mui-disabled):not(.Mui-focused):not(.Mui-error) .MuiOutlinedInput-notchedOutline": { borderColor: t.text },
            "&.Mui-focused .MuiOutlinedInput-notchedOutline": { borderColor: t.focus, borderWidth: 2 },
            "&.Mui-disabled": { backgroundColor: t.disabledBg }
          },
          input: { padding: "10.5px 12px" },
          inputSizeSmall: { padding: "8.5px 12px" },
          multiline: { padding: "10.5px 12px" }
        }
      },
      MuiFormHelperText: { styleOverrides: { root: { fontSize: "0.875rem", lineHeight: "21px", marginLeft: 0, marginRight: 0 } } },
      MuiLink: { defaultProps: { underline: "hover" }, styleOverrides: { root: { textUnderlineOffset: 3, color: t.link } } },
      MuiCard: {
        defaultProps: { elevation: 0 },
        styleOverrides: { root: classic ? { borderRadius: 8, border: "none", boxShadow: cardShadow, backgroundImage: "none" } : { borderRadius: 10, border: `1px solid ${t.border}`, boxShadow: "none", backgroundImage: "none" } }
      },
      MuiPaper: {
        styleOverrides: {
          root: { backgroundImage: "none" },
          elevation1: classic ? { "&.MuiPaper-rounded": { borderRadius: 8 } } : { border: `1px solid ${t.border}`, "&.MuiPaper-rounded": { borderRadius: 10 } }
        }
      },
      MuiAccordion: { styleOverrides: { root: { "&.MuiPaper-rounded": { borderRadius: 6 }, "&::before": { display: "none" } } } },
      MuiAutocomplete: { styleOverrides: { paper: { boxShadow: popoverShadow, border: `1px solid ${t.border}` } } },
      MuiDialog: { styleOverrides: { paper: { borderRadius: 10 } } },
      MuiDialogTitle: { styleOverrides: { root: { fontSize: "1.375rem", lineHeight: "29px", fontWeight: 650 } } },
      MuiSwitch: { styleOverrides: { track: { backgroundColor: t.muted, opacity: 1 } } },
      MuiChip: {
        styleOverrides: {
          root: { borderRadius: 999, fontWeight: 600 },
          sizeSmall: { fontSize: "0.75rem", height: 24 },
          filled: { "&.MuiChip-colorDefault": { backgroundColor: t.neutralBg, color: t.neutral } },
          outlined: { "&.MuiChip-colorDefault": { borderColor: t.controlBorder, color: t.text } }
        }
      },
      MuiAlert: {
        styleOverrides: {
          standardSuccess: { backgroundColor: t.successBg, color: t.success },
          standardWarning: { backgroundColor: t.warningBg, color: t.warning },
          standardError: { backgroundColor: t.dangerBg, color: t.danger },
          standardInfo: { backgroundColor: t.selected, color: t.onSelected }
        }
      },
      MuiTabs: { styleOverrides: { indicator: { height: 3, borderRadius: "3px 3px 0 0" } } },
      MuiTab: { styleOverrides: { root: { textTransform: "none", fontWeight: 600, fontSize: "0.875rem", minHeight: 44 } } },
      MuiListItemButton: {
        styleOverrides: {
          root: {
            borderRadius: 6,
            "&.Mui-selected, &.Mui-selected:hover": { backgroundColor: t.selected, color: t.onSelected },
            "&.Mui-selected .MuiListItemIcon-root": { color: t.onSelected }
          }
        }
      },
      MuiTableRow: {
        styleOverrides: {
          root: {
            transition: "background-color 140ms",
            "tbody &:hover": { backgroundColor: t.hover },
            "&:last-child > td": { borderBottom: 0 }
          }
        }
      },
      MuiTableCell: {
        styleOverrides: {
          root: { padding: "12px 16px", borderBottom: `1px solid ${t.border}` },
          head: { fontSize: "0.75rem", lineHeight: "18px", fontWeight: 600, color: t.muted, backgroundColor: "transparent", ...(classic ? { textTransform: "uppercase", letterSpacing: "0.06em", fontSize: "0.6875rem" } : {}) },
          body: { fontSize: "0.875rem", lineHeight: "21px", height: 56, fontVariantNumeric: "tabular-nums" },
          sizeSmall: { padding: "8px 12px", "&.MuiTableCell-body": { height: 44 } }
        }
      }
    }
  };
};

// Flock & Fund's one look for every staff screen (Default and Custom; Classic keeps B1's old look). Built from the
// Figma theme mapping note (file S23WgzTc4HP8IZ5PVdm2vx, node 127:1315): Inter everywhere, Source Serif 4 only for the
// page title (h1), 40px buttons without capitals, labels above the input box, bordered cards without shadows.
// Merged over the base options, so stock screens keep their fields and layout; only the look changes.
// theme.spacing stays 8px: the mapping's 4px step would halve every gap on B1's own screens.
const isPlain = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const mergeOptions = (a: unknown, b: unknown): unknown => {
  if (!isPlain(a) || !isPlain(b)) return b === undefined ? a : b;
  const out: Record<string, unknown> = { ...a };
  Object.entries(b).forEach(([k, v]) => { out[k] = mergeOptions(a[k], v); });
  return out;
};

const flockOptions = (t: B1Tokens, popoverShadow: string): ThemeOptions => {
  const label = { fontSize: "0.8125rem", lineHeight: "18px", fontWeight: 500, color: t.muted };
  return {
    typography: {
      fontFamily: FONT_SANS,
      h1: { fontFamily: FONT_SERIF, fontSize: "1.75rem", lineHeight: "36px", fontWeight: 600, letterSpacing: 0 },
      h2: { fontSize: "1.25rem", lineHeight: "28px", fontWeight: 600, letterSpacing: 0 },
      h3: { fontSize: "1.25rem", lineHeight: "28px", fontWeight: 600 },
      h4: { fontSize: "1rem", lineHeight: "24px", fontWeight: 600 },
      h5: { fontSize: "1rem", lineHeight: "24px", fontWeight: 600 },
      h6: { fontSize: "1rem", lineHeight: "24px", fontWeight: 600 },
      subtitle1: { fontSize: "1rem", lineHeight: "24px", fontWeight: 600 },
      subtitle2: { fontSize: "0.875rem", lineHeight: "20px", fontWeight: 600 },
      body1: { fontSize: "0.9375rem", lineHeight: "22px" },
      body2: { fontSize: "0.8125rem", lineHeight: "18px", fontWeight: 500 },
      caption: { fontSize: "0.8125rem", lineHeight: "18px", fontWeight: 500 },
      overline: { fontSize: "0.75rem", lineHeight: "16px", fontWeight: 600, letterSpacing: "0.06em", textTransform: "uppercase" },
      button: { fontSize: "0.9375rem", lineHeight: "22px", fontWeight: 600, textTransform: "none" }
    },
    components: {
      MuiCssBaseline: {
        styleOverrides: {
          ":root :is(a, button, [tabindex]):focus-visible": { outline: `3px solid ${t.focus}`, outlineOffset: 2 },
          body: { fontFamily: FONT_SANS }
        }
      },
      MuiButton: {
        styleOverrides: {
          root: { borderRadius: 10, minHeight: 40, padding: "8px 16px", lineHeight: "22px" },
          sizeSmall: { minHeight: 32, padding: "4px 12px", fontSize: "0.875rem", lineHeight: "20px" },
          sizeLarge: { minHeight: 48, padding: "12px 22px" },
          containedPrimary: { "&:hover": { backgroundColor: t.primaryHover } },
          outlinedPrimary: { color: t.primary, borderColor: t.controlBorder, backgroundColor: t.surface, "&:hover": { backgroundColor: t.hover, borderColor: t.primary } },
          textPrimary: { color: t.primary }
        }
      },
      MuiInputLabel: {
        defaultProps: { shrink: true },
        styleOverrides: {
          // The label sits above the box, not on its border.
          root: { "&, &.MuiInputLabel-shrink, &.MuiInputLabel-sizeSmall, &.MuiInputLabel-outlined": { position: "relative", transform: "none", maxWidth: "100%", marginBottom: 6, whiteSpace: "normal", ...label }, "&.Mui-focused": { color: t.muted } }
        }
      },
      MuiFormLabel: { styleOverrides: { root: { ...label, "&.Mui-focused": { color: t.muted } } } },
      MuiOutlinedInput: {
        defaultProps: { notched: false },
        styleOverrides: {
          root: {
            borderRadius: 10,
            backgroundColor: t.surface,
            "& .MuiOutlinedInput-notchedOutline": { borderColor: t.border },
            "& .MuiOutlinedInput-notchedOutline > legend": { maxWidth: "0.01px", padding: 0 },
            "&:hover:not(.Mui-disabled):not(.Mui-focused):not(.Mui-error) .MuiOutlinedInput-notchedOutline": { borderColor: t.controlBorder },
            "&.Mui-focused .MuiOutlinedInput-notchedOutline": { borderColor: t.focus, borderWidth: 2 }
          },
          input: { padding: "9px 12px", fontSize: "0.9375rem", lineHeight: "22px", height: "22px" },
          inputSizeSmall: { padding: "9px 12px" },
          multiline: { padding: "9px 12px" }
        }
      },
      // The date pickers draw their own outline; not in MUI's component list unless the pickers' theme types are loaded.
      ...({
        MuiPickersOutlinedInput: {
          styleOverrides: {
            root: { borderRadius: 10, backgroundColor: t.surface },
            notchedOutline: { borderColor: t.border, "& > legend": { maxWidth: "0.01px", padding: 0 } }
          }
        }
      } as Record<string, unknown>),
      MuiLink: { defaultProps: { underline: "hover" }, styleOverrides: { root: { color: t.link, fontWeight: 600 } } },
      MuiCard: { styleOverrides: { root: { borderRadius: 16, border: `1px solid ${t.border}`, boxShadow: "none" } } },
      MuiPaper: { styleOverrides: { elevation1: { border: `1px solid ${t.border}`, "&.MuiPaper-rounded": { borderRadius: 16 } } } },
      MuiMenu: { styleOverrides: { paper: { borderRadius: 10, border: `1px solid ${t.border}`, boxShadow: popoverShadow } } },
      MuiPopover: { styleOverrides: { paper: { borderRadius: 10 } } },
      MuiDialog: { styleOverrides: { paper: { borderRadius: 16 } } },
      MuiDialogTitle: { styleOverrides: { root: { fontSize: "1.25rem", lineHeight: "28px", fontWeight: 600 } } },
      MuiChip: {
        styleOverrides: {
          root: { borderRadius: 999, fontWeight: 500 },
          outlined: { "&.MuiChip-colorDefault": { backgroundColor: t.surface, borderColor: t.border, color: t.text } },
          filledPrimary: { backgroundColor: t.selected, color: t.primary, boxShadow: `inset 0 0 0 1px ${t.primary}` },
          outlinedPrimary: { backgroundColor: t.selected, color: t.primary, borderColor: t.primary }
        }
      },
      MuiToggleButtonGroup: {
        styleOverrides: {
          root: { backgroundColor: t.hover, border: `1px solid ${t.border}`, borderRadius: 10, padding: 3, gap: 2 },
          grouped: { border: 0, borderRadius: "8px !important", margin: 0 }
        }
      },
      MuiToggleButton: {
        styleOverrides: {
          root: {
            textTransform: "none",
            fontWeight: 600,
            color: t.muted,
            border: 0,
            padding: "6px 14px",
            "&.Mui-selected, &.Mui-selected:hover": { backgroundColor: t.surface, color: t.text, boxShadow: "0 1px 2px rgba(26, 25, 23, 0.12)" }
          }
        }
      },
      MuiCheckbox: { styleOverrides: { root: { color: t.controlBorder, "&.Mui-checked, &.MuiCheckbox-indeterminate": { color: t.primary } } } },
      MuiRadio: { styleOverrides: { root: { color: t.controlBorder, "&.Mui-checked": { color: t.primary } } } },
      MuiAppBar: { defaultProps: { elevation: 0 }, styleOverrides: { root: { backgroundColor: t.surface, color: t.text, borderBottom: `1px solid ${t.border}` } } },
      MuiTableCell: {
        styleOverrides: {
          head: { fontSize: "0.75rem", lineHeight: "16px", fontWeight: 600, letterSpacing: "0.06em", textTransform: "uppercase", color: t.muted },
          body: { fontSize: "0.9375rem", lineHeight: "22px" }
        }
      }
    }
  };
};

export const createAppTheme = (mode: PaletteMode, themeId: ThemeId = "soft", brand: string = DEFAULT_BRAND) => {
  const base = getBaseThemeOptions(mode, themeId, brand);
  if (themeId === "classic") return createTheme(base);
  const t: B1Tokens = themeId === "custom" ? customTokens(brand, mode) : b1Tokens.soft[mode];
  // Merged as options (not as createTheme extra args) so the Inter font family reaches every typography variant.
  return createTheme(mergeOptions(base, flockOptions(t, `0 8px 24px ${themeShape[themeId].shadow}`)) as ThemeOptions);
};

export class Themes {
  static BaseTheme = createAppTheme("light", "soft");

  static NavBarStyle = {
    "& .selected .MuiListItemButton-root": {
      backgroundColor: "action.selected",
      borderRadius: 4
    }
  };
}
