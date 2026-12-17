const CALM_BARS: ReadonlyArray<number> = [
  30, 55, 40, 80, 60, 90, 45, 70, 85, 50, 35, 75, 95, 55, 40, 65, 45, 30,
];

export function WaitlistHeroShowcase() {
  return (
    <div className="space-y-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-xs text-[#0A0A0A]/60">
        <span className="font-mono uppercase tracking-wider text-[11px] font-semibold text-[#0562EF]">
          Product preview
        </span>
        <span>One idea. A complete content workflow.</span>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 rounded-3xl overflow-hidden border border-[#0562EF]/20 shadow-[0_24px_60px_-24px_rgba(5,98,239,0.22)]">
        {/* Left: Your voice note (#0562EF + pure #FFFFFF) */}
        <div className="bg-[#0562EF] text-[#FFFFFF] p-7 sm:p-9 flex flex-col justify-between gap-8 text-left">
          <div className="flex items-center justify-between gap-4">
            <span className="inline-flex items-center gap-2 font-mono text-xs text-[#FFFFFF]">
              <span className="h-2 w-2 rounded-full bg-[#FFFFFF]" />
              Your voice note
            </span>

            <div
              aria-hidden="true"
              className="flex items-center gap-[3px] h-5 w-24"
            >
              {CALM_BARS.map((h, i) => (
                <span
                  key={i}
                  className="flex-1 rounded-full"
                  style={{
                    height: `${h}%`,
                    backgroundColor:
                      i === 5 || i === 12
                        ? "#FFFFFF"
                        : "rgba(255,255,255,0.45)",
                  }}
                />
              ))}
            </div>
          </div>

          <p className="text-base sm:text-[17px] leading-relaxed text-[#FFFFFF]">
            &ldquo;I keep seeing business owners struggle to explain what makes
            them different. They don’t need to post more. They need to
            communicate better.&rdquo;
          </p>

          <span className="font-mono text-[11px] uppercase tracking-wider text-[#FFFFFF]/70">
            01 · Captured thought
          </span>
        </div>

        {/* Right: BrandToPost turns it into (pure #FFFFFF + #0562EF) */}
        <div className="bg-[#FFFFFF] text-[#0A0A0A] p-7 sm:p-9 flex flex-col justify-between gap-6 text-left">
          <span className="font-mono text-xs font-medium text-[#0562EF]">
            BrandToPost turns it into
          </span>

          <div className="space-y-3">
            <p className="font-display font-semibold text-xl sm:text-2xl leading-snug text-[#0A0A0A]">
              More marketing won’t fix a message people don’t understand.
            </p>
            <p className="text-sm sm:text-[15px] leading-relaxed text-[#0A0A0A]/65">
              A useful, founder-style LinkedIn post—developed around your idea
              and brand voice.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <span className="rounded-full bg-[#0562EF] text-[#FFFFFF] px-3 py-1 font-mono text-[11px] font-semibold">
              Brand-aware
            </span>
            <span className="rounded-full bg-[#FFFFFF] border border-[#0562EF]/25 text-[#0562EF] px-3 py-1 font-mono text-[11px] font-medium">
              Ready to review
            </span>
          </div>
        </div>
      </div>

      <p className="text-center text-xs text-[#0A0A0A]/45">
        Illustrative product experience.
      </p>
    </div>
  );
}
