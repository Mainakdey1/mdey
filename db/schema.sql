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
