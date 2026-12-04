export default function Home() {
  return (
    <div className="min-h-screen flex flex-col justify-between bg-paper text-ink">
      <header className="w-full border-b border-rule/80 bg-paper/95 sticky top-0 z-20">
        <div className="max-w-5xl mx-auto px-6 h-14 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <span className="w-6 h-6 rounded-md bg-ink text-paper font-serif text-xs font-semibold flex items-center justify-center">
              B
            </span>
            <span className="text-xs font-semibold tracking-[0.2em] uppercase text-ink">
              BrandToPost
            </span>
            <span className="hidden sm:inline-block text-[10px] font-medium px-2.5 py-0.5 rounded-full bg-surface text-ink-soft border border-rule">
              v2 Production Monorepo
            </span>
          </div>

          <nav className="flex items-center gap-4 text-xs font-medium">
            <a
              href="/demo/onboarding"
              className="text-ink-soft hover:text-ink transition-colors"
            >
              Onboarding Prototype
            </a>
            <a
              href="/demo/workspace"
              className="text-ink-soft hover:text-ink transition-colors"
            >
              Workspace Prototype
            </a>
            <a
              href="/login"
              className="px-3.5 py-1.5 rounded-lg bg-ink hover:bg-cobalt text-paper transition-colors"
            >
              Sign In →
            </a>
          </nav>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-6 py-12">
        <div className="w-full max-w-4xl text-center space-y-6">
          <div className="text-[11px] font-mono uppercase tracking-[0.18em] text-cobalt">
            LinkedIn Personal &amp; Company Brand OS
          </div>
          <h1 className="serif-display text-4xl sm:text-5xl font-normal text-ink leading-[1.1]">
            From 2-minute voice notes &amp; brand DNA to Native-grade LinkedIn
            posts.
          </h1>
          <p className="text-sm text-ink-soft max-w-2xl mx-auto leading-relaxed">
            Strict Ports &amp; Adapters monorepo powered by Next.js, Trigger.dev,
            LiveKit US Voice, Drizzle + pgvector, and Cloudflare Browser
            Rendering.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <a
              href="/login"
              className="px-6 py-3 rounded-xl bg-ink hover:bg-cobalt text-paper text-xs font-semibold transition-colors"
            >
              Sign In &amp; Start Onboarding →
            </a>
            <a
              href="/demo/onboarding"
              className="px-5 py-3 rounded-xl border border-rule bg-white hover:border-ink text-xs font-medium text-ink transition-colors"
            >
              Reference: Onboarding HTML
            </a>
            <a
              href="/demo/workspace"
              className="px-5 py-3 rounded-xl border border-rule bg-white hover:border-ink text-xs font-medium text-ink transition-colors"
            >
              Reference: Workspace HTML
            </a>
          </div>
        </div>
      </main>

      <footer className="w-full py-3.5 px-6 border-t border-rule/70">
        <div className="max-w-5xl mx-auto flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted">
          <span>BrandToPost v2 · Voice-First LinkedIn Content &amp; Editorial Visual Engine</span>
          <span className="font-mono text-[10px]">Personal LinkedIn Profiles · Free Remote MCP</span>
        </div>
      </footer>
    </div>
  );
}
