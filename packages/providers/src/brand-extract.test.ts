import { deflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import {
  demangleFontFamilyName,
  extractCssAndDomBrandSignals,
  isSafePublicHttpUrl,
  parseCssColorToHex,
  samplePngDominantColors,
} from "./brand-extract";

function makeCrcTable(): Uint32Array {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
}

const CRC_TABLE = makeCrcTable();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    c = (CRC_TABLE[(c ^ (buf[i] ?? 0)) & 0xff] ?? 0) ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const typeBuf = Buffer.from(type, "ascii");
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function buildSyntheticPng(
  width: number,
  height: number,
  pixelAt: (x: number, y: number) => [number, number, number]
): Buffer {
  const stride = width * 3;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y += 1) {
    const rowStart = y * (stride + 1);
    raw[rowStart] = 0; // filter None
    for (let x = 0; x < width; x += 1) {
      const [r, g, b] = pixelAt(x, y);
      const px = rowStart + 1 + x * 3;
      raw[px] = r;
      raw[px + 1] = g;
      raw[px + 2] = b;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", deflateSync(raw)),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

describe("Website Brand Color & Font Extraction", () => {
  it("normalizes CSS colors across hex, rgb/rgba, and hsl notations while dropping transparent colors", () => {
    expect(parseCssColorToHex("#e84c22")).toBe("#E84C22");
    expect(parseCssColorToHex("#1af")).toBe("#11AAFF");
    expect(parseCssColorToHex("#11223300")).toBeNull();
    expect(parseCssColorToHex("#112233FF")).toBe("#112233");
    expect(parseCssColorToHex("rgb(217, 78, 40)")).toBe("#D94E28");
    expect(parseCssColorToHex("rgba(10, 20, 30, 0.1)")).toBeNull();
    expect(parseCssColorToHex("rgb(30 58 52 / 90%)")).toBe("#1E3A34");
    expect(parseCssColorToHex("hsl(0, 100%, 50%)")).toBe("#FF0000");
  });

  it("demangles next/font names and filters generic/icon/fallback font families", () => {
    expect(demangleFontFamilyName("__Plus_Jakarta_Sans_a1b2c3")).toBe(
      "Plus Jakarta Sans"
    );
    expect(demangleFontFamilyName("'Syne'")).toBe("Syne");
    expect(demangleFontFamilyName('"Neue Montreal"')).toBe("Neue Montreal");
    expect(demangleFontFamilyName("__Inter_Fallback_f367f3")).toBeNull();
    expect(demangleFontFamilyName("Font Awesome 6 Free")).toBeNull();
    expect(demangleFontFamilyName("system-ui")).toBeNull();
    expect(demangleFontFamilyName("hsla(var(--black-hsl)")).toBeNull();
    expect(demangleFontFamilyName("6% 6% 6% 6%")).toBeNull();
    expect(demangleFontFamilyName("1)")).toBeNull();
    expect(demangleFontFamilyName("16px")).toBeNull();
    expect(demangleFontFamilyName("700")).toBeNull();
    expect(demangleFontFamilyName("uppercase")).toBeNull();
  });

  it("samples real dominant background, ink, and small vivid CTA accent from PNG pixels", () => {
    const png = buildSyntheticPng(120, 100, (x, y) => {
      // Dark text band
      if (y >= 20 && y <= 28 && x >= 12 && x <= 75) {
        return [26, 25, 23]; // #1A1917
      }
      // Small vivid orange CTA button (~1.8% area)
      if (y >= 42 && y <= 52 && x >= 12 && x <= 32) {
        return [232, 76, 34]; // #E84C22
      }
      // Warm cream background #F4F0E8
      return [244, 240, 232];
    });

    const palette = samplePngDominantColors(png);
    expect(palette.length).toBeGreaterThanOrEqual(3);
    expect(palette[0]?.hex).toBe("#F4F0E8");
    expect(palette[0]?.isBackgroundLikely).toBe(true);
    expect(palette.some((p) => p.hex === "#E84C22" && p.saturation > 0.7)).toBe(true);
    expect(palette.some((p) => p.hex === "#1A1917")).toBe(true);
  });

  it("extracts resolved @font-face rules, heading/body fonts, and semantic CSS color tokens while ignoring --tw defaults", () => {
    const html = `
      <!doctype html>
      <html>
        <head>
          <meta name="theme-color" content="#1e3a34" />
          <link rel="preconnect" href="https://use.typekit.net" />
          <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;700&display=swap" />
        </head>
        <body><h1>Hello</h1></body>
      </html>
    `;
    const signals = extractCssAndDomBrandSignals({
      html,
      pageUrl: "https://example.com/",
      externalStylesheets: [
        {
          url: "https://example.com/assets/app.css",
          css: `
            :root {
              --tw-ring-color: #3b82f6;
              --color-red-500: #ef4444;
              --brand-primary: #d94e28;
              --surface-paper: #f6f1e7;
              --heading-color: hsla(0, 0%, 0%, 1);
              --body-padding: 6% 6% 6% 6%;
              --heading-font-size: 48px;
              --heading-font-font-family: "Space Grotesk", sans-serif;
              --body-font-font-family: "Inter", sans-serif;
            }
            @font-face {
              font-family: "Neue Montreal";
              src: url("../fonts/neue.woff2") format("woff2");
            }
            h1, .hero { font-family: "Neue Montreal", sans-serif; color: #161412; }
            body { font-family: "DM Sans", sans-serif; background-color: #f6f1e7; color: #161412; }
          `,
        },
      ],
    });

    expect(signals.displayFontCandidates).toContain("Space Grotesk");
    expect(signals.displayFontCandidates).toContain("Neue Montreal");
    expect(signals.bodyFontCandidates).toContain("Inter");
    expect(signals.bodyFontCandidates).toContain("DM Sans");
    expect(signals.displayFontCandidates).not.toContain("hsla(0");
    expect(signals.bodyFontCandidates).not.toContain("6% 6% 6% 6%");
    expect(signals.displayFontCandidates).not.toContain("48px");
    expect(signals.fontStylesheetUrls).not.toContain("https://use.typekit.net/");
    expect(signals.fontFaceCss).toContain("https://example.com/fonts/neue.woff2");
    expect(signals.cssColorTokens.some((t) => t.role === "brand_var" && t.hex === "#D94E28")).toBe(true);
    expect(signals.cssColorTokens.some((t) => t.hex === "#EF4444")).toBe(false);
    expect(signals.cssColorTokens.some((t) => t.hex === "#3B82F6")).toBe(false);
  });

  it("blocks localhost, metadata IP, and private-network URLs against SSRF", () => {
    expect(isSafePublicHttpUrl("https://weareminim.com/style.css")).toBe(true);
    expect(isSafePublicHttpUrl("http://127.0.0.1:8080/a.css")).toBe(false);
    expect(isSafePublicHttpUrl("http://localhost:3000/a.css")).toBe(false);
    expect(isSafePublicHttpUrl("http://169.254.169.254/latest/meta-data")).toBe(false);
    expect(isSafePublicHttpUrl("http://10.0.0.1/internal.css")).toBe(false);
    expect(isSafePublicHttpUrl("file:///etc/passwd")).toBe(false);
  });
});
