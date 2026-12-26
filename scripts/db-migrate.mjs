// Applies db/schema.sql to the database in DATABASE_URL (from .env.local or the
// process environment). Run with: npm run db:migrate

import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { neon } from "@neondatabase/serverless";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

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

loadEnvFile(resolve(root, ".env.local"));

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("DATABASE_URL is not set. Add it to .env.local first.");
  process.exit(1);
}

const sql = neon(url);
const schema = readFileSync(resolve(root, "db/schema.sql"), "utf8");

// Strip comments, then split on semicolons. The schema only has simple
// statements (no dollar-quoted bodies), so this is enough.
const statements = schema
  .split(/\r?\n/)
  .filter((line) => !line.trim().startsWith("--"))
  .join("\n")
  .split(";")
  .map((statement) => statement.trim())
  .filter(Boolean);

try {
  for (const statement of statements) {
    await sql.query(statement);
  }
  const tables = [
    { schema: "public", table: "visitor_chibis" },
    { schema: "public", table: "chat_messages" },
    { schema: "public", table: "leetcode_activity_cache" },
    { schema: "public", table: "working_checkins" },
    { schema: "admin", table: "users" },
    { schema: "admin", table: "sessions" },
  ];
  for (const { schema: tableSchema, table } of tables) {
    const rows = await sql`
      select column_name
      from information_schema.columns
      where table_schema = ${tableSchema}
        and table_name = ${table}
      order by ordinal_position
    `;
    console.log(
      `Migration applied. ${tableSchema}.${table} columns: ${rows
        .map((row) => row.column_name)
        .join(", ")}`,
    );
  }
} catch (error) {
  console.error("Migration failed:", error);
  process.exit(1);
}
