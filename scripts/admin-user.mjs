// Create or reset the single admin account for /admin.
//
// Usage:
//   npm run admin:set-password -- --email you@example.com
//   npm run admin:set-password -- --email you@example.com --password-stdin
//
// Tooling only: never imported by app code, so it is never bundled or exposed
// at runtime. Reads DATABASE_URL from .env.local / the environment, stores a
// salted scrypt hash and revokes all existing sessions for the account.

import { randomBytes, scrypt as scryptCallback } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { createInterface } from "node:readline";
import { Writable } from "node:stream";
import { fileURLToPath } from "node:url";
import { neon } from "@neondatabase/serverless";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const SCRYPT_N = 32768;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const KEY_LENGTH = 64;
const SCRYPT_MAXMEM = 128 * 1024 * 1024;
const MIN_PASSWORD_LENGTH = 12;
const MAX_PASSWORD_LENGTH = 256;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function loadEnvFile(path) {
  let text;
  try {
    text = readFileSync(path, "utf8");
  } catch {
    return;
  }
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    let value = line.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (!(key in process.env)) process.env[key] = value;
  }
}

function parseArgs(argv) {
  const args = { email: null, passwordStdin: false, help: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--email") {
      args.email = argv[i + 1] ?? null;
      i += 1;
    } else if (arg.startsWith("--email=")) {
      args.email = arg.slice("--email=".length);
    } else if (arg === "--password-stdin") {
      args.passwordStdin = true;
    } else if (arg === "--help" || arg === "-h") {
      args.help = true;
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }
  return args;
}

function normalizeEmail(raw) {
  return String(raw ?? "").trim().toLowerCase();
}

function isValidEmail(email) {
  return (
    email.length >= 3 &&
    email.length <= 254 &&
    EMAIL_PATTERN.test(email)
  );
}

function scryptAsync(password, salt, keyLength) {
  return new Promise((resolve, reject) => {
    scryptCallback(
      password,
      salt,
      keyLength,
      { N: SCRYPT_N, r: SCRYPT_R, p: SCRYPT_P, maxmem: SCRYPT_MAXMEM },
      (error, derivedKey) => {
        if (error) reject(error);
        else resolve(derivedKey);
      },
    );
  });
}

async function hashPassword(password) {
  const salt = randomBytes(16);
  const derived = await scryptAsync(password, salt, KEY_LENGTH);
  return `scrypt$${SCRYPT_N}$${SCRYPT_R}$${SCRYPT_P}$${salt.toString("base64url")}$${Buffer.from(derived).toString("base64url")}`;
}

function promptVisible(question) {
  return new Promise((resolve, reject) => {
    const rl = createInterface({
      input: process.stdin,
      output: process.stdout,
      terminal: true,
    });
    rl.on("SIGINT", () => {
      rl.close();
      reject(new Error("Cancelled."));
    });
    rl.question(question, (answer) => {
      rl.close();
      resolve(answer);
    });
  });
}

/** Read a line from a TTY without echoing the typed characters. */
function promptHidden(question) {
  return new Promise((resolve, reject) => {
    const muted = new Writable({
      write(_chunk, _encoding, callback) {
        callback();
      },
    });
    const rl = createInterface({
      input: process.stdin,
      output: muted,
      terminal: true,
    });
    let settled = false;
    const finish = (callback, value) => {
      if (settled) return;
      settled = true;
      rl.close();
      process.stdout.write("\n");
      callback(value);
    };
    rl.on("SIGINT", () => finish(reject, new Error("Cancelled.")));
    process.stdout.write(question);
    rl.question("", (answer) => finish(resolve, answer));
  });
}

async function readPasswordFromStdin() {
  const chunks = [];
  for await (const chunk of process.stdin) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  return Buffer.concat(chunks)
    .toString("utf8")
    .replace(/\r?\n$/, "");
}

function printHelp() {
  console.log(`Usage: npm run admin:set-password -- --email you@example.com [--password-stdin]

Creates the admin account for /admin, or resets its password and revokes all
of its sessions. The password is prompted for without echo (or piped with
--password-stdin) and must be at least ${MIN_PASSWORD_LENGTH} characters.

Requires DATABASE_URL (from .env.local or the environment) and the admin
tables from \`npm run db:migrate\`.`);
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    printHelp();
    return;
  }

  loadEnvFile(resolve(root, ".env.local"));

  if (!process.env.DATABASE_URL) {
    throw new Error(
      "DATABASE_URL is not set. Add it to .env.local or the environment first.",
    );
  }

  const interactive = Boolean(process.stdin.isTTY);
  let rawEmail = args.email;
  if (!rawEmail) {
    if (!interactive) {
      throw new Error("Pass --email when stdin is not a terminal.");
    }
    rawEmail = await promptVisible("Admin email: ");
  }
  const email = normalizeEmail(rawEmail);
  if (!isValidEmail(email)) {
    throw new Error("Enter a valid email address.");
  }

  let password;
  if (args.passwordStdin) {
    password = await readPasswordFromStdin();
    if (password.length === 0) {
      throw new Error("No password received on stdin.");
    }
  } else {
    if (!interactive) {
      throw new Error(
        "Password prompting needs a terminal. Use --password-stdin when piping input.",
      );
    }
    const first = await promptHidden(
      `Admin password for ${email} (min ${MIN_PASSWORD_LENGTH} chars): `,
    );
    if (first.length === 0) throw new Error("Password cannot be empty.");
    if (first.length > MAX_PASSWORD_LENGTH) {
      throw new Error(
        `Password must be ${MAX_PASSWORD_LENGTH} characters or fewer.`,
      );
    }
    if (first.length < MIN_PASSWORD_LENGTH) {
      throw new Error(
        `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`,
      );
    }
    const confirmation = await promptHidden("Confirm password: ");
    if (first !== confirmation) throw new Error("Passwords did not match.");
    password = first;
  }
  if (password.length > MAX_PASSWORD_LENGTH) {
    throw new Error(
      `Password must be ${MAX_PASSWORD_LENGTH} characters or fewer.`,
    );
  }
  if (password.length < MIN_PASSWORD_LENGTH) {
    throw new Error(
      `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`,
    );
  }

  const sql = neon(process.env.DATABASE_URL);
  const tables = await sql`
    select to_regclass('admin.users')::text as users,
           to_regclass('admin.sessions')::text as sessions
  `;
  if (!tables[0]?.users || !tables[0]?.sessions) {
    throw new Error(
      "Admin tables are missing. Run `npm run db:migrate` first.",
    );
  }

  const existing = await sql`
    select id from admin.users where email = ${email} limit 1
  `;
  const passwordHash = await hashPassword(password);
  const saved = await sql`
    insert into admin.users
      (email, password_hash, password_updated_at, failed_attempts,
       locked_until, disabled_at, updated_at)
    values
      (${email}, ${passwordHash}, now(), 0, null, null, now())
    on conflict (email) do update
      set password_hash = excluded.password_hash,
          password_updated_at = now(),
          failed_attempts = 0,
          locked_until = null,
          disabled_at = null,
          updated_at = now()
    returning id
  `;
  const adminId = saved[0]?.id;
  if (!adminId) throw new Error("Could not save the admin account.");

  const revoked = await sql`
    delete from admin.sessions where admin_id = ${adminId} returning id
  `;

  console.log(
    existing.length > 0
      ? `Password updated for ${email}.`
      : `Admin account created for ${email}.`,
  );
  console.log(
    `Revoked ${revoked.length} existing session${revoked.length === 1 ? "" : "s"}.`,
  );
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
