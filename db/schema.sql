-- mdeyOS People: visitor chibis
-- Run this in the Neon SQL editor, or with `npm run db:migrate`.
-- Safe to run more than once.

create table if not exists visitor_chibis (
  id uuid primary key default gen_random_uuid(),
  browser_hash text not null unique,
  name text not null,
  relation text not null,
  fun_fact text not null default '',
  gender text not null,
  seed integer not null,
  -- Saved custom chibi look (jsonb); null falls back to lookFromSeed(seed).
  look jsonb,
  ip_hash text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint visitor_chibis_name_length
    check (char_length(btrim(name)) between 1 and 24),
  constraint visitor_chibis_fun_fact_length
    check (char_length(fun_fact) <= 140),
  constraint visitor_chibis_relation
    check (relation in ('friend', 'family', 'colleague', 'classmate', 'internet', 'other')),
  constraint visitor_chibis_gender
    check (gender in ('male', 'female')),
  constraint visitor_chibis_seed
    check (seed between 1 and 2147483647)
);

create index if not exists visitor_chibis_created_at_idx
  on visitor_chibis (created_at desc);

-- Existing installs created before customisable chibis need the look column.
alter table visitor_chibis add column if not exists look jsonb;

-- Supports the per-IP registration rate-limit count.
create index if not exists visitor_chibis_ip_hash_idx
  on visitor_chibis (ip_hash, created_at desc)
  where ip_hash is not null;

-- mdeyOS People: public room chat
-- Anyone can read. Only registered chibis can post. Messages are kept when
-- their author's chibi is removed; author_name is the snapshot shown then.

create table if not exists chat_messages (
  id bigint generated always as identity primary key,
  visitor_id uuid references visitor_chibis(id) on delete set null,
  author_name text not null,
  body text not null,
  ip_hash text not null,
  created_at timestamptz not null default now(),
  constraint chat_messages_author_name_length
    check (char_length(btrim(author_name)) between 1 and 24),
  constraint chat_messages_body_length
    check (
      char_length(body) between 1 and 280
      and char_length(btrim(body)) >= 1
    )
);

-- Latest-message reads use the primary key (id). These support the per-chibi
-- and per-IP chat rate-limit checks.
create index if not exists chat_messages_visitor_created_idx
  on chat_messages (visitor_id, created_at desc);

create index if not exists chat_messages_ip_created_idx
  on chat_messages (ip_hash, created_at desc);

-- mdeyOS Working: shared LeetCode activity cache + refresh lease.
-- Raw daily submission counts are stored here so every server instance serves
-- the same snapshot, and only the instance that claims next_attempt_at calls
-- LeetCode. fetched_at is null until the first successful fetch; failures
-- back off by pushing next_attempt_at forward.
create table if not exists leetcode_activity_cache (
  username text primary key,
  counts jsonb,
  fetched_at timestamptz,
  next_attempt_at timestamptz not null default now(),
  failures integer not null default 0,
  last_error text
);

-- mdeyOS Working: owner check-ins for the RAG architectures and Learning System
-- design tiles. A row means that day is marked done; unmarking deletes the row.
-- Days use the owner's local date (Asia/Kolkata).
create table if not exists working_checkins (
  tile text not null,
  day date not null,
  created_at timestamptz not null default now(),
  primary key (tile, day),
  constraint working_checkins_tile
    check (tile in ('rag-architectures', 'system-design'))
);

create index if not exists working_checkins_day_idx
  on working_checkins (day);

-- mdeyOS Admin: owner-only admin credentials + server-side sessions.
-- The CLI (`npm run admin:set-password`) creates/resets admin.users; login
-- creates admin.sessions. No public signup. Passwords are Node scrypt hashes.
create schema if not exists admin;

create table if not exists admin.users (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  password_hash text not null,
  password_updated_at timestamptz not null default now(),
  failed_attempts integer not null default 0,
  locked_until timestamptz,
  last_login_at timestamptz,
  disabled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists admin_users_email_key
  on admin.users (email);

create table if not exists admin.sessions (
  id uuid primary key default gen_random_uuid(),
  admin_id uuid not null references admin.users(id) on delete cascade,
  token_hash text not null unique,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  expires_at timestamptz not null
);

create index if not exists admin_sessions_admin_idx
  on admin.sessions (admin_id);

create index if not exists admin_sessions_expires_idx
  on admin.sessions (expires_at);

-- Attribute check-ins to the admin who last marked them and track updates.
alter table working_checkins
  add column if not exists marked_by uuid references admin.users(id) on delete set null;

alter table working_checkins
  add column if not exists updated_at timestamptz not null default now();

-- mdeyOS Presence: live "online now" visitor counter.
-- Each row is one browser currently (or recently) on the public site; only a
-- SHA-256 hash of a random browser token is stored. Rows whose last_seen_at is
-- older than the active window (45s) are ignored and pruned by heartbeats.
create table if not exists site_presence (
  visitor_hash text primary key,
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);

create index if not exists site_presence_last_seen_idx
  on site_presence (last_seen_at);

-- mdeyOS Presence: all-time unique visitors ledger.
-- One row per browser that has ever been counted; the hash matches the
-- site_presence token. Rows are never pruned. Backfill browsers that were
-- online when this table was introduced.
create table if not exists site_visitors (
  visitor_hash text primary key,
  first_seen_at timestamptz not null default now()
);

insert into site_visitors (visitor_hash, first_seen_at)
select visitor_hash, first_seen_at from site_presence
on conflict (visitor_hash) do nothing;

-- mdeyOS Visits: first-party, anonymous page-view log used by /admin/visitors.
-- One row per tracked page view. Only SHA-256 hashes of the browser token and
-- tab-session token are stored, plus the normalised path, external referrer
-- host, campaign tags, coarse country (ISO-2) and UA-derived device class.
-- No raw IP, User-Agent, full referrer URL or precise location is stored.
create table if not exists site_visits (
  id bigserial primary key,
  visitor_hash text not null,
  session_hash text not null,
  path text not null,
  referrer_host text,
  utm_source text,
  utm_medium text,
  utm_campaign text,
  country text,
  device text,
  browser text,
  os text,
  dwell_ms integer,
  created_at timestamptz not null default now()
);

create index if not exists site_visits_created_at_idx
  on site_visits (created_at);

create index if not exists site_visits_visitor_idx
  on site_visits (visitor_hash, created_at);

-- Per-browser summary columns on the existing all-time ledger. Visitors added
-- by heartbeats alone keep the defaults until their first tracked page view.
alter table site_visitors add column if not exists last_seen_at timestamptz;
alter table site_visitors add column if not exists visits integer not null default 0;
alter table site_visitors add column if not exists pageviews integer not null default 0;
alter table site_visitors add column if not exists first_path text;
alter table site_visitors add column if not exists last_path text;
alter table site_visitors add column if not exists country text;
alter table site_visitors add column if not exists device text;
alter table site_visitors add column if not exists browser text;
alter table site_visitors add column if not exists os text;
alter table site_visitors add column if not exists first_referrer_host text;

-- mdeyOS Presence: single-row owner online status shown as the neon sign in
-- the People room. 'auto' follows admin heartbeats in last_seen_at (online for
-- 90s after the latest beat); 'online' is a manual override that lasts until
-- status_until (null means until changed); 'offline' always shows offline.
create table if not exists owner_presence (
  id text primary key default 'owner',
  status text not null default 'auto',
  status_until timestamptz,
  last_seen_at timestamptz,
  updated_at timestamptz not null default now(),
  constraint owner_presence_status_check check (status in ('auto', 'online', 'offline'))
);
