import { inflateSync } from "node:zlib";
import type { SiteMediaCandidate } from "@brandtopost/contracts";

export interface CssColorToken {
  role: string;
  hex: string;
  source: string;
}

export interface ScreenshotPaletteEntry {
  hex: string;
  pct: number;
  saturation: number;
  luminance: number;
  isBackgroundLikely?: boolean;
}

export interface ExtractedCssDomSignals {
  detectedFonts: string[];
  displayFontCandidates: string[];
  bodyFontCandidates: string[];
  fontStylesheetUrls: string[];
  fontFaceCss: string;
  cssColorTokens: CssColorToken[];
  screenshotPalette: ScreenshotPaletteEntry[];
  detectedHexColors: string[];
}

function clampByte(n: number): number {
  return Math.max(0, Math.min(255, Math.round(n)));
}

function rgbToHex(r: number, g: number, b: number): string {
  const hr = clampByte(r).toString(16).padStart(2, "0");
  const hg = clampByte(g).toString(16).padStart(2, "0");
  const hb = clampByte(b).toString(16).padStart(2, "0");
  return `#${hr}${hg}${hb}`.toUpperCase();
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace("#", "");
  return [
    Number.parseInt(clean.slice(0, 2), 16) || 0,
    Number.parseInt(clean.slice(2, 4), 16) || 0,
    Number.parseInt(clean.slice(4, 6), 16) || 0,
  ];
}

function computeSaturationAndLuminance(
  r: number,
  g: number,
  b: number
): { saturation: number; luminance: number } {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const delta = max - min;
  const l = (max + min) / 2;
  let saturation = 0;
  if (delta > 1e-6) {
    saturation = delta / (1 - Math.abs(2 * l - 1));
  }
  const luminance = 0.299 * r + 0.587 * g + 0.114 * b;
  return {
    saturation: Number(Math.min(1, Math.max(0, saturation)).toFixed(3)),
    luminance: Number(luminance.toFixed(1)),
  };
}

function hslToRgb(hDeg: number, sPct: number, lPct: number): [number, number, number] {
  const h = (((hDeg % 360) + 360) % 360) / 360;
  const s = Math.max(0, Math.min(100, sPct)) / 100;
  const l = Math.max(0, Math.min(100, lPct)) / 100;
  if (s === 0) {
    const gray = clampByte(l * 255);
    return [gray, gray, gray];
  }
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const hue2rgb = (t: number) => {
    let tt = t;
    if (tt < 0) tt += 1;
    if (tt > 1) tt -= 1;
    if (tt < 1 / 6) return p + (q - p) * 6 * tt;
    if (tt < 1 / 2) return q;
    if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
    return p;
  };
  return [
    clampByte(hue2rgb(h + 1 / 3) * 255),
    clampByte(hue2rgb(h) * 255),
    clampByte(hue2rgb(h - 1 / 3) * 255),
  ];
}

export function isSafePublicHttpUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return false;
    }
    const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "");
    if (!host) return false;
    if (
      host === "localhost" ||
      host.endsWith(".localhost") ||
      host === "0.0.0.0" ||
      host === "::1" ||
      host.endsWith(".local") ||
      host.endsWith(".internal")
    ) {
      return false;
    }
    if (/^(fc|fd)[0-9a-f:]+$/i.test(host) || /^fe80:/i.test(host)) {
      return false;
    }
    const ipv4 = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
    if (ipv4) {
      const a = Number(ipv4[1]);
      const b = Number(ipv4[2]);
      if (
        a === 127 ||
        a === 10 ||
        a === 0 ||
        (a === 169 && b === 254) ||
        (a === 192 && b === 168) ||
        (a === 172 && b >= 16 && b <= 31) ||
        (a === 100 && b >= 64 && b <= 127)
      ) {
        return false;
      }
    }
    return true;
  } catch {
    return false;
  }
}

export function parseCssColorToHex(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const hex8 = trimmed.match(/^#([0-9a-f]{8})$/i);
  if (hex8?.[1]) {
    const alpha = Number.parseInt(hex8[1].slice(6, 8), 16);
    if (alpha < 0x59) return null;
    return `#${hex8[1].slice(0, 6).toUpperCase()}`;
  }

  const hex6 = trimmed.match(/^#([0-9a-f]{6})$/i);
  if (hex6?.[1]) {
    return `#${hex6[1].toUpperCase()}`;
  }

  const hex4 = trimmed.match(/^#([0-9a-f]{4})$/i);
  if (hex4?.[1]) {
    const aChar = hex4[1].charAt(3);
    const alpha = Number.parseInt(`${aChar}${aChar}`, 16);
    if (alpha < 0x59) return null;
    const r = hex4[1].charAt(0);
    const g = hex4[1].charAt(1);
    const b = hex4[1].charAt(2);
    return `#${r}${r}${g}${g}${b}${b}`.toUpperCase();
  }

  const hex3 = trimmed.match(/^#([0-9a-f]{3})$/i);
  if (hex3?.[1]) {
    const r = hex3[1].charAt(0);
    const g = hex3[1].charAt(1);
    const b = hex3[1].charAt(2);
    return `#${r}${r}${g}${g}${b}${b}`.toUpperCase();
  }

  const rgbMatch = trimmed.match(
    /^rgba?\(\s*([\d.]+%?)\s*[,\s]\s*([\d.]+%?)\s*[,\s]\s*([\d.]+%?)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/i
  );
  if (rgbMatch) {
    const parseChannel = (token: string | undefined) => {
      if (!token) return 0;
      const n = Number.parseFloat(token);
      if (!Number.isFinite(n)) return 0;
      return token.endsWith("%") ? (n / 100) * 255 : n;
    };
    if (rgbMatch[4]) {
      const alphaToken = rgbMatch[4];
      const alphaVal = Number.parseFloat(alphaToken);
      const alpha = alphaToken.endsWith("%") ? alphaVal / 100 : alphaVal;
      if (Number.isFinite(alpha) && alpha < 0.35) return null;
    }
    return rgbToHex(
      parseChannel(rgbMatch[1]),
      parseChannel(rgbMatch[2]),
      parseChannel(rgbMatch[3])
    );
  }

  const hslMatch = trimmed.match(
    /^hsla?\(\s*([-+]?[\d.]+)(?:deg)?\s*[,\s]\s*([\d.]+)%\s*[,\s]\s*([\d.]+)%(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/i
  );
  if (hslMatch) {
    if (hslMatch[4]) {
      const alphaToken = hslMatch[4];
      const alphaVal = Number.parseFloat(alphaToken);
      const alpha = alphaToken.endsWith("%") ? alphaVal / 100 : alphaVal;
      if (Number.isFinite(alpha) && alpha < 0.35) return null;
    }
    const h = Number.parseFloat(hslMatch[1] ?? "0");
    const s = Number.parseFloat(hslMatch[2] ?? "0");
    const l = Number.parseFloat(hslMatch[3] ?? "0");
    if (!Number.isFinite(h) || !Number.isFinite(s) || !Number.isFinite(l)) {
      return null;
    }
    const [r, g, b] = hslToRgb(h, s, l);
    return rgbToHex(r, g, b);
  }

  return null;
}

const GENERIC_OR_SYSTEM_FONTS = new Set([
  "sans-serif",
  "serif",
  "monospace",
  "cursive",
  "fantasy",
  "system-ui",
  "-apple-system",
  "blinkmacsystemfont",
  "ui-sans-serif",
  "ui-serif",
  "ui-monospace",
  "ui-rounded",
  "inherit",
  "initial",
  "unset",
  "revert",
  "none",
  "normal",
  "segoe ui",
  "helvetica neue",
  "helvetica",
  "arial",
  "roboto",
  "emoji",
  "math",
  "fangsong",
  "bold",
  "italic",
  "oblique",
  "regular",
  "medium",
  "light",
  "thin",
  "black",
  "auto",
  "transparent",
  "currentcolor",
  "solid",
  "dashed",
  "uppercase",
  "lowercase",
  "capitalize",
  "block",
  "inline",
  "flex",
  "grid",
  "hidden",
  "visible",
  "center",
  "left",
  "right",
  "cover",
  "contain",
]);

const IGNORED_ICON_OR_EMOJI_FONT_RE =
  /(?:font\s*awesome|fontawesome|material\s*icons|material\s*symbols|icomoon|lucide|remixicon|feather|bootstrap-?icons|dashicons|slick|swiper|katex|color\s*emoji|segoe\s*ui\s*emoji|noto\s*color\s*emoji|applesymbols|fallback)/i;

export function demangleFontFamilyName(raw: string): string | null {
  let cleaned = raw.trim().replace(/^["']+|["']+$/g, "").trim();
  if (!cleaned || cleaned.length > 80) return null;
  if (/^(?:var|calc|env|attr|hsla?|rgba?)\(/i.test(cleaned)) return null;
  if (/[{}();%#:!@$=]|\//.test(cleaned)) {
    return null;
  }
  if (/^-?\d+(?:\.\d+)?(?:px|rem|em|vw|vh|ch|ex|pt|s|ms|%)?(?:\s|$)/i.test(cleaned)) {
    return null;
  }
  if (!/[a-z]/i.test(cleaned)) {
    return null;
  }

  // Skip Next.js fallback metrics fonts like "__Inter_Fallback_f367f3"
  if (/__[A-Za-z0-9_]+_Fallback_[A-Za-z0-9]+/i.test(cleaned)) {
    return null;
  }

  // Demangle Next.js `next/font` generated family names e.g. "__Plus_Jakarta_Sans_a1b2c3"
  const nextFontMatch = cleaned.match(/^__([A-Za-z0-9_]+?)_[0-9a-f]{5,10}$/i);
  if (nextFontMatch?.[1]) {
    cleaned = nextFontMatch[1].replace(/_/g, " ").trim();
  } else if (/^__/.test(cleaned)) {
    cleaned = cleaned.replace(/^__+/, "").replace(/_[0-9a-f]{5,10}$/i, "").replace(/_/g, " ").trim();
  }

  if (!cleaned) return null;
  const lower = cleaned.toLowerCase();
  if (GENERIC_OR_SYSTEM_FONTS.has(lower)) return null;
  if (IGNORED_ICON_OR_EMOJI_FONT_RE.test(cleaned)) return null;

  return cleaned;
}

function splitCssFontList(rawList: string): string[] {
  const parts = rawList.split(",");
  const out: string[] = [];
  for (const part of parts) {
    const clean = demangleFontFamilyName(part);
    if (clean && !out.includes(clean)) {
      out.push(clean);
    }
  }
  return out;
}

function paethPredictor(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

interface ColorCluster {
  sumR: number;
  sumG: number;
  sumB: number;
  count: number;
  edgeCount: number;
}

/**
 * Pure-Node lossless PNG decoder + color centroid extractor.
 * Supports 8-bit non-interlaced colorType 0, 2, 3 (PLTE), 4, 6.
 */
export function samplePngDominantColors(pngBuffer: Buffer): ScreenshotPaletteEntry[] {
  if (!pngBuffer || pngBuffer.length < 48) return [];
  // Verify PNG magic signature
  const magic = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  for (let i = 0; i < magic.length; i += 1) {
    if (pngBuffer[i] !== magic[i]) return [];
  }

  let offset = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  let interlace = 0;
  const idatChunks: Buffer[] = [];
  let paletteBytes: Buffer | null = null;

  while (offset + 12 <= pngBuffer.length) {
    const chunkLen = pngBuffer.readUInt32BE(offset);
    const chunkType = pngBuffer.subarray(offset + 4, offset + 8).toString("ascii");
    const dataStart = offset + 8;
    const dataEnd = dataStart + chunkLen;
    if (chunkLen > 28 * 1024 * 1024 || dataEnd + 4 > pngBuffer.length) {
      break;
    }
    const chunkData = pngBuffer.subarray(dataStart, dataEnd);
    if (chunkType === "IHDR" && chunkLen >= 13) {
      width = chunkData.readUInt32BE(0);
      height = chunkData.readUInt32BE(4);
      bitDepth = chunkData[8] ?? 0;
      colorType = chunkData[9] ?? 0;
      interlace = chunkData[12] ?? 0;
    } else if (chunkType === "PLTE") {
      paletteBytes = chunkData;
    } else if (chunkType === "IDAT") {
      idatChunks.push(chunkData);
    } else if (chunkType === "IEND") {
      break;
    }
    offset = dataEnd + 4;
  }

  if (
    width <= 1 ||
    height <= 1 ||
    bitDepth !== 8 ||
    interlace !== 0 ||
    idatChunks.length === 0
  ) {
    return [];
  }

  const channels =
    colorType === 0
      ? 1
      : colorType === 2
        ? 3
        : colorType === 3
          ? 1
          : colorType === 4
            ? 2
            : colorType === 6
              ? 4
              : 0;
  if (channels === 0) return [];
  if (colorType === 3 && !paletteBytes) return [];

  const bytesPerPixel = channels;
  const stride = width * bytesPerPixel;
  const expectedDecodedSize = (stride + 1) * height;
  if (expectedDecodedSize > 28 * 1024 * 1024) {
    return [];
  }

  let inflated: Buffer;
  try {
    inflated = inflateSync(Buffer.concat(idatChunks), {
      maxOutputLength: 28 * 1024 * 1024,
    });
  } catch {
    return [];
  }

  if (inflated.length < expectedDecodedSize) {
    return [];
  }

  const rawRows = Buffer.allocUnsafe(height * stride);
  for (let y = 0; y < height; y += 1) {
    const rowInStart = y * (stride + 1);
    const filterType = inflated[rowInStart] ?? 0;
    const rowOutStart = y * stride;
    const prevOutStart = (y - 1) * stride;

    for (let x = 0; x < stride; x += 1) {
      const rawByte = inflated[rowInStart + 1 + x] ?? 0;
      const a = x >= bytesPerPixel ? (rawRows[rowOutStart + x - bytesPerPixel] ?? 0) : 0;
      const b = y > 0 ? (rawRows[prevOutStart + x] ?? 0) : 0;
      const c =
        y > 0 && x >= bytesPerPixel
          ? (rawRows[prevOutStart + x - bytesPerPixel] ?? 0)
          : 0;

      let val: number;
      if (filterType === 0) {
        val = rawByte;
      } else if (filterType === 1) {
        val = (rawByte + a) & 0xff;
      } else if (filterType === 2) {
        val = (rawByte + b) & 0xff;
      } else if (filterType === 3) {
        val = (rawByte + ((a + b) >> 1)) & 0xff;
      } else if (filterType === 4) {
        val = (rawByte + paethPredictor(a, b, c)) & 0xff;
      } else {
        val = rawByte;
      }
      rawRows[rowOutStart + x] = val;
    }
  }

  const step = Math.max(1, Math.floor(Math.sqrt((width * height) / 22000)));
  const edgeMarginX = Math.max(2, Math.floor(width * 0.06));
  const edgeMarginY = Math.max(2, Math.floor(height * 0.06));
  const buckets = new Map<string, ColorCluster>();
  let totalVisiblePixels = 0;

  for (let y = 0; y < height; y += step) {
    const rowBase = y * stride;
    for (let x = 0; x < width; x += step) {
      const pxBase = rowBase + x * bytesPerPixel;
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 255;

      if (colorType === 0) {
        const v = rawRows[pxBase] ?? 0;
        r = v;
        g = v;
        b = v;
      } else if (colorType === 2) {
        r = rawRows[pxBase] ?? 0;
        g = rawRows[pxBase + 1] ?? 0;
        b = rawRows[pxBase + 2] ?? 0;
      } else if (colorType === 3 && paletteBytes) {
        const idx = (rawRows[pxBase] ?? 0) * 3;
        r = paletteBytes[idx] ?? 0;
        g = paletteBytes[idx + 1] ?? 0;
        b = paletteBytes[idx + 2] ?? 0;
      } else if (colorType === 4) {
        const v = rawRows[pxBase] ?? 0;
        a = rawRows[pxBase + 1] ?? 255;
        r = v;
        g = v;
        b = v;
      } else if (colorType === 6) {
        r = rawRows[pxBase] ?? 0;
        g = rawRows[pxBase + 1] ?? 0;
        b = rawRows[pxBase + 2] ?? 0;
        a = rawRows[pxBase + 3] ?? 255;
      }

      if (a < 128) continue;
      totalVisiblePixels += 1;

      const qr = Math.round(r / 10) * 10;
      const qg = Math.round(g / 10) * 10;
      const qb = Math.round(b / 10) * 10;
      const key = `${qr}:${qg}:${qb}`;
      const isEdge =
        x < edgeMarginX || x >= width - edgeMarginX || y < edgeMarginY;

      const existing = buckets.get(key);
      if (existing) {
        existing.sumR += r;
        existing.sumG += g;
        existing.sumB += b;
        existing.count += 1;
        if (isEdge) existing.edgeCount += 1;
      } else {
        buckets.set(key, {
          sumR: r,
          sumG: g,
          sumB: b,
          count: 1,
          edgeCount: isEdge ? 1 : 0,
        });
      }
    }
  }

  if (totalVisiblePixels === 0) return [];

  const sortedRaw = Array.from(buckets.values()).sort((a, b) => b.count - a.count);
  const merged: Array<{
    r: number;
    g: number;
    b: number;
    count: number;
    edgeCount: number;
  }> = [];

  for (const cluster of sortedRaw) {
    const r = cluster.sumR / cluster.count;
    const g = cluster.sumG / cluster.count;
    const b = cluster.sumB / cluster.count;
    let absorbed = false;
    for (const target of merged) {
      const distSq =
        (target.r - r) ** 2 + (target.g - g) ** 2 + (target.b - b) ** 2;
      if (distSq < 18 * 18) {
        const nextCount = target.count + cluster.count;
        target.r = (target.r * target.count + r * cluster.count) / nextCount;
        target.g = (target.g * target.count + g * cluster.count) / nextCount;
        target.b = (target.b * target.count + b * cluster.count) / nextCount;
        target.count = nextCount;
        target.edgeCount += cluster.edgeCount;
        absorbed = true;
        break;
      }
    }
    if (!absorbed) {
      merged.push({
        r,
        g,
        b,
        count: cluster.count,
        edgeCount: cluster.edgeCount,
      });
    }
  }

  const candidates: ScreenshotPaletteEntry[] = merged.map((c) => {
    const pct = Number(((c.count / totalVisiblePixels) * 100).toFixed(2));
    const { saturation, luminance } = computeSaturationAndLuminance(c.r, c.g, c.b);
    const edgeRatio = c.edgeCount / Math.max(1, c.count);
    return {
      hex: rgbToHex(c.r, c.g, c.b),
      pct,
      saturation,
      luminance,
      isBackgroundLikely: pct >= 14 && (edgeRatio >= 0.08 || pct >= 28),
    };
  });

  const byArea = [...candidates].sort((a, b) => b.pct - a.pct).slice(0, 5);
  const byChroma = [...candidates]
    .filter((c) => c.saturation >= 0.16 && c.pct >= 0.08)
    .sort(
      (a, b) =>
        b.saturation * Math.sqrt(b.pct) - a.saturation * Math.sqrt(a.pct)
    )
    .slice(0, 5);

  const combined: ScreenshotPaletteEntry[] = [];
  const seen = new Set<string>();
  for (const item of [...byArea, ...byChroma]) {
    if (seen.has(item.hex)) continue;
    seen.add(item.hex);
    combined.push(item);
  }
  return combined.slice(0, 10);
}

const IGNORED_THIRD_PARTY_CSS_RE =
  /(?:cookiebot|onetrust|intercom|hubspot|hs-scripts|hsforms|recaptcha|googletagmanager|crisp\.chat|drift|zendesk|hotjar|fontawesome|font-awesome)/i;

export async function fetchExternalStylesheetsForHtml(
  html: string,
  pageUrl: string
): Promise<Array<{ url: string; css: string }>> {
  const linkTags = html.match(/<link\b[^>]*>/gi) ?? [];
  const urls: string[] = [];
  const seen = new Set<string>();

  for (const tag of linkTags) {
    if (!/\brel\s*=\s*["'][^"']*stylesheet[^"']*["']/i.test(tag)) continue;
    const hrefMatch = tag.match(/\bhref\s*=\s*["']([^"']+)["']/i);
    const rawHref = hrefMatch?.[1]?.trim();
    if (!rawHref || IGNORED_THIRD_PARTY_CSS_RE.test(rawHref)) continue;
    if (/fonts\.(?:googleapis|bunny)\.com|api\.fontshare\.com|use\.typekit\.net/i.test(rawHref)) {
      continue;
    }
    try {
      const resolved = new URL(rawHref.replace(/&amp;/gi, "&"), pageUrl).toString();
      if (!isSafePublicHttpUrl(resolved) || seen.has(resolved)) continue;
      seen.add(resolved);
      urls.push(resolved);
      if (urls.length >= 5) break;
    } catch {
      // Ignore invalid stylesheet URL
    }
  }

  if (urls.length === 0) return [];

  const fetched = await Promise.all(
    urls.map(async (sheetUrl) => {
      try {
        const res = await fetch(sheetUrl, {
          headers: {
            "User-Agent": "Mozilla/5.0 (compatible; BrandToPostBot/1.0)",
            Accept: "text/css,*/*;q=0.1",
          },
          signal: AbortSignal.timeout(3500),
        });
        if (!res.ok) return null;
        const cssText = (await res.text()).slice(0, 350_000);
        if (!cssText.trim()) return null;
        return { url: sheetUrl, css: cssText };
      } catch {
        return null;
      }
    })
  );

  return fetched.filter((x): x is { url: string; css: string } => Boolean(x));
}

const FONT_CDN_HOST_RE =
  /(?:fonts\.googleapis\.com|api\.fontshare\.com|use\.typekit\.net|fonts\.bunny\.net|rsms\.me)/i;

function extractGoogleFontFamiliesFromUrl(href: string): string[] {
  const decoded = href.replace(/&amp;/gi, "&");
  try {
    const parsed = new URL(decoded, "https://fonts.googleapis.com");
    if (/api\.fontshare\.com/i.test(parsed.hostname)) {
      const fParams = parsed.searchParams.getAll("f[]");
      return fParams
        .map((v) => v.split("@")[0]?.replace(/-/g, " ").trim() ?? "")
        .map((n) => demangleFontFamilyName(n))
        .filter((n): n is string => Boolean(n));
    }
    const families = parsed.searchParams.getAll("family");
    return families
      .map((raw) => raw.split(":")[0]?.replace(/\+/g, " ").trim() ?? "")
      .map((n) => demangleFontFamilyName(n))
      .filter((n): n is string => Boolean(n));
  } catch {
    return [];
  }
}

function resolveFontFaceUrls(block: string, baseUrl: string): string {
  return block.replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/gi, (_m, _q, rawUrl: string) => {
    const trimmed = rawUrl.trim();
    if (trimmed.startsWith("data:")) {
      return `url("${trimmed}")`;
    }
    try {
      const resolved = new URL(trimmed, baseUrl).toString();
      if (!isSafePublicHttpUrl(resolved)) return "url()";
      return `url("${resolved}")`;
    } catch {
      return "url()";
    }
  });
}

function classifyCssVariableRole(varName: string): string | null {
  const lower = varName.toLowerCase();
  // Skip giant Tailwind default palettes / utility spacing/ring vars
  if (/^--(?:tw-|color-(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-\d+)/i.test(lower)) {
    return null;
  }
  if (/^--token-/.test(lower)) return "framer_token";
  if (/(?:brand|primary|accent|cta|highlight|action|theme|key)/i.test(lower)) {
    return "brand_var";
  }
  if (/(?:bg|background|surface|paper|canvas|base)/i.test(lower)) {
    return "bg_var";
  }
  if (/(?:fg|foreground|text|ink|heading|body|copy)/i.test(lower)) {
    return "ink_var";
  }
  return null;
}

function pushUniqueColorToken(
  tokens: CssColorToken[],
  seenKeys: Set<string>,
  role: string,
  hex: string | null,
  source: string
): void {
  if (!hex || tokens.length >= 24) return;
  const key = `${role}:${hex}`;
  if (seenKeys.has(key)) return;
  seenKeys.add(key);
  tokens.push({ role, hex, source });
}

export function extractCssAndDomBrandSignals(input: {
  html: string;
  pageUrl: string;
  externalStylesheets: Array<{ url: string; css: string }>;
  screenshotPng?: Buffer;
}): ExtractedCssDomSignals {
  const { html, pageUrl, externalStylesheets, screenshotPng } = input;

  const fontStylesheetUrls: string[] = [];
  const seenFontUrls = new Set<string>();
  const addFontCssUrl = (rawUrl: string, base: string) => {
    try {
      const resolvedUrl = new URL(rawUrl.replace(/&amp;/gi, "&"), base);
      const resolved = resolvedUrl.toString();
      if (!FONT_CDN_HOST_RE.test(resolved) || !isSafePublicHttpUrl(resolved)) {
        return;
      }
      if (resolvedUrl.pathname === "/" && !resolvedUrl.search) {
        return;
      }
      if (!seenFontUrls.has(resolved)) {
        seenFontUrls.add(resolved);
        fontStylesheetUrls.push(resolved);
      }
    } catch {
      // ignore invalid URL
    }
  };

  // 1. Collect font stylesheet links from HTML <link rel="stylesheet"> (skip preconnect/dns-prefetch)
  const linkTags = html.match(/<link\b[^>]*>/gi) ?? [];
  for (const tag of linkTags) {
    if (!/\brel\s*=\s*["'][^"']*stylesheet[^"']*["']/i.test(tag)) continue;
    if (!FONT_CDN_HOST_RE.test(tag)) continue;
    const hrefMatch = tag.match(/\bhref\s*=\s*["']([^"']+)["']/i);
    if (hrefMatch?.[1]) addFontCssUrl(hrefMatch[1], pageUrl);
  }

  // Collect inline <style> blocks paired with base URL
  const cssSources: Array<{ url: string; css: string }> = [];
  const inlineStyles = html.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi);
  for (const m of inlineStyles) {
    if (m[1]?.trim()) {
      cssSources.push({ url: pageUrl, css: m[1].slice(0, 350_000) });
    }
  }
  for (const ext of externalStylesheets) {
    cssSources.push(ext);
  }

  // Scan @import url(...) for external font stylesheets
  for (const src of cssSources) {
    const importMatches = src.css.matchAll(
      /@import\s+(?:url\()?["']?([^"')\s;]+)["']?\)?/gi
    );
    for (const im of importMatches) {
      if (im[1]) addFontCssUrl(im[1], src.url);
    }
  }

  // 2. Collect @font-face blocks and resolve relative URLs
  const fontFaceBlocks: string[] = [];
  const fontFaceFamilies: string[] = [];
  let fontFaceLen = 0;

  for (const src of cssSources) {
    const faceMatches = src.css.matchAll(/@font-face\s*\{[^}]{1,2000}\}/gi);
    for (const fm of faceMatches) {
      const rawBlock = fm[0];
      if (!rawBlock) continue;
      const famMatch = rawBlock.match(/font-family\s*:\s*([^;\n}]+)/i);
      const cleanFam = famMatch?.[1] ? demangleFontFamilyName(famMatch[1]) : null;
      if (!cleanFam) continue;

      if (!fontFaceFamilies.includes(cleanFam)) {
        fontFaceFamilies.push(cleanFam);
      }
      if (fontFaceBlocks.length < 12) {
        const resolvedBlock = resolveFontFaceUrls(rawBlock, src.url).trim();
        if (
          resolvedBlock &&
          !resolvedBlock.includes("url()") &&
          fontFaceLen + resolvedBlock.length < 6500
        ) {
          fontFaceBlocks.push(resolvedBlock);
          fontFaceLen += resolvedBlock.length + 1;
        }
      }
    }
  }

  // 3. Semantic display & body font candidates
  const displayFontCandidates: string[] = [];
  const bodyFontCandidates: string[] = [];
  const pushUniqueFont = (arr: string[], fams: string[]) => {
    for (const fam of fams) {
      if (!arr.includes(fam)) arr.push(fam);
    }
  };

  for (const src of cssSources) {
    const cleanCss = src.css.replace(/\/\*[\s\S]*?\*\//g, " ");
    // Custom font variables (must include "font" and exclude size/color/spacing metadata vars)
    const SKIP_NON_FAMILY_FONT_VAR_RE =
      /(?:size|weight|style|height|spacing|color|line|scale|letter|transform|decoration|variant|feature|optical|smooth|render|padding|margin)/i;
    for (const m of cleanCss.matchAll(/(--[a-z0-9_-]*font[a-z0-9_-]*)\s*:\s*([^;}\n]+)/gi)) {
      const varName = m[1] ?? "";
      const varVal = m[2] ?? "";
      if (!varVal || SKIP_NON_FAMILY_FONT_VAR_RE.test(varName)) continue;
      if (/(?:display|heading|title|serif|h1|h2)/i.test(varName)) {
        pushUniqueFont(displayFontCandidates, splitCssFontList(varVal));
      } else if (/(?:body|sans|text|base|paragraph|framer|primary|family)/i.test(varName)) {
        pushUniqueFont(bodyFontCandidates, splitCssFontList(varVal));
      }
    }

    // Selector rules for headings vs body
    const ruleMatches = cleanCss.matchAll(/([^{}@]{1,180})\{([^}]{1,1500})\}/g);
    for (const rm of ruleMatches) {
      const selector = (rm[1] ?? "").trim().toLowerCase();
      const decls = rm[2] ?? "";
      const ffMatch = decls.match(/font-family\s*:\s*([^;\n}]+)/i);
      if (!ffMatch?.[1]) continue;
      const fams = splitCssFontList(ffMatch[1]);
      if (fams.length === 0) continue;

      if (/(?:^|[\s,])(?:h1|h2|\.heading|\[class\*=["']?(?:display|hero|title)["']?\])/.test(selector)) {
        pushUniqueFont(displayFontCandidates, fams);
      } else if (/(?:^|[\s,])(?:html|body|p)(?:$|[\s,.#:])/.test(selector)) {
        pushUniqueFont(bodyFontCandidates, fams);
      }
    }
  }

  // Inline body style font-family if present
  const inlineBodyStyle = html.match(/<body\b[^>]*\bstyle\s*=\s*["']([^"']+)["']/i)?.[1];
  if (inlineBodyStyle) {
    const ff = inlineBodyStyle.match(/font-family\s*:\s*([^;]+)/i)?.[1];
    if (ff) pushUniqueFont(bodyFontCandidates, splitCssFontList(ff));
  }

  // From CDN font links
  for (const url of fontStylesheetUrls) {
    const urlFams = extractGoogleFontFamiliesFromUrl(url);
    for (const fam of urlFams) {
      if (
        /(?:serif|display|syne|fraunces|playfair|cormorant|editorial|boska|zodiak|bodoni|melodrama)/i.test(
          fam
        )
      ) {
        pushUniqueFont(displayFontCandidates, [fam]);
      } else {
        pushUniqueFont(bodyFontCandidates, [fam]);
      }
    }
  }

  for (const fam of fontFaceFamilies) {
    if (!displayFontCandidates.includes(fam) && !bodyFontCandidates.includes(fam)) {
      if (displayFontCandidates.length === 0) {
        displayFontCandidates.push(fam);
      } else {
        bodyFontCandidates.push(fam);
      }
    }
  }

  const detectedFonts = Array.from(
    new Set([
      ...displayFontCandidates,
      ...bodyFontCandidates,
      ...fontFaceFamilies,
    ])
  ).slice(0, 8);

  // 4. Semantic CSS color token extraction
  const cssColorTokens: CssColorToken[] = [];
  const seenColorKeys = new Set<string>();

  const metaTags = html.match(/<meta\b[^>]*>/gi) ?? [];
  for (const tag of metaTags) {
    if (!/\bname\s*=\s*["']theme-color["']/i.test(tag)) continue;
    const contentMatch = tag.match(/\bcontent\s*=\s*["']([^"']+)["']/i);
    if (contentMatch?.[1]) {
      pushUniqueColorToken(
        cssColorTokens,
        seenColorKeys,
        "meta_theme",
        parseCssColorToHex(contentMatch[1]),
        "meta[name=theme-color]"
      );
    }
  }

  for (const src of cssSources) {
    const cleanCss = src.css.replace(/\/\*[\s\S]*?\*\//g, " ");

    // Semantic CSS custom properties
    const varMatches = cleanCss.matchAll(
      /(--[a-z0-9_-]+)\s*:\s*([^;\n}]+)/gi
    );
    for (const vm of varMatches) {
      const varName = vm[1] ?? "";
      const role = classifyCssVariableRole(varName);
      if (!role || !vm[2]) continue;
      const hex = parseCssColorToHex(vm[2]);
      pushUniqueColorToken(cssColorTokens, seenColorKeys, role, hex, varName);
    }

    // Targeted selector colors
    const ruleMatches = cleanCss.matchAll(/([^{}@]{1,180})\{([^}]{1,1500})\}/g);
    for (const rm of ruleMatches) {
      const selector = (rm[1] ?? "").trim().toLowerCase();
      const decls = rm[2] ?? "";

      const isBodyOrHtml = /(?:^|[\s,])(?:html|body)(?:$|[\s,.#:])/.test(selector);
      const isHeading = /(?:^|[\s,])(?:h1|h2)(?:$|[\s,.#:])/.test(selector);
      const isCta = /(?:^|[\s,])(?:button|\.btn|a\.button|\[class\*=["']?(?:cta|primary|btn-primary)["']?\]|\.bg-primary)/.test(selector);
      const isHeader = /(?:^|[\s,])(?:header|nav)(?:$|[\s,.#:])/.test(selector);

      if (!isBodyOrHtml && !isHeading && !isCta && !isHeader) continue;

      const bgMatch = decls.match(/background(?:-color)?\s*:\s*([^;\n}!]+)/i);
      const colorMatch = decls.match(/(?:^|;)\s*color\s*:\s*([^;\n}!]+)/i);

      if (isBodyOrHtml) {
        if (bgMatch?.[1]) {
          pushUniqueColorToken(
            cssColorTokens,
            seenColorKeys,
            "page_bg",
            parseCssColorToHex(bgMatch[1]),
            selector.slice(0, 40)
          );
        }
        if (colorMatch?.[1]) {
          pushUniqueColorToken(
            cssColorTokens,
            seenColorKeys,
            "page_ink",
            parseCssColorToHex(colorMatch[1]),
            selector.slice(0, 40)
          );
        }
      }
      if (isHeading && colorMatch?.[1]) {
        pushUniqueColorToken(
          cssColorTokens,
          seenColorKeys,
          "heading_ink",
          parseCssColorToHex(colorMatch[1]),
          selector.slice(0, 40)
        );
      }
      if (isCta && bgMatch?.[1]) {
        pushUniqueColorToken(
          cssColorTokens,
          seenColorKeys,
          "cta_bg",
          parseCssColorToHex(bgMatch[1]),
          selector.slice(0, 40)
        );
      }
      if (isHeader && bgMatch?.[1]) {
        pushUniqueColorToken(
          cssColorTokens,
          seenColorKeys,
          "header_bg",
          parseCssColorToHex(bgMatch[1]),
          selector.slice(0, 40)
        );
      }
    }
  }

  // 5. Real PNG screenshot pixel clusters
  const screenshotPalette = screenshotPng
    ? samplePngDominantColors(screenshotPng)
    : [];

  // Build ordered detectedHexColors strictly from observed signals (NEVER fake #134E8E)
  const orderedHexes: string[] = [];
  const pushHex = (hex: string | undefined) => {
    if (!hex) return;
    if (!orderedHexes.includes(hex)) {
      orderedHexes.push(hex);
    }
  };

  for (const s of screenshotPalette) {
    if (s.saturation >= 0.16) pushHex(s.hex);
  }
  for (const tok of cssColorTokens) {
    if (tok.role === "brand_var" || tok.role === "cta_bg" || tok.role === "meta_theme") {
      pushHex(tok.hex);
    }
  }
  for (const s of screenshotPalette) {
    pushHex(s.hex);
  }
  for (const tok of cssColorTokens) {
    pushHex(tok.hex);
  }

  return {
    detectedFonts,
    displayFontCandidates: displayFontCandidates.slice(0, 6),
    bodyFontCandidates: bodyFontCandidates.slice(0, 6),
    fontStylesheetUrls: fontStylesheetUrls.slice(0, 6),
    fontFaceCss: fontFaceBlocks.join("\n"),
    cssColorTokens,
    screenshotPalette,
    detectedHexColors: orderedHexes.slice(0, 10),
  };
}

export function detectRasterImageMime(
  buf: Buffer
): "image/png" | "image/jpeg" | "image/webp" | null {
  if (
    buf.length >= 4 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47
  ) {
    return "image/png";
  }
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return "image/jpeg";
  }
  if (
    buf.length >= 12 &&
    buf.subarray(0, 4).toString("ascii") === "RIFF" &&
    buf.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return "image/webp";
  }
  return null;
}

export async function fetchSafePublicImageBuffer(
  rawUrl: string,
  opts?: { timeoutMs?: number; maxBytes?: number; minBytes?: number }
): Promise<{
  buffer: Buffer;
  mimeType: "image/png" | "image/jpeg" | "image/webp";
  finalUrl: string;
} | null> {
  const timeoutMs = opts?.timeoutMs ?? 8000;
  const maxBytes = opts?.maxBytes ?? 8 * 1024 * 1024;
  const minBytes = opts?.minBytes ?? 1024;

  let currentUrl = rawUrl.trim();
  if (!isSafePublicHttpUrl(currentUrl)) {
    return null;
  }

  for (let hop = 0; hop <= 2; hop += 1) {
    try {
      const res = await fetch(currentUrl, {
        headers: {
          "User-Agent": "Mozilla/5.0 (compatible; BrandToPostBot/1.0)",
          Accept: "image/jpeg,image/png,image/webp,image/*;q=0.8",
        },
        redirect: "manual",
        signal: AbortSignal.timeout(timeoutMs),
      });

      if (res.status >= 300 && res.status < 400) {
        const loc = res.headers.get("location");
        if (!loc || hop === 2) return null;
        let nextUrl: string;
        try {
          nextUrl = new URL(loc, currentUrl).toString();
        } catch {
          return null;
        }
        if (!isSafePublicHttpUrl(nextUrl)) return null;
        currentUrl = nextUrl;
        continue;
      }

      if (!res.ok) return null;

      const contentType = (res.headers.get("content-type") ?? "").toLowerCase();
      if (
        contentType &&
        (contentType.includes("svg") ||
          contentType.includes("text/html") ||
          contentType.includes("application/json"))
      ) {
        return null;
      }

      const contentLengthHeader = res.headers.get("content-length");
      if (contentLengthHeader) {
        const len = Number.parseInt(contentLengthHeader, 10);
        if (Number.isFinite(len) && (len > maxBytes || len < minBytes)) {
          return null;
        }
      }

      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.byteLength < minBytes || buf.byteLength > maxBytes) {
        return null;
      }

      const mimeType = detectRasterImageMime(buf);
      if (!mimeType) {
        return null;
      }

      return { buffer: buf, mimeType, finalUrl: currentUrl };
    } catch {
      return null;
    }
  }

  return null;
}

function decodeHtmlAttrEntities(raw: string): string {
  return raw
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .trim();
}

function getTagAttr(tag: string, attrName: string): string | undefined {
  const re = new RegExp(
    `(?:^|\\s)${attrName}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`,
    "i"
  );
  const m = tag.match(re);
  const raw = m?.[1] ?? m?.[2] ?? m?.[3];
  return raw ? decodeHtmlAttrEntities(raw) : undefined;
}

function pickHighestSrcsetUrl(srcsetRaw: string): { url: string; width?: number } | null {
  const parts = srcsetRaw
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean);
  let best: { url: string; width: number } | null = null;
  for (const part of parts) {
    const tokens = part.split(/\s+/);
    const url = tokens[0];
    if (!url || url.startsWith("data:") || url.startsWith("blob:")) continue;
    const desc = tokens[1] ?? "";
    const wMatch = desc.match(/^(\d+)w$/i);
    const xMatch = desc.match(/^([\d.]+)x$/i);
    const score = wMatch?.[1]
      ? Number.parseInt(wMatch[1], 10)
      : xMatch?.[1]
        ? Math.round(Number.parseFloat(xMatch[1]) * 1000)
        : 1000;
    if (!best || score > best.width) {
      best = { url, width: score };
    }
  }
  return best;
}

function unwrapNextImageProxy(rawUrl: string, pageUrl: string): string {
  try {
    const resolved = new URL(rawUrl, pageUrl);
    if (resolved.pathname.includes("/_next/image")) {
      const inner = resolved.searchParams.get("url");
      if (inner) {
        return new URL(inner, pageUrl).toString();
      }
    }
    return resolved.toString();
  } catch {
    return rawUrl;
  }
}

function normalizeSiteMediaDedupKey(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    parsed.hash = "";
    const toDelete: string[] = [];
    for (const key of parsed.searchParams.keys()) {
      if (
        key.startsWith("utm_") ||
        key === "fbclid" ||
        key === "gclid" ||
        (parsed.hostname.includes("squarespace-cdn.com") && key === "format")
      ) {
        toDelete.push(key);
      }
    }
    for (const k of toDelete) parsed.searchParams.delete(k);
    return parsed.toString();
  } catch {
    return rawUrl.split("#")[0] ?? rawUrl;
  }
}

function upgradeSquarespaceUrlResolution(resolvedUrl: string): string {
  try {
    const parsed = new URL(resolvedUrl);
    if (parsed.hostname.includes("squarespace-cdn.com")) {
      const fmt = parsed.searchParams.get("format");
      if (!fmt || /^(\d+)w$/i.test(fmt)) {
        const w = fmt ? Number.parseInt(fmt, 10) : 0;
        if (!fmt || w < 1500) {
          parsed.searchParams.set("format", "1500w");
          return parsed.toString();
        }
      }
    }
    return resolvedUrl;
  } catch {
    return resolvedUrl;
  }
}

function isNoisySiteMediaUrlOrTag(urlLower: string, tagAttrsLower: string): boolean {
  if (/\.(svg|ico)(\?|$|#)/i.test(urlLower)) return true;
  if (
    /(favicon|apple-touch-icon|sprite|wordmark|brandmark|logo|badge|emoji|spinner|loader|loading|placeholder|1x1|spacer|pixel|beacon|gravatar)/i.test(
      urlLower
    )
  ) {
    return true;
  }
  if (
    /(verfif?ed[-_+ ]?agency|trust[-_+ ]?seal|award[-_+ ]?badge|clutch[-_+ ]?badge|certified[-_+ ]?badge)/i.test(
      urlLower
    )
  ) {
    return true;
  }
  if (
    /\/(clients|partners|press-logos|press|customers|sponsors|avatars|icons)\//i.test(
      urlLower
    ) ||
    /\/icon[-_]/i.test(urlLower)
  ) {
    return true;
  }
  if (
    /(google-analytics|googletagmanager|doubleclick\.net|facebook\.com\/tr|px\.ads|mc\.yandex|bat\.bing)/i.test(
      urlLower
    )
  ) {
    return true;
  }
  if (
    /(class|id)\s*=\s*["'][^"']*\b(logo|wordmark|favicon|avatar|icon-|sprite|spinner)\b/i.test(
      tagAttrsLower
    )
  ) {
    return true;
  }
  return false;
}

const GENERIC_IMAGE_STEMS = new Set([
  "image",
  "photo",
  "img",
  "picture",
  "hero",
  "banner",
  "cover",
  "thumb",
  "thumbnail",
  "background",
  "bg",
  "default",
  "untitled",
  "screenshot",
  "frame",
  "still",
  "asset",
  "pic",
  "post",
  "slide",
]);

function getSameHostBasenameDedupKey(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl);
    const filename = (parsed.pathname.split("/").pop() ?? "").toLowerCase();
    const stem = filename.replace(/\.(jpe?g|png|webp|avif)$/i, "");
    if (!stem || stem.length < 8 || GENERIC_IMAGE_STEMS.has(stem)) {
      return null;
    }
    return `${parsed.hostname.toLowerCase()}::${filename}`;
  } catch {
    return null;
  }
}

export function extractSiteMediaCandidates(input: {
  html: string;
  pageUrl: string;
  excludeUrls?: string[];
  maxItems?: number;
}): SiteMediaCandidate[] {
  const maxItems = input.maxItems ?? 16;
  const excludeBaseSet = new Set(
    (input.excludeUrls ?? []).map((u) => {
      try {
        const p = new URL(u, input.pageUrl);
        return `${p.origin}${p.pathname}`.toLowerCase();
      } catch {
        return u.split("?")[0]?.split("#")[0]?.toLowerCase() ?? "";
      }
    })
  );

  interface ScoredCandidate {
    candidate: SiteMediaCandidate;
    score: number;
    squarespaceWidth: number;
  }

  const byDedupKey = new Map<string, ScoredCandidate>();

  const registerCandidate = (opts: {
    rawUrl: string | undefined;
    kind: SiteMediaCandidate["kind"];
    altText?: string;
    width?: number;
    height?: number;
    tagAttrsLower?: string;
  }) => {
    const raw = opts.rawUrl?.trim();
    if (!raw || raw.startsWith("data:") || raw.startsWith("blob:")) return;

    const unwrapped = unwrapNextImageProxy(raw, input.pageUrl);
    let resolved: string;
    try {
      resolved = new URL(unwrapped, input.pageUrl).toString();
    } catch {
      return;
    }

    if (!isSafePublicHttpUrl(resolved)) return;

    const baseKeyLower = (() => {
      try {
        const p = new URL(resolved);
        return `${p.origin}${p.pathname}`.toLowerCase();
      } catch {
        return resolved.toLowerCase();
      }
    })();
    if (excludeBaseSet.has(baseKeyLower)) return;

    const urlLower = resolved.toLowerCase();
    if (isNoisySiteMediaUrlOrTag(urlLower, opts.tagAttrsLower ?? "")) return;

    if (
      (opts.width !== undefined && opts.width < 160) ||
      (opts.height !== undefined && opts.height < 120)
    ) {
      return;
    }

    let squarespaceWidth = 0;
    try {
      const p = new URL(resolved);
      const fmt = p.searchParams.get("format");
      if (fmt && /^(\d+)w$/i.test(fmt)) {
        squarespaceWidth = Number.parseInt(fmt, 10);
      }
    } catch {
      // ignore
    }

    const finalUrl = upgradeSquarespaceUrlResolution(resolved);
    const dedupKey = normalizeSiteMediaDedupKey(finalUrl);

    let score =
      opts.kind === "photo"
        ? 60
        : opts.kind === "video_poster"
          ? 52
          : opts.kind === "og_image"
            ? 44
            : 32;
    const cleanAlt = opts.altText?.trim().replace(/\s+/g, " ");
    if (cleanAlt && cleanAlt.length >= 4 && !/^(image|photo|img|picture)$/i.test(cleanAlt)) {
      score += 14;
    }
    if ((opts.width ?? 0) >= 600 || (opts.height ?? 0) >= 400) {
      score += 18;
    }
    if (/\.(jpe?g|webp|png)(\?|$)/i.test(finalUrl)) {
      score += 6;
    }

    const candidate: SiteMediaCandidate = {
      url: finalUrl,
      kind: opts.kind,
      sourcePageUrl: input.pageUrl,
      ...(cleanAlt ? { altText: cleanAlt.slice(0, 200) } : {}),
      ...(opts.width ? { width: opts.width } : {}),
      ...(opts.height ? { height: opts.height } : {}),
    };

    const existing = byDedupKey.get(dedupKey);
    if (
      !existing ||
      score > existing.score ||
      squarespaceWidth > existing.squarespaceWidth
    ) {
      byDedupKey.set(dedupKey, { candidate, score, squarespaceWidth });
    }
  };

  // 1. <img> tags (src, data-src, data-image, data-lazy-src, data-original, srcset)
  const imgTags = input.html.match(/<img\b[^>]*>/gi) ?? [];
  for (const tag of imgTags) {
    const srcsetRaw =
      getTagAttr(tag, "srcset") ?? getTagAttr(tag, "data-srcset");
    const bestFromSrcset = srcsetRaw ? pickHighestSrcsetUrl(srcsetRaw) : null;
    const rawUrl =
      bestFromSrcset?.url ??
      getTagAttr(tag, "data-src") ??
      getTagAttr(tag, "data-image") ??
      getTagAttr(tag, "data-lazy-src") ??
      getTagAttr(tag, "data-original") ??
      getTagAttr(tag, "src");

    const alt = getTagAttr(tag, "alt");
    let width = getTagAttr(tag, "width")
      ? Number.parseInt(getTagAttr(tag, "width")!, 10)
      : undefined;
    let height = getTagAttr(tag, "height")
      ? Number.parseInt(getTagAttr(tag, "height")!, 10)
      : undefined;
    const sqDims = getTagAttr(tag, "data-image-dimensions")?.match(
      /^(\d+)x(\d+)$/i
    );
    if (sqDims) {
      width = Number.parseInt(sqDims[1]!, 10);
      height = Number.parseInt(sqDims[2]!, 10);
    }

    registerCandidate({
      rawUrl,
      kind: "photo",
      altText: alt,
      width: Number.isFinite(width) && (width ?? 0) > 0 ? width : bestFromSrcset?.width,
      height: Number.isFinite(height) && (height ?? 0) > 0 ? height : undefined,
      tagAttrsLower: tag.toLowerCase(),
    });
  }

  // 2. <picture><source srcset="...">
  const sourceTags = input.html.match(/<source\b[^>]*>/gi) ?? [];
  for (const tag of sourceTags) {
    if (/type\s*=\s*["']image\/svg\+xml["']/i.test(tag)) continue;
    const srcsetRaw = getTagAttr(tag, "srcset") ?? getTagAttr(tag, "data-srcset");
    const best = srcsetRaw ? pickHighestSrcsetUrl(srcsetRaw) : null;
    if (best) {
      registerCandidate({
        rawUrl: best.url,
        kind: "photo",
        width: best.width,
        tagAttrsLower: tag.toLowerCase(),
      });
    }
  }

  // 3. <video poster="...">
  const videoTags = input.html.match(/<video\b[^>]*>/gi) ?? [];
  for (const tag of videoTags) {
    const poster = getTagAttr(tag, "poster");
    if (poster) {
      registerCandidate({
        rawUrl: poster,
        kind: "video_poster",
        altText: getTagAttr(tag, "title") ?? getTagAttr(tag, "aria-label"),
        tagAttrsLower: tag.toLowerCase(),
      });
    }
  }

  // 4. Inline style background-image: url(...)
  const bgMatches =
    input.html.matchAll(
      /background-image\s*:\s*url\(\s*['"]?([^'")]+)['"]?\s*\)/gi
    ) ?? [];
  for (const match of bgMatches) {
    if (match[1]) {
      registerCandidate({
        rawUrl: decodeHtmlAttrEntities(match[1]),
        kind: "background",
      });
    }
  }

  // 5. OpenGraph / Twitter meta images
  const metaTags = input.html.match(/<meta\b[^>]*>/gi) ?? [];
  for (const tag of metaTags) {
    const prop = (
      getTagAttr(tag, "property") ??
      getTagAttr(tag, "name") ??
      ""
    ).toLowerCase();
    if (
      prop === "og:image" ||
      prop === "og:image:secure_url" ||
      prop === "twitter:image" ||
      prop === "twitter:image:src"
    ) {
      const content = getTagAttr(tag, "content");
      if (content) {
        registerCandidate({
          rawUrl: content,
          kind: "og_image",
          altText: "Site featured share image",
        });
      }
    }
  }

  const dedupedByBasename = new Map<string, ScoredCandidate>();
  const finalEntries: ScoredCandidate[] = [];

  for (const entry of Array.from(byDedupKey.values()).sort(
    (a, b) => b.score - a.score
  )) {
    const baseKey = getSameHostBasenameDedupKey(entry.candidate.url);
    if (baseKey) {
      const prev = dedupedByBasename.get(baseKey);
      if (prev) {
        if (entry.squarespaceWidth > prev.squarespaceWidth || entry.score > prev.score) {
          const idx = finalEntries.indexOf(prev);
          if (idx >= 0) finalEntries[idx] = entry;
          dedupedByBasename.set(baseKey, entry);
        }
        continue;
      }
      dedupedByBasename.set(baseKey, entry);
    }
    finalEntries.push(entry);
  }

  return finalEntries.slice(0, maxItems).map((entry) => entry.candidate);
}

const GENERIC_OG_SHARE_RE =
  /^(insta|social|og|share|meta|default|card|logo|icon|favicon|minim)\b/i;

export function mergeMultiPageMediaCandidates(
  lists: SiteMediaCandidate[][],
  maxItems = 32
): SiteMediaCandidate[] {
  const rankCandidate = (c: SiteMediaCandidate): number => {
    let score =
      c.kind === "photo"
        ? 60
        : c.kind === "video_poster"
          ? 52
          : c.kind === "background"
            ? 36
            : 28;
    const alt = c.altText?.trim() ?? "";
    if (alt.length >= 4 && !/^(site featured share image|image|photo|img|picture)$/i.test(alt)) {
      score += 14;
    }
    if ((c.width ?? 0) >= 600 || (c.height ?? 0) >= 400) {
      score += 16;
    }
    return score;
  };

  const mergedByKey = new Map<string, SiteMediaCandidate>();
  const seenBasenames = new Map<string, string>();

  for (const list of lists) {
    for (const cand of list) {
      if (!cand?.url || !isSafePublicHttpUrl(cand.url)) continue;
      const dedupKey = normalizeSiteMediaDedupKey(cand.url);
      const baseKey = getSameHostBasenameDedupKey(cand.url);
      const existingByUrl = mergedByKey.get(dedupKey);
      const existingKeyByBase = baseKey ? seenBasenames.get(baseKey) : undefined;
      const targetKey = existingByUrl
        ? dedupKey
        : existingKeyByBase ?? dedupKey;
      const existing = mergedByKey.get(targetKey);
      if (!existing || rankCandidate(cand) > rankCandidate(existing)) {
        mergedByKey.set(targetKey, cand);
        if (baseKey) seenBasenames.set(baseKey, targetKey);
      }
    }
  }

  const all = Array.from(mergedByKey.values()).sort(
    (a, b) => rankCandidate(b) - rankCandidate(a)
  );
  const nonOgCount = all.filter((c) => c.kind !== "og_image").length;

  const filtered =
    nonOgCount >= 2
      ? all.filter((c) => {
          if (c.kind !== "og_image") return true;
          try {
            const filename = new URL(c.url).pathname.split("/").pop() ?? "";
            const stem = filename.replace(/\.[a-z0-9]+$/i, "");
            return !GENERIC_OG_SHARE_RE.test(stem);
          } catch {
            return true;
          }
        })
      : all;

  return filtered.slice(0, maxItems);
}

function normalizeApexHostname(hostname: string): string {
  return hostname.trim().toLowerCase().replace(/^www\./, "");
}

function normalizePageUrlForCrawl(rawUrl: string, baseUrl: string): string | null {
  try {
    const resolved = new URL(rawUrl, baseUrl);
    if (!isSafePublicHttpUrl(resolved.toString())) return null;
    if (normalizeApexHostname(resolved.hostname) !== normalizeApexHostname(new URL(baseUrl).hostname)) {
      return null;
    }
    resolved.hash = "";
    const toDelete: string[] = [];
    for (const key of resolved.searchParams.keys()) {
      if (key.startsWith("utm_") || key === "fbclid" || key === "gclid" || key === "ref") {
        toDelete.push(key);
      }
    }
    for (const key of toDelete) resolved.searchParams.delete(key);
    const cleanPath = resolved.pathname.replace(/\/+$/, "") || "/";
    resolved.pathname = cleanPath;
    return resolved.toString();
  } catch {
    return null;
  }
}

const EXCLUDED_PAGE_EXT_RE =
  /\.(pdf|zip|xml|json|png|jpe?g|webp|gif|svg|ico|mp4|mov|webm|mp3|wav|css|js|mjs|woff2?|ttf|eot|otf)$/i;

const EXCLUDED_PAGE_PATH_RE =
  /(^|\/)(cart|checkout|login|signin|sign-in|signup|sign-up|register|account|profile|privacy|privacy-policy|terms|terms-of-service|legal|cookie|cookies|gdpr|dmca|refund|returns|sitemap|search|wp-admin|wp-json|api|cdn-cgi|feed|rss|tag|author|thank-you|thanks|404|unsubscribe|new-page(?:-\d+)?|draft|test-page|sample-page)(\/|$)/i;

const TIER_1_PATH_WORDS = new Set([
  "work",
  "our-work",
  "projects",
  "project",
  "portfolio",
  "case-studies",
  "case-study",
  "showcase",
  "gallery",
  "clients",
  "customers",
  "stories",
  "reels",
  "films",
  "campaigns",
]);
const TIER_2_PATH_WORDS = new Set([
  "product",
  "products",
  "features",
  "platform",
  "solutions",
  "services",
  "skills",
  "capabilities",
  "offers",
  "studio",
  "what-we-do",
]);
const TIER_3_PATH_WORDS = new Set([
  "about",
  "about-us",
  "company",
  "team",
  "story",
  "mission",
  "who-we-are",
  "culture",
  "founders",
  "leadership",
]);
const TIER_4_PATH_WORDS = new Set([
  "pricing",
  "plans",
  "packages",
  "compare",
  "why-us",
  "results",
  "impact",
  "approach",
  "process",
  "methodology",
]);
const TIER_5_PATH_WORDS = new Set([
  "blog",
  "journal",
  "insights",
  "resources",
  "changelog",
  "news",
  "press",
  "docs",
]);
const LOW_VALUE_PATH_WORDS = new Set([
  "contact",
  "contact-us",
  "careers",
  "jobs",
  "faq",
  "faqs",
  "support",
  "help",
  "demo",
  "book",
]);

export function isCollectionHubPath(pathname: string): boolean {
  const segs = pathname
    .toLowerCase()
    .split("/")
    .map((s) => s.trim())
    .filter(Boolean);
  return segs.some(
    (s) =>
      TIER_1_PATH_WORDS.has(s) ||
      s === "products" ||
      s === "services" ||
      s === "solutions"
  );
}

export function scoreSitePageUrl(
  url: string,
  anchorText?: string,
  source: "nav" | "body" | "footer" | "sitemap" = "body"
): number {
  let pathname = "/";
  try {
    const p = new URL(url);
    pathname = p.pathname.toLowerCase();
  } catch {
    return -1000;
  }

  if (EXCLUDED_PAGE_EXT_RE.test(pathname) || EXCLUDED_PAGE_PATH_RE.test(pathname)) {
    return -1000;
  }

  let score =
    source === "nav" ? 40 : source === "body" ? 20 : source === "footer" ? 10 : -10;

  if (/-website-[a-z0-9]{4,}$/i.test(pathname) || /\/skillz$/i.test(pathname)) {
    score -= 45;
  }

  const segs = pathname.split("/").filter(Boolean);
  const textTokens = (anchorText ?? "")
    .toLowerCase()
    .split(/[^a-z0-9-]+/)
    .filter(Boolean);

  for (const seg of segs) {
    if (TIER_1_PATH_WORDS.has(seg)) score += 55;
    else if (TIER_2_PATH_WORDS.has(seg)) score += 42;
    else if (TIER_3_PATH_WORDS.has(seg)) score += 36;
    else if (TIER_4_PATH_WORDS.has(seg)) score += 28;
    else if (TIER_5_PATH_WORDS.has(seg)) score += 16;
    else if (LOW_VALUE_PATH_WORDS.has(seg)) score -= 18;
  }

  for (const tok of textTokens) {
    if (TIER_1_PATH_WORDS.has(tok)) score += 20;
    else if (TIER_2_PATH_WORDS.has(tok)) score += 14;
    else if (TIER_3_PATH_WORDS.has(tok)) score += 12;
    else if (TIER_4_PATH_WORDS.has(tok)) score += 8;
    else if (LOW_VALUE_PATH_WORDS.has(tok)) score -= 8;
  }

  if (segs.length === 1) score += 14;
  else if (segs.length === 2) score += 8;
  else if (segs.length >= 4) score -= 12;

  return score;
}

export function parseSitemapUrls(xml: string, baseUrl: string): string[] {
  let rootHost = "";
  try {
    rootHost = normalizeApexHostname(new URL(baseUrl).hostname);
  } catch {
    return [];
  }
  const urls: string[] = [];
  const seen = new Set<string>();
  const locMatches = xml.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/gi);
  for (const m of locMatches) {
    const raw = m[1]?.trim();
    if (!raw) continue;
    const normalized = normalizePageUrlForCrawl(raw, baseUrl);
    if (!normalized) continue;
    try {
      const host = normalizeApexHostname(new URL(normalized).hostname);
      if (host !== rootHost || seen.has(normalized)) continue;
      seen.add(normalized);
      urls.push(normalized);
    } catch {
      // ignore
    }
  }
  return urls;
}

export function discoverHighValueSiteLinks(input: {
  html: string;
  pageUrl: string;
  excludeUrls?: string[];
  sitemapUrls?: string[];
  maxLinks?: number;
}): Array<{ url: string; anchorText: string; score: number; source: "nav" | "body" | "footer" | "sitemap" }> {
  const maxLinks = input.maxLinks ?? 16;
  const excludeSet = new Set<string>();
  const addExclude = (u: string) => {
    const norm = normalizePageUrlForCrawl(u, input.pageUrl);
    if (norm) excludeSet.add(norm);
    try {
      const p = new URL(u, input.pageUrl);
      const cleanPath = p.pathname.replace(/\/+$/, "") || "/";
      if (cleanPath === "/" || cleanPath === "/home") {
        p.pathname = "/";
        p.hash = "";
        excludeSet.add(p.toString());
        p.pathname = "/home";
        excludeSet.add(p.toString());
      }
    } catch {
      // ignore
    }
  };
  addExclude(input.pageUrl);
  for (const ex of input.excludeUrls ?? []) {
    addExclude(ex);
  }

  const headerNavRanges: Array<[number, number]> = [];
  for (const m of input.html.matchAll(/<(?:header|nav)\b[\s\S]*?<\/(?:header|nav)>/gi)) {
    if (m.index !== undefined) {
      headerNavRanges.push([m.index, m.index + m[0].length]);
    }
  }
  const footerRanges: Array<[number, number]> = [];
  for (const m of input.html.matchAll(/<footer\b[\s\S]*?<\/footer>/gi)) {
    if (m.index !== undefined) {
      footerRanges.push([m.index, m.index + m[0].length]);
    }
  }

  const inRange = (idx: number, ranges: Array<[number, number]>) =>
    ranges.some(([start, end]) => idx >= start && idx <= end);

  const bestByUrl = new Map<
    string,
    { url: string; anchorText: string; score: number; source: "nav" | "body" | "footer" | "sitemap" }
  >();

  const consider = (
    rawHref: string,
    anchorText: string,
    source: "nav" | "body" | "footer" | "sitemap"
  ) => {
    if (
      !rawHref ||
      rawHref.startsWith("#") ||
      /^(mailto:|tel:|javascript:|data:)/i.test(rawHref)
    ) {
      return;
    }
    const normalized = normalizePageUrlForCrawl(rawHref, input.pageUrl);
    if (!normalized || excludeSet.has(normalized)) return;
    try {
      const p = new URL(normalized);
      if (p.pathname === "/home" && excludeSet.has(`${p.origin}/`)) return;
    } catch {
      return;
    }

    const score = scoreSitePageUrl(normalized, anchorText, source);
    if (score < -100) return;

    const existing = bestByUrl.get(normalized);
    if (!existing || score > existing.score) {
      bestByUrl.set(normalized, {
        url: normalized,
        anchorText: anchorText.slice(0, 80),
        score,
        source,
      });
    }
  };

  for (const match of input.html.matchAll(
    /<a\b([^>]*\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))[^>]*)>([\s\S]*?)<\/a>/gi
  )) {
    const href = decodeHtmlAttrEntities(match[2] ?? match[3] ?? match[4] ?? "");
    const innerText = decodeHtmlAttrEntities(
      (match[5] ?? "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ")
    );
    const idx = match.index ?? 0;
    const source: "nav" | "body" | "footer" = inRange(idx, headerNavRanges)
      ? "nav"
      : inRange(idx, footerRanges)
        ? "footer"
        : "body";
    consider(href, innerText, source);
  }

  for (const smUrl of input.sitemapUrls ?? []) {
    consider(smUrl, "", "sitemap");
  }

  return Array.from(bestByUrl.values())
    .sort((a, b) => b.score - a.score)
    .slice(0, maxLinks);
}

export async function probeSiteMediaCandidates(
  candidates: SiteMediaCandidate[],
  opts?: { maxCount?: number; concurrency?: number; timeoutMs?: number }
): Promise<
  Array<
    SiteMediaCandidate & {
      mimeType: "image/png" | "image/jpeg" | "image/webp";
    }
  >
> {
  const maxCount = opts?.maxCount ?? 16;
  const concurrency = Math.max(1, opts?.concurrency ?? 6);
  const timeoutMs = opts?.timeoutMs ?? 3500;

  const probeOne = async (
    candidate: SiteMediaCandidate
  ): Promise<
    | (SiteMediaCandidate & {
        mimeType: "image/png" | "image/jpeg" | "image/webp";
      })
    | null
  > => {
    if (!isSafePublicHttpUrl(candidate.url)) return null;

    const parseMime = (ct: string): "image/png" | "image/jpeg" | "image/webp" | null => {
      const low = ct.toLowerCase();
      if (low.includes("image/png")) return "image/png";
      if (low.includes("image/webp")) return "image/webp";
      if (low.includes("image/jpeg") || low.includes("image/jpg")) return "image/jpeg";
      return null;
    };

    try {
      const headRes = await fetch(candidate.url, {
        method: "HEAD",
        headers: {
          "User-Agent": "Mozilla/5.0 (compatible; BrandToPostBot/1.0)",
        },
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (headRes.ok && isSafePublicHttpUrl(headRes.url || candidate.url)) {
        const mime = parseMime(headRes.headers.get("content-type") ?? "");
        const clHeader = headRes.headers.get("content-length");
        const contentLen = clHeader ? Number.parseInt(clHeader, 10) : NaN;
        if (mime) {
          if (
            Number.isFinite(contentLen) &&
            (contentLen < 4096 || contentLen > 10 * 1024 * 1024)
          ) {
            return null;
          }
          return { ...candidate, mimeType: mime };
        }
      }

      // Range GET fallback when HEAD returns 403/405/501 or omits content-type
      const getRes = await fetch(candidate.url, {
        method: "GET",
        headers: {
          "User-Agent": "Mozilla/5.0 (compatible; BrandToPostBot/1.0)",
          Range: "bytes=0-4095",
          Accept: "image/jpeg,image/png,image/webp,image/*;q=0.8",
        },
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!getRes.ok || !isSafePublicHttpUrl(getRes.url || candidate.url)) {
        return null;
      }
      const headerMime = parseMime(getRes.headers.get("content-type") ?? "");
      const sliceBuf = Buffer.from(await getRes.arrayBuffer());
      const magicMime = detectRasterImageMime(sliceBuf);
      const resolvedMime = magicMime ?? headerMime;
      if (!resolvedMime || sliceBuf.byteLength < 64) {
        return null;
      }
      return { ...candidate, mimeType: resolvedMime };
    } catch {
      return null;
    }
  };

  const results: Array<
    SiteMediaCandidate & {
      mimeType: "image/png" | "image/jpeg" | "image/webp";
    }
  > = [];

  for (let i = 0; i < candidates.length && results.length < maxCount; i += concurrency) {
    const batch = candidates.slice(i, i + concurrency);
    const settled = await Promise.all(batch.map(probeOne));
    for (const item of settled) {
      if (item && results.length < maxCount) {
        results.push(item);
      }
    }
  }

  return results;
}
