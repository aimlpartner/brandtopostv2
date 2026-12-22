export function WaitlistHeroShowcase() {
  return (
    <div className="space-y-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-xs text-[#0A0A0A]/60">
        <span className="font-mono uppercase tracking-wider text-[11px] font-semibold text-[#0562EF]">
          How your companion works
        </span>
        <span>Brand Brain + Daily Research → Approval-first campaigns.</span>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 rounded-3xl overflow-hidden border border-[#0562EF]/20 shadow-[0_24px_60px_-24px_rgba(5,98,239,0.22)]">
        {/* Left: Your Brand Brain & Daily Research (#0562EF + pure #FFFFFF) */}
        <div className="bg-[#0562EF] text-[#FFFFFF] p-7 sm:p-9 flex flex-col justify-between gap-8 text-left">
          <div className="flex items-center justify-between gap-4">
            <span className="inline-flex items-center gap-2 font-mono text-xs text-[#FFFFFF]">
              <span className="h-2 w-2 rounded-full bg-[#FFFFFF]" />
              Brand Brain · Claude MCP Ready
            </span>

            <span className="rounded-full bg-[#FFFFFF]/15 border border-[#FFFFFF]/25 px-2.5 py-0.5 font-mono text-[10.5px] text-[#FFFFFF]">
              X · FB · LinkedIn
            </span>
          </div>

          <div className="space-y-3 text-sm sm:text-[15px] leading-relaxed text-[#FFFFFF]">
            <p className="font-semibold">
              Daily channel research spotted 2 timely angles for your ICP:
            </p>
            <p className="text-[#FFFFFF]/85">
              • Algorithm shift: short teardown carousels outperforming text on
              LinkedIn this week.
              <br />• Upcoming festival &amp; Q2 news hook aligned with your
              positioning—ready to review.
            </p>
          </div>

          <span className="font-mono text-[11px] uppercase tracking-wider text-[#FFFFFF]/70">
            01 · Brain + Daily Research
          </span>
        </div>

        {/* Right: Ready for your approval (pure #FFFFFF + #0562EF) */}
        <div className="bg-[#FFFFFF] text-[#0A0A0A] p-7 sm:p-9 flex flex-col justify-between gap-6 text-left">
          <span className="font-mono text-xs font-medium text-[#0562EF]">
            Your companion brings it to you
          </span>

          <div className="space-y-3">
            <p className="font-display font-semibold text-xl sm:text-2xl leading-snug text-[#0A0A0A]">
              Timely campaign drafts in your voice—waiting for your sign-off.
            </p>
            <p className="text-sm sm:text-[15px] leading-relaxed text-[#0A0A0A]/65">
              Approve, tweak, or reschedule flexibly. And let your calling
              assistant check in only on the schedule you set—with an optional
              summary beforehand.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <span className="rounded-full bg-[#0562EF] text-[#FFFFFF] px-3 py-1 font-mono text-[11px] font-semibold">
              You stay the boss
            </span>
            <span className="rounded-full bg-[#FFFFFF] border border-[#0562EF]/25 text-[#0562EF] px-3 py-1 font-mono text-[11px] font-medium">
              Nothing forced
            </span>
          </div>
        </div>
      </div>

      <p className="text-center text-xs text-[#0A0A0A]/45">
        Same calm journey for consultants and founders.
      </p>
    </div>
  );
}
