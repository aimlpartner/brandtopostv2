import { describe, expect, it } from "vitest";
import {
  PostDraftJsonSchema,
  QUEUE_CONFIGS,
  TASK_IDS,
  toInngestEventName,
  UsPhoneE164Schema,
  VisualSpecSchema,
  VoiceProfileV6Schema,
} from "./index";

describe("@brandtopost/contracts", () => {
  it("enforces US-only +1 E.164 phone numbers", () => {
    expect(UsPhoneE164Schema.safeParse("+14155552671").success).toBe(true);
    expect(UsPhoneE164Schema.safeParse("+14158904321").success).toBe(true);
    expect(UsPhoneE164Schema.safeParse("+919876543210").success).toBe(false);
    expect(UsPhoneE164Schema.safeParse("4155552671").success).toBe(false);
    expect(UsPhoneE164Schema.safeParse("+19883002336").success).toBe(false);
    expect(UsPhoneE164Schema.safeParse("+19115551234").success).toBe(false);
    expect(UsPhoneE164Schema.safeParse("+12115551234").success).toBe(false);
    expect(UsPhoneE164Schema.safeParse("+15555551234").success).toBe(false);
    expect(UsPhoneE164Schema.safeParse("+14150551234").success).toBe(false);
  });

  it("validates VisualSpec JSON with continuous solved coordinates", () => {
    const spec = VisualSpecSchema.parse({
      version: 1,
      aspectRatio: "4:5",
      visualFamily: "editorial_still_life",
      brandBlendUsed: false,
      palette: {
        paperHex: "#F7F6F2",
        inkHex: "#121210",
        accentHex: "#134E8E",
      },
      fonts: {
        displayFont: "Instrument Serif",
        bodyFont: "Inter",
      },
      authorSignature: "Arjun Mehta",
      slides: [
        {
          slideIndex: 0,
          kind: "single",
          headline: "2 plans beat 5 tiers.",
          supportingText: "Conversions rose 31% in 14 days.",
          layoutMode: "continuous_overlay",
          solvedBox: {
            origin_x: 0.08,
            origin_y: 0.62,
            width: 0.54,
            height: 0.26,
          },
          measuredLuminance: 242,
          textInkHex: "#121210",
          logoCorner: "top_left",
          logoVariant: "monogram",
        },
      ],
    });

    expect(spec.slides).toHaveLength(1);
    expect(spec.slides[0]?.solvedBox.origin_x).toBe(0.08);
  });

  it("validates VoiceProfileV6 and PostDraftJson", () => {
    const voice = VoiceProfileV6Schema.parse({
      vibeLabel: "Blunt & No-BS",
      mobileFormatting: {},
      signatureMoves: ["Short punchy 1-line opener", "Real metric in line 3"],
      hardRules: ["Zero em dashes", "Never start with thrilled"],
    });
    expect(voice.mobileFormatting.targetCharsPerLine).toBe(50);

    const draft = PostDraftJsonSchema.parse({
      hook: "We killed 3 of our 5 pricing tiers on Tuesday.",
      bodyBlocks: [
        "We killed 3 of our 5 pricing tiers on Tuesday.",
        "Enterprise pipeline jumped 31% in 14 days.",
      ],
      fullBodyText:
        "We killed 3 of our 5 pricing tiers on Tuesday.\n\nEnterprise pipeline jumped 31% in 14 days.",
    });
    expect(draft.antiSlopClean).toBe(true);
  });

  it("exposes all 20 Inngest task IDs, event names, and 7 queue configs", () => {
    expect(Object.keys(TASK_IDS)).toHaveLength(20);
    expect(Object.keys(QUEUE_CONFIGS)).toHaveLength(7);
    expect(QUEUE_CONFIGS.publisherBundle.concurrencyLimit).toBe(5);
    expect(toInngestEventName(TASK_IDS.postGenerate)).toBe(
      "brandtopost/post.generate"
    );
  });
});
