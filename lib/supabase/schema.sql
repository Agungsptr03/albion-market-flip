-- =====================================================================
-- Albion Flip v2 - skema database PostgreSQL (Supabase)
-- Jalankan isi file ini di Supabase > SQL Editor > New query.
-- Aman dijalankan ulang (idempotent).
-- =====================================================================

-- 1. Peluang arbitrase hasil setiap scan --------------------------------
create table if not exists opportunities (
  id              bigserial primary key,
  scan_id         uuid not null,
  region          text not null default 'east',
  item_id         text not null,
  quality         int  not null default 1,
  enchant         int  not null default 0,
  buy_city        text not null,
  sell_city       text not null,
  buy_price       numeric not null,
  sell_price      numeric not null,
  instant_profit  numeric not null default 0,
  order_profit    numeric not null default 0,
  best_profit     numeric not null default 0,
  profit          numeric not null,
  margin_pct      numeric not null,
  best_mode       text,
  transport_cost  numeric not null default 0,
  daily_volume    numeric default 0,
  suggested_qty   int not null default 1,
  total_profit    numeric not null default 0,
  profit_per_hour numeric default 0,
  score           numeric default 0,
  flags           text[] default '{}',
  buy_age_h       numeric,
  sell_age_h      numeric,
  detail          jsonb,
  computed_at     timestamptz not null default now(),
  created_at      timestamptz not null default now()
);

-- Migrasi aman bila tabel versi lama sudah terlanjur dibuat
alter table opportunities add column if not exists enchant int not null default 0;
alter table opportunities add column if not exists instant_profit numeric not null default 0;
alter table opportunities add column if not exists order_profit numeric not null default 0;
alter table opportunities add column if not exists best_profit numeric not null default 0;
alter table opportunities add column if not exists transport_cost numeric not null default 0;
alter table opportunities add column if not exists suggested_qty int not null default 1;
alter table opportunities add column if not exists total_profit numeric not null default 0;
alter table opportunities add column if not exists detail jsonb;
alter table opportunities add column if not exists computed_at timestamptz not null default now();

create index if not exists idx_opportunities_created on opportunities (created_at desc);
create index if not exists idx_opportunities_scan    on opportunities (scan_id);
create index if not exists idx_opportunities_region  on opportunities (region, computed_at desc);
create index if not exists idx_opportunities_score   on opportunities (score desc);

-- 2. Snapshot harga mentah per scan -------------------------------------
create table if not exists market_snapshots (
  id            bigserial primary key,
  scan_id       uuid,
  region        text not null default 'east',
  item_id       text not null,
  city          text not null,
  quality       int  not null default 1,
  sell_min      numeric,
  buy_max       numeric,
  sell_age_h    numeric,
  buy_age_h     numeric,
  captured_at   timestamptz not null default now()
);

create index if not exists idx_snapshots_item on market_snapshots (item_id, city, captured_at desc);
create index if not exists idx_snapshots_time on market_snapshots (captured_at desc);

-- 3. Riwayat harga untuk analisis tren ----------------------------------
create table if not exists price_history (
  id          bigserial primary key,
  region      text not null default 'east',
  item_id     text not null,
  city        text not null,
  quality     int  not null default 1,
  avg_price   numeric not null,
  item_count  numeric not null default 0,
  bucket      timestamptz not null,
  created_at  timestamptz not null default now(),
  constraint uniq_price_history unique (region, item_id, city, quality, bucket)
);

create index if not exists idx_price_history_item on price_history (item_id, city, bucket desc);

-- 4. Sinyal tren / item hype --------------------------------------------
create table if not exists trend_signals (
  id                bigserial primary key,
  region            text not null default 'east',
  item_id           text not null,
  city              text not null,
  quality           int  not null default 1,
  latest_price      numeric,
  avg_price         numeric,
  price_change_pct  numeric,
  volume_change_pct numeric,
  z_score           numeric,
  hype_score        numeric,
  verdict           text,
  created_at        timestamptz not null default now()
);

create index if not exists idx_trend_created on trend_signals (created_at desc);
create index if not exists idx_trend_item    on trend_signals (item_id, created_at desc);

-- 5. Konfigurasi alert ---------------------------------------------------
create table if not exists alerts (
  id               bigserial primary key,
  label            text not null,
  region           text not null default 'east',
  item_ids         text[] not null default '{}',
  min_profit       numeric not null default 5000,
  min_margin_pct   numeric not null default 0,
  min_daily_volume numeric not null default 20,
  webhook_url      text,
  channel          text not null default 'discord',
  cooldown_minutes int  not null default 30,
  last_fired_at    timestamptz,
  enabled          boolean not null default true,
  created_at       timestamptz not null default now()
);

-- 6. Riwayat pengiriman alert -------------------------------------------
create table if not exists alert_log (
  id         bigserial primary key,
  alert_id   bigint references alerts (id) on delete cascade,
  item_id    text,
  payload    jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_alert_log_alert on alert_log (alert_id, created_at desc);

-- 7. View peluang terbaik 24 jam terakhir --------------------------------
create or replace view v_top_opportunities as
select
  item_id,
  buy_city,
  sell_city,
  count(*)                  as kemunculan,
  round(avg(profit))        as rata_profit,
  round(max(profit))        as profit_tertinggi,
  round(avg(margin_pct), 2) as rata_margin,
  round(avg(daily_volume))  as rata_volume,
  max(computed_at)          as terakhir_terlihat
from opportunities
where computed_at > now() - interval '24 hours'
group by item_id, buy_city, sell_city
having count(*) >= 3
order by rata_profit desc;

-- 8. Row Level Security --------------------------------------------------
alter table opportunities    enable row level security;
alter table market_snapshots enable row level security;
alter table price_history    enable row level security;
alter table trend_signals    enable row level security;
alter table alerts           enable row level security;
alter table alert_log        enable row level security;