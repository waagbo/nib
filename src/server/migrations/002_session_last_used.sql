-- A session ends 30 days after its last use. The server sets the time from its
-- own clock; sessions from before this count as used now.
alter table sessions add column last_used_at timestamptz not null default now();
alter table sessions alter column last_used_at drop default;
