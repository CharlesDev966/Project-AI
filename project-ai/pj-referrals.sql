-- =====================================================================
-- Project AI: accounts, paid access and referral tracking
-- Run once in Supabase > SQL Editor. Safe to run again.
-- Shares the referral tables NUASA Library already uses, so both sites
-- count into the same referral list and the same admin panel.
-- =====================================================================

-- ---------- referral tables (created only if missing) ----------
create table if not exists referral_codes (
  code text primary key,
  user_id uuid unique references auth.users on delete cascade,
  name text, email text, payout text,
  created_at timestamptz default now()
);
create table if not exists referral_clicks (
  id bigint generated always as identity primary key,
  code text, created_at timestamptz default now()
);
create table if not exists referrals (
  id bigint generated always as identity primary key,
  referrer_code text not null,
  referee_id uuid not null references auth.users on delete cascade,
  reward int default 10000,
  status text default 'pending',
  created_at timestamptz default now()
);
-- first referrer wins: one row per referred person
do $$ begin
  create unique index if not exists referrals_referee_uq on referrals (referee_id);
exception when others then
  raise notice 'Could not add the one-referrer-per-person index (duplicates exist). Clean them up, then run again.';
end $$;

-- ---------- paid access and payment claims ----------
create table if not exists pj_access (
  user_id uuid primary key references auth.users on delete cascade,
  plan text not null,
  expires_at timestamptz not null,
  granted_at timestamptz default now()
);
create table if not exists pj_payments (
  id bigint generated always as identity primary key,
  user_id uuid references auth.users on delete cascade default auth.uid(),
  email text, plan text, amount int, note text,
  status text default 'submitted',
  created_at timestamptz default now()
);

-- ---------- row security ----------
alter table referral_codes  enable row level security;
alter table referral_clicks enable row level security;
alter table referrals       enable row level security;
alter table pj_access       enable row level security;
alter table pj_payments     enable row level security;

drop policy if exists pjref_codes_sel on referral_codes;
create policy pjref_codes_sel on referral_codes for select to authenticated using (user_id = auth.uid());
drop policy if exists pjref_codes_ins on referral_codes;
create policy pjref_codes_ins on referral_codes for insert to authenticated
  with check (user_id = auth.uid() and code = upper(left(replace(auth.uid()::text, '-', ''), 8)));
drop policy if exists pjref_codes_upd on referral_codes;
create policy pjref_codes_upd on referral_codes for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists pjref_clicks_ins on referral_clicks;
create policy pjref_clicks_ins on referral_clicks for insert to anon, authenticated with check (true);

drop policy if exists pjref_ref_ins on referrals;
create policy pjref_ref_ins on referrals for insert to authenticated with check (referee_id = auth.uid());
drop policy if exists pjref_ref_sel on referrals;
create policy pjref_ref_sel on referrals for select to authenticated
  using (referee_id = auth.uid() or referrer_code in (select code from referral_codes where user_id = auth.uid()));

drop policy if exists pj_access_own on pj_access;
create policy pj_access_own on pj_access for select to authenticated using (user_id = auth.uid());

drop policy if exists pj_pay_ins on pj_payments;
create policy pj_pay_ins on pj_payments for insert to authenticated with check (user_id = auth.uid());
drop policy if exists pj_pay_sel on pj_payments;
create policy pj_pay_sel on pj_payments for select to authenticated using (user_id = auth.uid());

-- ---------- reward per plan: one third of the price, rounded to the nearest 100 naira ----------
-- semester 30,000 -> 10,000 (the amount NUASA already promises). Change the numbers here if you want different rewards.
create or replace function pj_reward(p text) returns int language sql immutable as $$
  select case p when 'semester' then 10000 when 'group' then 8300 when 'monthly' then 2700 else 0 end
$$;

-- ---------- guards: the browser cannot choose its own status or reward ----------
create or replace function referrals_guard() returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.status := 'pending';
  new.reward := 10000;
  if not exists (select 1 from referral_codes where code = new.referrer_code) then
    raise exception 'unknown referral code';
  end if;
  if exists (select 1 from referral_codes where code = new.referrer_code and user_id = new.referee_id) then
    raise exception 'you cannot refer yourself';
  end if;
  return new;
end $$;
drop trigger if exists referrals_guard_trg on referrals;
create trigger referrals_guard_trg before insert on referrals for each row execute function referrals_guard();

create or replace function referral_codes_lock() returns trigger language plpgsql as $$
begin
  if new.code <> old.code or new.user_id <> old.user_id then raise exception 'code cannot be changed'; end if;
  return new;
end $$;
drop trigger if exists referral_codes_lock_trg on referral_codes;
create trigger referral_codes_lock_trg before update on referral_codes for each row execute function referral_codes_lock();

-- ---------- paid check used by the website and by the AI server ----------
create or replace function pj_is_paid() returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from pj_access where user_id = auth.uid() and expires_at > now())
$$;
grant execute on function pj_is_paid() to authenticated;

-- ---------- the moment someone is unlocked, their referral turns to "confirmed" ----------
create or replace function pj_access_confirm() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if pj_reward(new.plan) > 0 then
    update referrals set status = 'confirmed', reward = pj_reward(new.plan)
     where referee_id = new.user_id and status = 'pending';
  end if;
  update pj_payments set status = 'confirmed' where user_id = new.user_id and status = 'submitted';
  return new;
end $$;
drop trigger if exists pj_access_confirm_trg on pj_access;
create trigger pj_access_confirm_trg after insert or update on pj_access for each row execute function pj_access_confirm();

-- ---------- admin: unlock a student after you see their transfer ----------
--   select pj_grant('student@email.com', 'semester');   -- or 'monthly' or 'group'
-- Runs from the SQL Editor, or from a signed-in admin (profiles.role = 'admin').
-- It also confirms their referral, so the referrer sees it straight away.
create or replace function pj_grant(p_email text, p_plan text default 'semester') returns text
language plpgsql security definer set search_path = public as $$
declare uid uuid; d int; ref text;
begin
  if auth.uid() is not null and not exists (select 1 from profiles where id = auth.uid() and role = 'admin') then
    raise exception 'admins only';
  end if;
  d := case p_plan when 'monthly' then 30 when 'semester' then 150 when 'group' then 150 else null end;
  if d is null then raise exception 'plan must be monthly, semester or group'; end if;
  select id into uid from auth.users where lower(email) = lower(trim(p_email));
  if uid is null then raise exception 'no account with that email'; end if;
  insert into pj_access (user_id, plan, expires_at) values (uid, p_plan, now() + make_interval(days => d))
  on conflict (user_id) do update
    set plan = excluded.plan,
        expires_at = greatest(pj_access.expires_at, now()) + make_interval(days => d),
        granted_at = now();
  select referrer_code into ref from referrals where referee_id = uid;
  return 'Unlocked ' || p_email || ' (' || p_plan || ').' || coalesce(' Referral confirmed for code ' || ref || '.', ' No referrer.');
end $$;
revoke all on function pj_grant(text, text) from public, anon;
grant execute on function pj_grant(text, text) to authenticated;

-- =====================================================================
-- Handy queries for you (SQL Editor)
-- =====================================================================
-- Payments waiting for you to check:
--   select created_at, email, plan, amount, note from pj_payments where status = 'submitted' order by created_at;
-- Who referred whom, and who has paid:
--   select rc.name as referrer, r.referrer_code, u.email as friend, r.status, r.reward, r.created_at
--   from referrals r
--   left join referral_codes rc on rc.code = r.referrer_code
--   left join auth.users u on u.id = r.referee_id
--   order by r.created_at desc;
-- After you send a referrer their reward by bank transfer:
--   update referrals set status = 'paid' where referrer_code = 'XXXXXXXX' and status = 'confirmed';
