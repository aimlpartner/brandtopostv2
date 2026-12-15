import { Suspense } from "react";
import { sendMagicLinkAction, startGoogleOAuthAction } from "./actions";

async function LoginStatusBanner(props: {
  searchParams: Promise<{
    sent?: string;
    error?: string;
    preview?: string;
    logged_out?: string;
  }>;
}) {
  const params = await props.searchParams;

  if (params.logged_out === "1") {
    return (
      <div className="rounded-xl border border-rule bg-surface px-4 py-3 text-xs text-ink-soft">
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
              className="font-mono text-[11px] text-cobalt underline"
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
  }>;
}) {
  return (
    <div
      className="min-h-screen flex flex-col justify-between bg-paper text-ink px-6 py-8"
      style={{
        backgroundImage:
          "radial-gradient(circle at 14% 0%, rgba(13,148,136,0.07), transparent 38%), radial-gradient(circle at 92% 4%, rgba(244,63,94,0.05), transparent 34%), radial-gradient(circle at 88% 96%, rgba(14,165,233,0.06), transparent 40%)",
      }}
    >
      <header className="max-w-5xl w-full mx-auto flex items-center justify-between">
        <a
          href="/"
          className="flex items-center gap-2.5 text-xs font-semibold tracking-[0.2em] uppercase text-ink"
        >
          <img
            src="/b2plogo.png"
            alt="BrandToPost logo"
            width={24}
            height={24}
            className="w-6 h-6 object-contain shrink-0"
          />
          <span>BrandToPost</span>
        </a>
        <span className="text-[11px] font-mono text-muted">
          LinkedIn Personal Brand OS
        </span>
      </header>

      <main className="flex-1 flex items-center justify-center py-10">
        <div className="w-full max-w-md bg-[#F6FBFB] border border-rule rounded-2xl p-7 space-y-6 shadow-[0_24px_60px_-28px_rgba(15,27,36,0.14)]">
          <div className="space-y-1.5 text-center">
            <img
              src="/b2plogo.png"
              alt="BrandToPost"
              width={44}
              height={44}
              className="w-11 h-11 mx-auto mb-3 object-contain"
            />
            <span className="text-[11px] font-medium uppercase tracking-[0.18em] text-cobalt">
              Welcome Back
            </span>
            <h1 className="serif-display text-4xl font-normal text-ink leading-tight">
              Sign in to your workspace
            </h1>
            <p className="text-xs text-ink-soft">
              Continue with Google or get a passwordless sign-in link.
            </p>
          </div>

          <Suspense fallback={null}>
            <LoginStatusBanner searchParams={props.searchParams} />
          </Suspense>

          <form action={startGoogleOAuthAction}>
            <button
              type="submit"
              className="w-full py-3 px-4 rounded-xl bg-ink hover:bg-cobalt text-paper text-xs font-semibold transition-colors flex items-center justify-center gap-2.5 cursor-pointer"
            >
              <span>Continue with Google</span>
            </button>
          </form>

          <div className="relative flex items-center justify-center">
            <div className="border-t border-rule w-full" />
            <span className="bg-[#F6FBFB] px-3 text-[11px] text-muted">or</span>
            <div className="border-t border-rule w-full" />
          </div>

          <form action={sendMagicLinkAction} className="space-y-3">
            <div>
              <label
                htmlFor="email"
                className="block text-[11px] font-medium text-muted mb-1"
              >
                Email address
              </label>
              <input
                id="email"
                name="email"
                type="email"
                required
                placeholder="you@company.com"
                className="w-full rounded-xl border border-rule bg-paper/50 px-3.5 py-2.5 text-xs text-ink focus:outline-none focus:border-ink"
              />
            </div>
            <button
              type="submit"
              className="w-full py-2.5 px-4 rounded-xl border border-rule bg-surface hover:border-ink text-xs font-medium text-ink transition-colors cursor-pointer"
            >
              Send Magic Link →
            </button>
          </form>
        </div>
      </main>

      <footer className="max-w-5xl w-full mx-auto text-center text-[11px] text-muted">
        Individual personal LinkedIn profiles · Zero generic AI slop
      </footer>
    </div>
  );
}
