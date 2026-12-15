/* global Buffer, console, fetch, process */
import { createHmac, randomUUID } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(__dirname, "../../..");

function loadEnvMap() {
  const merged = { ...process.env };
  for (const filename of [".env", ".env.vercel.local"]) {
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

function signAdminJwt(apiKey, apiSecret) {
  const now = Math.floor(Date.now() / 1000);
  const header = Buffer.from(
    JSON.stringify({ alg: "HS256", typ: "JWT" })
  ).toString("base64url");
  const payload = Buffer.from(
    JSON.stringify({
      iss: apiKey,
      sub: "btp_sip_cli",
      nbf: now - 5,
      exp: now + 120,
      jti: randomUUID(),
      sip: { admin: true },
    })
  ).toString("base64url");
  const sig = createHmac("sha256", apiSecret)
    .update(`${header}.${payload}`)
    .digest("base64url");
  return `${header}.${payload}.${sig}`;
}

function parseFlags(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (!arg || !arg.startsWith("--")) continue;
    const eqIdx = arg.indexOf("=");
    if (eqIdx > 0) {
      out[arg.slice(2, eqIdx)] = arg.slice(eqIdx + 1);
      continue;
    }
    const key = arg.slice(2);
    const next = argv[i + 1];
    if (next && !next.startsWith("--")) {
      out[key] = next;
      i += 1;
    } else {
      out[key] = "true";
    }
  }
  return out;
}

function mapTransport(raw) {
  if (!raw) return undefined;
  const norm = raw.trim().toLowerCase();
  switch (norm) {
    case "auto":
      return "SIP_TRANSPORT_AUTO";
    case "udp":
      return "SIP_TRANSPORT_UDP";
    case "tcp":
      return "SIP_TRANSPORT_TCP";
    case "tls":
      return "SIP_TRANSPORT_TLS";
    default:
      return raw.trim();
  }
}

async function callTwirp(host, jwt, method, body) {
  const res = await fetch(`${host}/twirp/livekit.SIP/${method}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${jwt}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = { raw: text };
  }
  if (!res.ok) {
    throw new Error(`Twirp ${method} failed (${res.status}): ${text}`);
  }
  return json;
}

async function printStatus(host, jwt, trunkId) {
  const list = await callTwirp(host, jwt, "ListSIPOutboundTrunk", {
    trunk_ids: [trunkId],
  });
  const items = Array.isArray(list.items) ? list.items : [];
  const item = items.find((t) => t.sip_trunk_id === trunkId) ?? items[0];

  if (!item) {
    console.error(`Outbound SIP trunk ${trunkId} was NOT found on ${host}.`);
    process.exitCode = 1;
    return null;
  }

  const hasUser = Boolean(item.auth_username && item.auth_username.trim());
  const hasPass = Boolean(item.auth_password && item.auth_password.trim());

  console.log("LiveKit Outbound SIP Trunk Status:");
  console.log(`  Trunk ID:       ${item.sip_trunk_id}`);
  console.log(`  Name:           ${item.name || "(unnamed)"}`);
  console.log(`  Address:        ${item.address || "(none)"}`);
  console.log(`  Transport:      ${item.transport || "(default)"}`);
  console.log(
    `  Numbers:        ${Array.isArray(item.numbers) && item.numbers.length > 0 ? item.numbers.join(", ") : "(none)"}`
  );
  console.log(
    `  auth_username:  ${hasUser ? item.auth_username : "(EMPTY - NOT SET)"}`
  );
  console.log(
    `  auth_password:  ${hasPass ? item.auth_password : "(EMPTY - NOT SET)"}`
  );

  if (!hasUser || !hasPass) {
    console.warn("");
    console.warn(
      "WARNING: SIP auth_username / auth_password is NOT set on this LiveKit trunk."
    );
    console.warn(
      "LiveKit Cloud uses dynamic outbound IPs, so Plivo Zentrunk rejects unauthenticated calls."
    );
    console.warn(
      'Run: pnpm --filter @brandtopost/voice-agent sip:configure -- --auth-user "<PLIVO_USER>" --auth-pass "<PLIVO_PASS>"'
    );
  }
  return item;
}

async function main() {
  const [, , command = "status", ...rest] = process.argv;
  const env = loadEnvMap();
  const wsUrl = (env.LIVEKIT_URL || "").trim();
  const apiKey = (env.LIVEKIT_API_KEY || "").trim();
  const apiSecret = (env.LIVEKIT_API_SECRET || "").trim();
  const trunkId = (env.LIVEKIT_US_SIP_TRUNK_ID || "").trim();

  if (!wsUrl || !apiKey || !apiSecret || !trunkId) {
    console.error(
      "Missing LIVEKIT_URL, LIVEKIT_API_KEY, LIVEKIT_API_SECRET, or LIVEKIT_US_SIP_TRUNK_ID."
    );
    process.exit(1);
  }

  const host = wsUrl
    .replace(/^wss:\/\//i, "https://")
    .replace(/^ws:\/\//i, "http://")
    .replace(/\/$/, "");
  const jwt = signAdminJwt(apiKey, apiSecret);

  if (command === "status") {
    await printStatus(host, jwt, trunkId);
    return;
  }

  if (command === "configure") {
    const flags = parseFlags(rest);
    const authUser = (flags["auth-user"] || flags.authUser || "").trim();
    const authPass = (flags["auth-pass"] || flags.authPass || "").trim();
    const transport = mapTransport(flags.transport);
    const country = (flags.country || "").trim();

    if (!authUser || !authPass) {
      console.error(
        'Usage: pnpm --filter @brandtopost/voice-agent sip:configure -- --auth-user "<PLIVO_USER>" --auth-pass "<PLIVO_PASS>" [--transport auto|udp|tcp|tls] [--country US]'
      );
      process.exit(1);
    }

    const update = {
      auth_username: authUser,
      auth_password: authPass,
      ...(transport ? { transport } : {}),
      ...(country ? { destination_country: country } : {}),
    };

    await callTwirp(host, jwt, "UpdateSIPOutboundTrunk", {
      sip_trunk_id: trunkId,
      update,
    });
    console.log(`Updated LiveKit outbound SIP trunk ${trunkId}.`);
    await printStatus(host, jwt, trunkId);
    return;
  }

  console.error(`Unknown command "${command}". Use "status" or "configure".`);
  process.exit(1);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
