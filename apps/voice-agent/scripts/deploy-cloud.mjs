/* global URL, console, process */
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(__dirname, "../../..");

const REQUIRED_SECRET_KEYS = [
  "DEEPGRAM_API_KEY",
  "GEMINI_API_KEY",
  "GOOGLE_API_KEY",
  "LIVEKIT_WEBHOOK_SECRET",
  "NEXT_PUBLIC_APP_URL",
];

/**
 * Load environment variables from `.env.vercel.local` (preferred) with `.env` fallback.
 */
function loadEnvMap() {
  const merged = { ...process.env };
  for (const filename of [".env.vercel.local", ".env"]) {
    const filePath = resolve(repoRoot, filename);
    if (!existsSync(filePath)) continue;
    const raw = readFileSync(filePath, "utf8");
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const eq = trimmed.indexOf("=");
      if (eq <= 0) continue;
      const key = trimmed.slice(0, eq).trim();
      let val = trimmed.slice(eq + 1).trim();
      if (
        (val.startsWith('"') && val.endsWith('"')) ||
        (val.startsWith("'") && val.endsWith("'"))
      ) {
        val = val.slice(1, -1);
      }
      if (!merged[key]) {
        merged[key] = val;
      }
    }
  }
  return merged;
}

/**
 * Recursively find the first file matching `filename` inside `dir`.
 */
function findFileRecursive(dir, filename) {
  if (!existsSync(dir)) return null;
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return null;
  }
  for (const entry of entries) {
    const full = join(dir, entry.name);
    if (entry.isFile() && entry.name.toLowerCase() === filename.toLowerCase()) {
      return full;
    }
    if (entry.isDirectory()) {
      const nested = findFileRecursive(full, filename);
      if (nested) return nested;
    }
  }
  return null;
}

/**
 * Locate the LiveKit CLI (`lk`) binary on PATH or standard Windows WinGet paths.
 */
function resolveLkBinary() {
  const pathCheck = spawnSync("lk", ["--version"], {
    stdio: "ignore",
    shell: false,
  });
  if (pathCheck.status === 0) {
    return "lk";
  }

  if (process.platform === "win32") {
    const localAppData = process.env.LOCALAPPDATA ?? "";
    if (localAppData) {
      const linkCandidate = join(
        localAppData,
        "Microsoft",
        "WinGet",
        "Links",
        "lk.exe"
      );
      if (existsSync(linkCandidate)) {
        return linkCandidate;
      }

      const packagesDir = join(
        localAppData,
        "Microsoft",
        "WinGet",
        "Packages"
      );
      if (existsSync(packagesDir)) {
        const dirs = readdirSync(packagesDir, { withFileTypes: true })
          .filter(
            (d) =>
              d.isDirectory() && d.name.startsWith("LiveKit.LiveKitCLI")
          )
          .map((d) => join(packagesDir, d.name));
        for (const pkgDir of dirs) {
          const found = findFileRecursive(pkgDir, "lk.exe");
          if (found) return found;
        }
      }
    }
  }

  return null;
}

/**
 * Derive the LiveKit Cloud project subdomain from `LIVEKIT_URL`.
 */
function deriveSubdomain(livekitUrl) {
  const trimmed = (livekitUrl ?? "").trim();
  if (!trimmed) return "";
  try {
    const parsed = new URL(trimmed.replace(/^wss?:\/\//i, "https://"));
    return parsed.hostname.split(".")[0] ?? "";
  } catch {
    return "";
  }
}

function runInherited(bin, args) {
  return spawnSync(bin, args, {
    cwd: repoRoot,
    stdio: "inherit",
    shell: false,
  });
}

function main() {
  const isDryRun = process.argv.slice(2).includes("--dry-run");
  const lkBin = resolveLkBinary();
  if (!lkBin) {
    console.error(
      "LiveKit CLI (lk) was not found. Install it first:\n  winget install --id LiveKit.LiveKitCLI --accept-source-agreements --accept-package-agreements"
    );
    process.exit(1);
  }

  const envMap = loadEnvMap();
  const subdomain = deriveSubdomain(envMap.LIVEKIT_URL);
  if (!subdomain) {
    console.error(
      "Missing or invalid LIVEKIT_URL in .env.vercel.local or .env (expected wss://<subdomain>.livekit.cloud)."
    );
    process.exit(1);
  }

  const secrets = {
    DEEPGRAM_API_KEY: (envMap.DEEPGRAM_API_KEY ?? "").trim(),
    GEMINI_API_KEY: (envMap.GEMINI_API_KEY ?? "").trim(),
    GOOGLE_API_KEY: (
      envMap.GOOGLE_API_KEY ??
      envMap.GEMINI_API_KEY ??
      ""
    ).trim(),
    LIVEKIT_WEBHOOK_SECRET: (envMap.LIVEKIT_WEBHOOK_SECRET ?? "").trim(),
    NEXT_PUBLIC_APP_URL: (envMap.NEXT_PUBLIC_APP_URL ?? "").trim(),
  };

  const missingKeys = REQUIRED_SECRET_KEYS.filter((key) => !secrets[key]);
  if (missingKeys.length > 0) {
    console.error(
      `Missing required LiveKit Cloud secret keys in .env.vercel.local / .env: ${missingKeys.join(", ")}`
    );
    process.exit(1);
  }

  const mode = existsSync(resolve(repoRoot, "livekit.toml"))
    ? "deploy"
    : "create";

  if (isDryRun) {
    console.log(`lk binary: ${lkBin}`);
    console.log(`target subdomain: ${subdomain}`);
    console.log(`action: ${mode}`);
    console.log(`secret keys: ${REQUIRED_SECRET_KEYS.join(", ")}`);
    return;
  }

  const authCheck = spawnSync(lkBin, ["project", "list"], {
    cwd: repoRoot,
    encoding: "utf8",
    shell: false,
  });

  if (authCheck.status !== 0) {
    const combined = `${authCheck.stdout ?? ""}\n${authCheck.stderr ?? ""}`;
    if (combined.toLowerCase().includes("no user is signed in")) {
      console.log(
        "No LiveKit Cloud user is signed in yet. Opening browser authentication via `lk cloud auth`..."
      );
      const login = runInherited(lkBin, ["cloud", "auth"]);
      if (login.status !== 0) {
        process.exit(login.status ?? 1);
      }
    } else {
      console.error(combined.trim() || "lk project list failed.");
      process.exit(authCheck.status ?? 1);
    }
  }

  const secretArgs = REQUIRED_SECRET_KEYS.flatMap((key) => [
    "--secrets",
    `${key}=${secrets[key]}`,
  ]);

  if (mode === "create") {
    console.log(
      `Creating and deploying LiveKit Cloud agent on subdomain '${subdomain}'...`
    );
    console.log(
      'Note: If prompted "Select secrets file", pick [none] — your 5 secrets from .env.vercel.local are already passed via --secrets.'
    );
    const created = runInherited(lkBin, [
      "agent",
      "create",
      "--skip-sdk-check",
      "--subdomain",
      subdomain,
      ...secretArgs,
    ]);
    if (created.status !== 0) {
      process.exit(created.status ?? 1);
    }
  } else {
    console.log(
      `Updating secrets and deploying LiveKit Cloud agent on subdomain '${subdomain}'...`
    );
    const updated = runInherited(lkBin, [
      "agent",
      "update-secrets",
      ...secretArgs,
    ]);
    if (updated.status !== 0) {
      process.exit(updated.status ?? 1);
    }
    const deployed = runInherited(lkBin, [
      "agent",
      "deploy",
      "--skip-sdk-check",
    ]);
    if (deployed.status !== 0) {
      process.exit(deployed.status ?? 1);
    }
  }

  const statusRes = runInherited(lkBin, ["agent", "status"]);
  if (statusRes.status !== 0) {
    process.exit(statusRes.status ?? 1);
  }
}

main();
