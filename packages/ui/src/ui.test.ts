import { describe, expect, it } from "vitest";
import { BRANDTOPOST_TOKENS } from "./index";

describe("@brandtopost/ui design tokens", () => {
  it("preserves exact approved BrandToPost editorial palette and sidebar geometry", () => {
    expect(BRANDTOPOST_TOKENS.colors.paper).toBe("#F7F6F2");
    expect(BRANDTOPOST_TOKENS.colors.cobalt).toBe("#134E8E");
    expect(BRANDTOPOST_TOKENS.layout.sidebarWidthPx).toBe(236);
  });
});
