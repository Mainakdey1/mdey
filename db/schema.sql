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

-- Supports the per-IP registration rate-limit count.
create index if not exists visitor_chibis_ip_hash_idx
  on visitor_chibis (ip_hash, created_at desc)
  where ip_hash is not null;
