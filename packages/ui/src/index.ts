export const BRANDTOPOST_TOKENS = {
  colors: {
    paper: "#F7F6F2",
    sidebar: "#F0EFEA",
    surface: "#EAE8E1",
    ink: "#121210",
    inkSoft: "#4A4945",
    muted: "#7A7872",
    rule: "#E2E0D8",
    cobalt: "#134E8E",
    linkedin: "#0A66C2",
  },
  fonts: {
    serif: '"Instrument Serif", Georgia, serif',
    sans: '"Inter", -apple-system, BlinkMacSystemFont, sans-serif',
    mono: '"JetBrains Mono", ui-monospace, SFMono-Regular, monospace',
  },
  layout: {
    sidebarWidthPx: 236,
    settingsMaxWidthClass: "max-w-2xl mx-auto",
  },
} as const;

export interface CustomMenuOption<T extends string = string> {
  value: T;
  label: string;
  description?: string;
}
