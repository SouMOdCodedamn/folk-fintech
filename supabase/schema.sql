-- Folk Fintech: database, access rules and the steps from report to claimed voucher.
-- 1 member reports what they spent   2 finance gets the bill (WhatsApp or by hand)
-- 3 finance approves and pays back    4 voucher   5 claim   6 money received
-- Members can read only their own profile and their own bills.
-- Vouchers, claims, internal notes and the history are readable by finance only.
-- Nobody writes to a table directly: every change goes through a function below,
-- which checks who is asking and whether that step is allowed.

create schema if not exists private;

-- ---------- tables ----------

create table public.staff (
  email    text primary key check (email = lower(email)),
  name     text not null,
  added_at timestamptz not null default now()
);

create table public.profiles (
  id         uuid primary key references auth.users (id) on delete cascade,
  email      text not null,
  full_name  text not null check (length(full_name) between 2 and 80),
  phone      text not null check (phone ~ '^[0-9+ ]{10,16}$'),
  upi_id     text check (upi_id is null or upi_id ~ '^[A-Za-z0-9._-]{2,}@[A-Za-z0-9.-]{2,}$'),
  status     text not null default 'pending' check (status in ('pending', 'approved', 'blocked')),
  created_at timestamptz not null default now()
);

create table public.vouchers (
  id              uuid primary key default gen_random_uuid(),
  voucher_no      text not null unique check (length(voucher_no) between 1 and 40),
  category        text not null check (category in ('grocery', 'maintenance', 'travel')),
  voucher_date    date not null,
  total           numeric(10, 2) not null check (total > 0),
  status          text not null default 'made' check (status in ('made', 'claimed', 'received')),
  claimed_on      date,
  received_on     date,
  received_amount numeric(10, 2),
  received_ref    text,
  created_at      timestamptz not null default now()
);

create table public.bills (
  id              uuid primary key default gen_random_uuid(),
  member_id       uuid references public.profiles (id) on delete set null,
  person_name     text not null check (length(person_name) between 2 and 80),
  category        text not null check (category in ('grocery', 'maintenance', 'travel')),
  travel_kind     text check (travel_kind in ('petrol', 'vehicle', 'bus')),
  travel_from     text check (length(travel_from) <= 80),
  travel_to       text check (length(travel_to) <= 80),
  round_trip      boolean not null default false,
  bill_date       date not null,
  amount          numeric(10, 2) not null check (amount > 0 and amount < 1000000),
  shop            text check (length(shop) <= 120),
  bill_no         text check (length(bill_no) <= 60),
  purpose         text check (length(purpose) <= 300),
  give_by         text check (give_by in ('whatsapp', 'hand')),   -- how the member says the bill will come
  bill_via        text check (bill_via in ('whatsapp', 'hand')),  -- how it did come; empty means still waiting
  bill_got_on     date,
  photo_path      text,
  status          text not null default 'new' check (status in ('new', 'fix', 'rejected', 'verified', 'paid')),
  message         text check (length(message) <= 500),
  approved_amount numeric(10, 2),
  paid_on         date,
  paid_method     text check (paid_method in ('upi', 'cash', 'bank')),
  paid_ref        text,
  created_at      timestamptz not null default now(),
  constraint paid_needs_bill check (status not in ('verified', 'paid') or bill_via is not null),
  constraint trip_only_for_travel check (category = 'travel' or (travel_from is null and travel_to is null and not round_trip)),
  constraint travel_needs_kind check ((category = 'travel') = (travel_kind is not null))
);
create index bills_member on public.bills (member_id);
create index bills_status on public.bills (status);
create index bills_date on public.bills (bill_date);

-- What only finance may know about a bill. Kept out of public.bills because a
-- member can read every column of their own row there.
create table public.bill_private (
  bill_id       uuid primary key references public.bills (id) on delete cascade,
  note          text,
  voucher_id    uuid references public.vouchers (id) on delete set null
);
create index bill_private_voucher on public.bill_private (voucher_id);

-- Money finance collects: Matchless Gifts, trip donations, event donations
create table public.income (
  id          uuid primary key default gen_random_uuid(),
  source      text not null check (source in ('gifts', 'trip', 'event')),
  amount      numeric(10, 2) not null check (amount > 0),
  received_on date not null,
  method      text not null check (method in ('upi', 'cash', 'bank')),
  label       text check (length(label) <= 120),   -- which trip or event, or what was sold
  giver       text check (length(giver) <= 80),
  ref         text check (length(ref) <= 60),
  added_by    text not null,
  created_at  timestamptz not null default now()
);
create index income_date on public.income (received_on);

create table public.history (
  id         bigint generated always as identity primary key,
  bill_id    uuid references public.bills (id) on delete cascade,
  voucher_id uuid,
  who        text not null,
  what       text not null,
  at         timestamptz not null default now()
);
create index history_bill on public.history (bill_id);

-- ---------- who is asking ----------

create function private.is_staff() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from auth.users u
    join public.staff s on s.email = lower(u.email)
    where u.id = (select auth.uid()) and u.email_confirmed_at is not null
  );
$$;

create function private.is_approved() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.status = 'approved');
$$;

create function private.need_staff() returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_staff() then
    raise exception 'Only the finance team can do this.' using errcode = '42501';
  end if;
end $$;

-- The community's own date, so entries after midnight land on the right day
create function private.today() returns date
language sql stable set search_path = '' as $$ select (now() at time zone 'Asia/Kolkata')::date $$;

create function private.log(p_bill uuid, p_voucher uuid, p_what text) returns void
language sql security definer set search_path = '' as $$
  insert into public.history (bill_id, voucher_id, who, what)
  select p_bill, p_voucher,
    coalesce((select s.name from auth.users u join public.staff s on s.email = lower(u.email) where u.id = auth.uid()),
             (select p.full_name from public.profiles p where p.id = auth.uid()), 'Unknown'), p_what;
$$;

-- ---------- reading ----------

alter table public.staff        enable row level security;
alter table public.profiles     enable row level security;
alter table public.vouchers     enable row level security;
alter table public.bills        enable row level security;
alter table public.bill_private enable row level security;
alter table public.history      enable row level security;
alter table public.income       enable row level security;

revoke all on public.staff, public.profiles, public.vouchers, public.bills, public.bill_private, public.history, public.income
  from anon, authenticated;
grant select on public.staff, public.profiles, public.vouchers, public.bills, public.bill_private, public.history, public.income
  to authenticated;

create policy "finance reads staff"      on public.staff        for select to authenticated using ((select private.is_staff()));
create policy "own profile or finance"   on public.profiles     for select to authenticated using (id = (select auth.uid()) or (select private.is_staff()));
create policy "finance reads vouchers"   on public.vouchers     for select to authenticated using ((select private.is_staff()));
create policy "own bills or finance"     on public.bills        for select to authenticated using (member_id = (select auth.uid()) or (select private.is_staff()));
create policy "finance reads private"    on public.bill_private for select to authenticated using ((select private.is_staff()));
create policy "finance reads history"    on public.history      for select to authenticated using ((select private.is_staff()));

create policy "finance reads income"     on public.income       for select to authenticated using ((select private.is_staff()));

-- ---------- member functions ----------

create function public.whoami() returns json
language sql stable security definer set search_path = '' as $$
  select json_build_object(
    'staff', private.is_staff(),
    'staff_name', (select s.name from auth.users u join public.staff s on s.email = lower(u.email)
                   where u.id = auth.uid() and private.is_staff()),
    'profile', (select row_to_json(p) from public.profiles p where p.id = auth.uid()));
$$;

create function public.save_profile(p_name text, p_phone text, p_upi text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Please sign in first.' using errcode = '42501'; end if;
  insert into public.profiles (id, email, full_name, phone, upi_id)
  select u.id, lower(u.email), trim(p_name), trim(p_phone), nullif(trim(p_upi), '') from auth.users u where u.id = auth.uid()
  on conflict (id) do update set full_name = excluded.full_name, phone = excluded.phone, upi_id = excluded.upi_id;
end $$;

create function public.send_report(p_id uuid, p_category text, p_kind text, p_date date, p_amount numeric,
  p_purpose text, p_give_by text, p_from text default null, p_to text default null, p_round boolean default false) returns void
language plpgsql security definer set search_path = '' as $$
declare v_bill public.bills;
begin
  if not private.is_approved() then
    raise exception 'Your account is waiting for approval.' using errcode = '42501';
  end if;
  if coalesce(trim(p_purpose), '') = '' then raise exception 'Write what the money was spent on.'; end if;
  if p_category = 'travel' and (coalesce(trim(p_from), '') = '' or coalesce(trim(p_to), '') = '') then
    raise exception 'Write where the trip started and where it went.';
  end if;
  if p_date > private.today() then raise exception 'The date is in the future.'; end if;
  select * into v_bill from public.bills where id = p_id for update;
  if found then
    if v_bill.member_id is distinct from auth.uid() then raise exception 'Report not found.' using errcode = '42501'; end if;
    if v_bill.status <> 'fix' and (v_bill.status <> 'new' or v_bill.bill_via is not null) then
      raise exception 'Finance already has the bill for this, so it can''t be changed.';
    end if;
    update public.bills set category = p_category, travel_kind = nullif(p_kind, ''), bill_date = p_date, amount = p_amount,
      purpose = trim(p_purpose), give_by = p_give_by, status = 'new', travel_from = case when p_category = 'travel' then nullif(trim(p_from), '') end,
      travel_to = case when p_category = 'travel' then nullif(trim(p_to), '') end, round_trip = p_category = 'travel' and coalesce(p_round, false) where id = p_id;
    perform private.log(p_id, null, 'Changed and sent again');
  else
    insert into public.bills (id, member_id, person_name, category, travel_kind, bill_date, amount, purpose, give_by, travel_from, travel_to, round_trip)
    select p_id, p.id, p.full_name, p_category, nullif(p_kind, ''), p_date, p_amount, trim(p_purpose), p_give_by,
      case when p_category = 'travel' then nullif(trim(p_from), '') end,
      case when p_category = 'travel' then nullif(trim(p_to), '') end, p_category = 'travel' and coalesce(p_round, false)
    from public.profiles p where p.id = auth.uid();
    insert into public.bill_private (bill_id) values (p_id);
    perform private.log(p_id, null, 'Reported in the app');
  end if;
end $$;

create function public.withdraw_report(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.bills where id = p_id and member_id = auth.uid() and status in ('new', 'fix') and bill_via is null;
  if not found then raise exception 'Finance already has the bill for this, so it can''t be withdrawn.'; end if;
end $$;

-- ---------- finance functions ----------

-- Add an entry for someone, or correct one
create function public.fin_save_bill(p_id uuid, p_member uuid, p_person text, p_category text, p_kind text, p_date date,
  p_amount numeric, p_shop text, p_bill_no text, p_purpose text, p_photo text, p_via text, p_note text,
  p_from text default null, p_to text default null, p_round boolean default false) returns void
language plpgsql security definer set search_path = '' as $$
declare v public.bills; v_voucher uuid;
begin
  perform private.need_staff();
  if p_via = 'whatsapp' and p_photo is null then raise exception 'Attach the photo that came on WhatsApp.'; end if;
  if p_date > private.today() then raise exception 'The date is in the future.'; end if;
  select * into v from public.bills where id = p_id for update;
  if found then
    select voucher_id into v_voucher from public.bill_private where bill_id = p_id;
    if v_voucher is not null then raise exception 'This bill is already on a voucher. Cancel the voucher first.'; end if;
    if v.status in ('verified', 'paid') and (p_amount is distinct from v.amount or p_via is null) then
      raise exception 'Move the bill back a step before changing its amount or removing the bill.';
    end if;
    update public.bills set member_id = p_member, person_name = trim(p_person), category = p_category, travel_kind = nullif(p_kind, ''),
      bill_date = p_date, amount = p_amount, shop = nullif(trim(p_shop), ''), bill_no = nullif(trim(p_bill_no), ''),
      purpose = nullif(trim(p_purpose), ''), photo_path = p_photo, bill_via = p_via,
      travel_from = case when p_category = 'travel' then nullif(trim(p_from), '') end,
      travel_to = case when p_category = 'travel' then nullif(trim(p_to), '') end, round_trip = p_category = 'travel' and coalesce(p_round, false),
      bill_got_on = case when p_via is not null then coalesce(v.bill_got_on, private.today()) end where id = p_id;
    update public.bill_private set note = nullif(trim(p_note), '') where bill_id = p_id;
    perform private.log(p_id, null, 'Details changed');
  else
    insert into public.bills (id, member_id, person_name, category, travel_kind, bill_date, amount, shop, bill_no, purpose, photo_path, bill_via, bill_got_on,
      travel_from, travel_to, round_trip)
    values (p_id, p_member, trim(p_person), p_category, nullif(p_kind, ''), p_date, p_amount, nullif(trim(p_shop), ''),
      nullif(trim(p_bill_no), ''), nullif(trim(p_purpose), ''), p_photo, p_via, case when p_via is not null then private.today() end,
      case when p_category = 'travel' then nullif(trim(p_from), '') end,
      case when p_category = 'travel' then nullif(trim(p_to), '') end, p_category = 'travel' and coalesce(p_round, false));
    insert into public.bill_private (bill_id, note) values (p_id, nullif(trim(p_note), ''));
    perform private.log(p_id, null, 'Added by finance');
  end if;
end $$;

-- The bill for a report has come in
create function public.fin_got_bill(p_id uuid, p_via text, p_photo text, p_shop text, p_bill_no text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.need_staff();
  if p_via is null then raise exception 'Say how the bill came.'; end if;
  if p_via = 'whatsapp' and p_photo is null then raise exception 'Attach the photo that came on WhatsApp.'; end if;
  update public.bills set bill_via = p_via, bill_got_on = private.today(), photo_path = coalesce(p_photo, photo_path),
    shop = coalesce(nullif(trim(p_shop), ''), shop), bill_no = coalesce(nullif(trim(p_bill_no), ''), bill_no), status = 'new'
    where id = p_id and status in ('new', 'fix');
  if not found then raise exception 'This one is already checked.'; end if;
  perform private.log(p_id, null, case p_via when 'whatsapp' then 'Bill received on WhatsApp' else 'Bill received by hand' end);
end $$;

-- p_to: verified, fix or rejected
create function public.fin_check(p_id uuid, p_to text, p_amount numeric, p_message text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.need_staff();
  if p_to not in ('verified', 'fix', 'rejected') then raise exception 'Unknown step.'; end if;
  if p_to in ('fix', 'rejected') and coalesce(trim(p_message), '') = '' then raise exception 'Write a reason for the member.'; end if;
  if p_to = 'verified' and (p_amount is null or p_amount <= 0 or p_amount > (select amount from public.bills where id = p_id)) then
    raise exception 'The approved amount must be more than zero and not above what was reported.';
  end if;
  if p_to = 'verified' and (select bill_via from public.bills where id = p_id) is null then
    raise exception 'Collect the bill before approving it.';
  end if;
  update public.bills set status = p_to, approved_amount = case when p_to = 'verified' then p_amount end,
    message = nullif(trim(p_message), '') where id = p_id and status in ('new', 'fix');
  if not found then raise exception 'This bill has already been checked.'; end if;
  perform private.log(p_id, null, case p_to when 'verified' then 'Verified for Rs ' || p_amount when 'fix' then 'Sent back to fix' else 'Rejected' end);
end $$;

create function public.fin_pay(p_ids uuid[], p_method text, p_date date, p_ref text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_n int; v_id uuid;
begin
  perform private.need_staff();
  perform 1 from public.bills where id = any (p_ids) order by id for update;
  update public.bills set status = 'paid', paid_method = p_method, paid_on = p_date, paid_ref = nullif(trim(p_ref), '')
    where id = any (p_ids) and status = 'verified';
  get diagnostics v_n = row_count;
  if v_n = 0 or v_n <> cardinality(p_ids) then raise exception 'One of these bills is not verified, or is already paid. Nothing was changed.'; end if;
  foreach v_id in array p_ids loop perform private.log(v_id, null, 'Paid back by ' || p_method); end loop;
end $$;

-- One step back: paid -> verified, verified or rejected -> new
create function public.fin_step_back(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_status text;
begin
  perform private.need_staff();
  select status into v_status from public.bills where id = p_id for update;
  if exists (select 1 from public.bill_private where bill_id = p_id and voucher_id is not null) then
    raise exception 'This bill is on a voucher. Cancel the voucher first.';
  end if;
  if v_status = 'paid' then
    update public.bills set status = 'verified', paid_on = null, paid_method = null, paid_ref = null where id = p_id;
  elsif v_status in ('verified', 'rejected', 'fix') then
    update public.bills set status = 'new', approved_amount = null, message = null where id = p_id;
  else raise exception 'This bill is already at the first step.';
  end if;
  perform private.log(p_id, null, 'Moved back a step');
end $$;

-- The voucher itself is written on paper. This records its number and which bills are on it.
create function public.fin_make_voucher(p_no text, p_category text, p_date date, p_ids uuid[]) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_n int; v_total numeric; v_bill uuid;
begin
  perform private.need_staff();
  if coalesce(cardinality(p_ids), 0) = 0 then raise exception 'Pick at least one bill.'; end if;
  perform 1 from public.bill_private where bill_id = any (p_ids) order by bill_id for update;
  select count(*), sum(b.approved_amount) into v_n, v_total
    from public.bills b join public.bill_private x on x.bill_id = b.id
    where b.id = any (p_ids) and b.status = 'paid' and b.category = p_category and x.voucher_id is null;
  if v_n <> cardinality(p_ids) then
    raise exception 'Every bill must be paid, of the same type, and not already on a voucher.';
  end if;
  begin
    insert into public.vouchers (voucher_no, category, voucher_date, total)
      values (trim(p_no), p_category, p_date, v_total) returning id into v_id;
  exception when unique_violation then
    raise exception 'Voucher number % is already used.', trim(p_no);
  end;
  update public.bill_private set voucher_id = v_id where bill_id = any (p_ids);
  foreach v_bill in array p_ids loop perform private.log(v_bill, v_id, 'Put on voucher ' || trim(p_no)); end loop;
  return v_id;
end $$;

-- p_to: claimed, received, or made (to undo a claim)
create function public.fin_voucher_step(p_id uuid, p_to text, p_date date, p_amount numeric, p_ref text) returns void
language plpgsql security definer set search_path = '' as $$
declare v public.vouchers;
begin
  perform private.need_staff();
  select * into v from public.vouchers where id = p_id for update;
  if not found then raise exception 'Voucher not found.'; end if;
  if p_to = 'claimed' and v.status = 'made' then
    update public.vouchers set status = 'claimed', claimed_on = p_date where id = p_id;
  elsif p_to = 'received' and v.status = 'claimed' then
    if p_amount is null or p_amount <= 0 or p_amount > v.total then raise exception 'The amount received can''t be above the voucher total.'; end if;
    update public.vouchers set status = 'received', received_on = p_date, received_amount = p_amount, received_ref = nullif(trim(p_ref), '') where id = p_id;
  elsif p_to = 'claimed' and v.status = 'received' then
    update public.vouchers set status = 'claimed', received_on = null, received_amount = null, received_ref = null where id = p_id;
  elsif p_to = 'made' and v.status = 'claimed' then
    update public.vouchers set status = 'made', claimed_on = null where id = p_id;
  else raise exception 'That step isn''t allowed from here.';
  end if;
  perform private.log(null, p_id, 'Voucher ' || v.voucher_no || ': ' || v.status || ' to ' || p_to);
end $$;

create function public.fin_cancel_voucher(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_no text;
begin
  perform private.need_staff();
  delete from public.vouchers where id = p_id and status = 'made' returning voucher_no into v_no;
  if not found then raise exception 'Only a voucher that isn''t claimed yet can be cancelled.'; end if;
  perform private.log(null, p_id, 'Voucher ' || v_no || ' cancelled');
end $$;

create function public.fin_save_income(p_id uuid, p_source text, p_amount numeric, p_date date, p_method text,
  p_label text, p_giver text, p_ref text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_old public.income;
begin
  perform private.need_staff();
  if p_date > private.today() then raise exception 'The date is in the future.'; end if;
  if p_source in ('trip', 'event') and coalesce(trim(p_label), '') = '' then raise exception 'Write which % this was for.', p_source; end if;
  select * into v_old from public.income where id = p_id for update;
  insert into public.income (id, source, amount, received_on, method, label, giver, ref, added_by)
  values (p_id, p_source, p_amount, p_date, p_method, nullif(trim(p_label), ''), nullif(trim(p_giver), ''), nullif(trim(p_ref), ''),
    (select s.name from auth.users u join public.staff s on s.email = lower(u.email) where u.id = auth.uid()))
  on conflict (id) do update set source = excluded.source, amount = excluded.amount, received_on = excluded.received_on,
    method = excluded.method, label = excluded.label, giver = excluded.giver, ref = excluded.ref;
  perform private.log(null, null, case when v_old.id is null then 'Money collected: Rs ' || p_amount || ', ' || p_source
    else 'Money collected changed: Rs ' || v_old.amount || ' to Rs ' || p_amount || ', ' || p_source end);
end $$;

create function public.fin_remove_income(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v public.income;
begin
  perform private.need_staff();
  delete from public.income where id = p_id returning * into v;
  if not found then raise exception 'This entry is already gone.'; end if;
  perform private.log(null, null, 'Money collected removed: Rs ' || v.amount || ', ' || v.source || ', ' || v.received_on);
end $$;

create function public.fin_member(p_id uuid, p_status text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.need_staff();
  update public.profiles set status = p_status where id = p_id;
end $$;

-- ---------- who may call what ----------

revoke all on all functions in schema private from public, anon, authenticated;
grant usage on schema private to authenticated;
grant execute on function private.is_staff(), private.is_approved() to authenticated;

do $$
declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace
    and p.proname in ('whoami', 'save_profile', 'send_report', 'withdraw_report', 'fin_save_bill', 'fin_got_bill', 'fin_check', 'fin_pay',
      'fin_step_back', 'fin_make_voucher', 'fin_voucher_step', 'fin_cancel_voucher', 'fin_member', 'fin_save_income', 'fin_remove_income')
  loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;

-- ---------- bill photos (private bucket) ----------
-- Only finance adds photos. A member can open the photo of their own bill.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('bills', 'bills', false, 5242880, array['image/jpeg', 'image/png', 'image/webp', 'application/pdf']);

create policy "finance adds bill photos" on storage.objects for insert to authenticated with check (
  bucket_id = 'bills' and (select private.is_staff()));

create policy "see own bill photo" on storage.objects for select to authenticated using (
  bucket_id = 'bills' and ((select private.is_staff())
    or exists (select 1 from public.bills b where b.photo_path = objects.name and b.member_id = (select auth.uid()))));
