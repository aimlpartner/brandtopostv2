import { Suspense } from "react";
import { sanitizeInternalRedirectPath } from "../../../lib/route-gate";
import { LoginShowcase } from "./_components/login-showcase";
import { sendMagicLinkAction, startGoogleOAuthAction } from "./actions";

async function NextRedirectHiddenInput(props: {
  searchParams: Promise<{ next?: string }>;
}) {
  const params = await props.searchParams;
  const safeNext = sanitizeInternalRedirectPath(params.next);
  if (!safeNext) {
    return null;
  }
  return <input type="hidden" name="next" value={safeNext} />;
}

async function LoginStatusBanner(props: {
  searchParams: Promise<{
    sent?: string;
    error?: string;
    preview?: string;
    logged_out?: string;
    account_deleted?: string;
  }>;
}) {
  const params = await props.searchParams;

  if (params.account_deleted === "1") {
    return (
      <div className="rounded-xl border border-rule bg-sidebar px-4 py-3 text-xs text-ink-soft">
        Your account and workspace data have been permanently deleted.
      </div>
    );
  }

  if (params.logged_out === "1") {
    return (
      <div className="rounded-xl border border-rule bg-sidebar px-4 py-3 text-xs text-ink-soft">
        You&apos;ve been signed out cleanly. Sign back in anytime below.
      </div>
    );
  }

  if (params.error === "google_setup") {
    return (
      <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
        Google OAuth client credentials aren&apos;t added in Supabase Auth yet — enter your email below to sign in instantly via Magic Link.
      </div>
    );
  }

  if (params.error === "invalid_email") {
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800">
        Please enter a valid work or personal email address.
      </div>
    );
  }

  if (params.sent === "1") {
    return (
      <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-900 space-y-1.5">
        <div className="font-medium">Check your inbox for your sign-in link.</div>
        {params.preview ? (
          <div>
            <a
              href={params.preview}
              className="font-mono text-[11px] text-[#0562EF] underline"
            >
              Click here to sign in immediately →
            </a>
          </div>
        ) : null}
      </div>
    );
  }

  return null;
}

export default function LoginPage(props: {
  searchParams: Promise<{
    sent?: string;
    error?: string;
    preview?: string;
    logged_out?: string;
    account_deleted?: string;
    next?: string;
  }>;
}) {
  return (
    <div
      className="min-h-screen grid grid-cols-1 lg:grid-cols-12 bg-paper text-ink"
      style={{
        backgroundImage:
          "radial-gradient(circle at 8% 4%, rgba(5,98,239,0.08), transparent 36%), radial-gradient(circle at 38% 12%, rgba(5,98,239,0.05), transparent 34%), radial-gradient(circle at 10% 94%, rgba(5,98,239,0.04), transparent 38%)",
      }}
    >
      {/* Left Column — Unboxed Editorial Sign-In Flow */}
      <div className="lg:col-span-5 flex flex-col justify-between px-6 sm:px-10 lg:px-12 py-8">
        <header className="w-full max-w-[420px] mx-auto flex items-center justify-between gap-4">
          <a
            href="/"
            className="flex items-center gap-2 text-ink"
          >
            <img
              src="/b2plogo.png"
              alt="BrandToPost logo"
              width={24}
              height={24}
              className="w-6 h-6 object-contain shrink-0 rounded-md"
            />
            <span className="font-display text-[15px] font-semibold">
              BrandToPost
            </span>
          </a>

          <a
            href="/"
            className="text-xs font-medium text-ink-soft hover:text-ink transition-colors"
          >
            ← Back home
          </a>
        </header>

        <main className="w-full max-w-[380px] mx-auto my-auto py-10 space-y-6">
          <div className="space-y-2.5">
            <span className="inline-block text-[11px] font-semibold uppercase tracking-[0.18em] text-[#0562EF]">
              Welcome Back
            </span>
            <h1 className="font-display text-[42px] sm:text-[46px] font-semibold text-ink leading-[1.04] pb-1">
              Sign in to <span className="text-[#0562EF]">your studio.</span>
            </h1>
            <p className="text-[13px] text-ink-soft leading-relaxed">
              Your marketing companion is ready — you stay the boss.
            </p>
          </div>

          <Suspense fallback={null}>
            <LoginStatusBanner searchParams={props.searchParams} />
          </Suspense>

          <form action={startGoogleOAuthAction}>
            <Suspense fallback={null}>
              <NextRedirectHiddenInput searchParams={props.searchParams} />
            </Suspense>
            <button
              type="submit"
              className="w-full py-3.5 px-4 rounded-xl bg-[#0562EF] hover:bg-[#0452C9] text-white text-xs font-semibold transition-colors flex items-center justify-center gap-2.5 shadow-[0_14px_30px_-14px_rgba(5,98,239,0.45)] cursor-pointer"
            >
              <svg
                aria-hidden="true"
                className="w-4 h-4 shrink-0"
                viewBox="0 0 24 24"
              >
                <path
                  fill="#4285F4"
                  d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09Z"
                />
                <path
                  fill="#34A853"
                  d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23Z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62Z"
                />
                <path
                  fill="#EA4335"
                  d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53Z"
                />
              </svg>
              <span>Continue with Google</span>
            </button>
          </form>

          <div className="flex items-center gap-3">
            <div className="h-px flex-1 bg-rule" />
            <span className="text-[11px] font-mono uppercase tracking-[0.14em] text-muted">
              or
            </span>
            <div className="h-px flex-1 bg-rule" />
          </div>

          <form action={sendMagicLinkAction} className="space-y-3.5">
            <Suspense fallback={null}>
              <NextRedirectHiddenInput searchParams={props.searchParams} />
            </Suspense>
            <div>
              <label
                htmlFor="email"
                className="block text-[11px] font-medium text-ink-soft mb-1.5"
              >
                Email address
              </label>
              <input
                id="email"
                name="email"
                type="email"
                required
                placeholder="you@company.com"
                className="w-full rounded-xl border border-rule bg-white px-3.5 py-2.5 text-xs text-ink placeholder:text-muted/80 focus:outline-none focus:border-[#0562EF] focus:ring-2 focus:ring-[#0562EF]/15 transition-all"
              />
            </div>
            <button
              type="submit"
              className="w-full py-2.5 px-4 rounded-xl border border-rule bg-white hover:border-ink hover:bg-surface/60 text-xs font-medium text-ink transition-colors cursor-pointer"
            >
              Send Magic Link →
            </button>
          </form>
        </main>

        <footer className="w-full max-w-[420px] mx-auto text-[11px] text-muted">
          Your Brand Brain · Daily channel research · Nothing forced
        </footer>
      </div>

      {/* Right Column — Colorful Interactive Studio Showcase */}
      <div className="lg:col-span-7 p-4 sm:p-6 lg:p-5 flex">
        <LoginShowcase />
      </div>
    </div>
  );
}
