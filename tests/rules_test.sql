-- Runs the schema on a plain Postgres that imitates Supabase's auth and storage,
-- then acts as a stranger, two members and finance.
\set ON_ERROR_STOP on
\set QUIET on
create role anon; create role authenticated;
create schema auth; create schema storage;
grant usage on schema public, auth, storage to anon, authenticated;
create table auth.users (id uuid primary key, email text, email_confirmed_at timestamptz);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id serial, bucket_id text, name text);
alter table storage.objects enable row level security;
grant select, insert on storage.objects to authenticated; grant usage on all sequences in schema storage to authenticated;
create function storage.foldername(n text) returns text[] language sql immutable as $$ select (string_to_array(n, '/'))[1:array_length(string_to_array(n, '/'), 1) - 1] $$;
alter default privileges in schema public grant all on tables to anon, authenticated;
\i supabase/schema.sql

insert into auth.users values
 ('00000000-0000-0000-0000-00000000000a', 'Finance@x.test', now()), ('00000000-0000-0000-0000-0000000000b1', 'asha@x.test', now()),
 ('00000000-0000-0000-0000-0000000000b2', 'ravi@x.test', now()), ('00000000-0000-0000-0000-0000000000c0', 'boss@x.test', null);
insert into public.staff values ('finance@x.test', 'Finance'), ('boss@x.test', 'Boss');

create table public.results (ok boolean, name text);
grant all on public.results to authenticated, anon;
create function public.t_is(name text, got text, want text) returns void language sql as $$ insert into public.results values (got is not distinct from want, name || ' (got ' || coalesce(got, 'null') || ')') $$;
create function public.t_fails(name text, q text) returns void language plpgsql as $$
begin
  begin execute q; exception when others then insert into public.results values (true, name || ': ' || sqlerrm); return; end;
  insert into public.results values (false, name || ' was ALLOWED');
end $$;

-- a member before approval
set role authenticated; set test.uid = '00000000-0000-0000-0000-0000000000b1';
select save_profile('Asha Rao', '9000055501', 'asha@upi');
select t_fails('pending member reports', $q$select send_report('10000000-0000-0000-0000-000000000001','grocery','',current_date,500,'Rice','hand')$q$);
select t_fails('member approves herself', $q$select fin_member(auth.uid(), 'approved')$q$);
select t_fails('member edits her status directly', $q$update profiles set status = 'approved'$q$);
select t_fails('member makes herself finance', $q$insert into staff values ('asha@x.test','Asha')$q$);
select t_fails('pending member uploads a photo', $q$insert into storage.objects (bucket_id, name) values ('bills','00000000-0000-0000-0000-0000000000b1/a.jpg')$q$);
set test.uid = '00000000-0000-0000-0000-0000000000b2'; select save_profile('Ravi Patel', '9000055502', '');

-- unconfirmed email on the finance list gets nothing
set test.uid = '00000000-0000-0000-0000-0000000000c0';
select t_is('unconfirmed finance email is not finance', whoami() ->> 'staff', 'false');

set test.uid = '00000000-0000-0000-0000-00000000000a';
select t_is('finance recognised', whoami() ->> 'staff', 'true');
select fin_member('00000000-0000-0000-0000-0000000000b1', 'approved'), fin_member('00000000-0000-0000-0000-0000000000b2', 'approved');

set test.uid = '00000000-0000-0000-0000-0000000000b1';
select t_fails('approved member uploads a photo', $q$insert into storage.objects (bucket_id, name) values ('bills','x/a.jpg')$q$);
select send_report('10000000-0000-0000-0000-000000000001','grocery','',current_date,500,'Rice','whatsapp');
select send_report('10000000-0000-0000-0000-000000000002','travel','petrol',current_date,300,'Petrol for pickup','hand',' Centre ','Market',true);
select t_is('trip saved', (select travel_from || '>' || travel_to || '>' || round_trip from bills where id = '10000000-0000-0000-0000-000000000002'), 'Centre>Market>true');
select t_fails('travel without from and to', $q$select send_report('10000000-0000-0000-0000-000000000009','travel','bus',current_date,300,'Trip','hand','Centre','')$q$);
select send_report('10000000-0000-0000-0000-000000000008','grocery','',current_date,10,'Salt','hand','Centre','Market',true);
select t_is('no trip kept on grocery', (select coalesce(travel_from, '-') || round_trip from bills where id = '10000000-0000-0000-0000-000000000008'), '-false'); select withdraw_report('10000000-0000-0000-0000-000000000008');
select t_fails('travel without petrol/vehicle/bus', $q$select send_report('10000000-0000-0000-0000-000000000009','travel','',current_date,300,'Trip','hand','Centre','Market')$q$);
select t_fails('report without saying what for', $q$select send_report('10000000-0000-0000-0000-000000000009','grocery','',current_date,300,' ','hand')$q$);
select t_fails('report dated next week', $q$select send_report('10000000-0000-0000-0000-000000000009','grocery','',current_date + 7,300,'Rice','hand')$q$);
select t_fails('member marks own bill received', $q$select fin_got_bill('10000000-0000-0000-0000-000000000001','hand',null,'','')$q$);

-- another member
set test.uid = '00000000-0000-0000-0000-0000000000b2';
select t_is('other member sees 0 bills', (select count(*) from bills)::text, '0');
select t_is('other member sees only own profile', (select count(*) from profiles)::text, '1');
select t_is('other member sees 0 photos', (select count(*) from storage.objects)::text, '0');
select t_fails('other member edits her report', $q$select send_report('10000000-0000-0000-0000-000000000001','grocery','',current_date,9,'x','hand')$q$);
select t_fails('other member withdraws her report', $q$select withdraw_report('10000000-0000-0000-0000-000000000001')$q$);

-- finance: steps in order
set test.uid = '00000000-0000-0000-0000-00000000000a';
select t_fails('pay before verify', $q$select fin_pay(array['10000000-0000-0000-0000-000000000001']::uuid[],'upi',current_date,'')$q$);
select t_fails('approve above the bill', $q$select fin_check('10000000-0000-0000-0000-000000000001','verified',501,'')$q$);
select t_fails('send back with no reason', $q$select fin_check('10000000-0000-0000-0000-000000000001','fix',null,'')$q$);
select t_fails('approve with no bill collected', $q$select fin_check('10000000-0000-0000-0000-000000000001','verified',480,'')$q$);
select t_fails('WhatsApp bill with no photo', $q$select fin_got_bill('10000000-0000-0000-0000-000000000001','whatsapp',null,'','')$q$);
insert into storage.objects (bucket_id, name) values ('bills', 'finance/a.jpg'), ('bills', 'finance/other.jpg');
select fin_got_bill('10000000-0000-0000-0000-000000000001','whatsapp','finance/a.jpg','Kirana','1'), fin_got_bill('10000000-0000-0000-0000-000000000002','hand',null,'Pump','2');
select t_is('bill came on WhatsApp', (select bill_via from bills where id = '10000000-0000-0000-0000-000000000001'), 'whatsapp');
select fin_check('10000000-0000-0000-0000-000000000001','verified',480,'Bag not covered'), fin_check('10000000-0000-0000-0000-000000000002','verified',300,'');
select t_fails('verify twice', $q$select fin_check('10000000-0000-0000-0000-000000000001','verified',480,'')$q$);
select t_fails('voucher before paying', $q$select fin_make_voucher('V1','grocery',current_date,array['10000000-0000-0000-0000-000000000001']::uuid[])$q$);
select fin_pay(array['10000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000002']::uuid[],'upi',current_date,'UTR1');
select t_fails('pay twice', $q$select fin_pay(array['10000000-0000-0000-0000-000000000001']::uuid[],'upi',current_date,'')$q$);
select t_fails('mix grocery and travel on one voucher', $q$select fin_make_voucher('V1','grocery',current_date,array['10000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000002']::uuid[])$q$);
select fin_make_voucher('V1','grocery',current_date,array['10000000-0000-0000-0000-000000000001']::uuid[]);
select t_is('voucher total uses approved amount', (select total::text from vouchers), '480.00');
select t_fails('same bill on two vouchers', $q$select fin_make_voucher('V2','grocery',current_date,array['10000000-0000-0000-0000-000000000001']::uuid[])$q$);
select t_fails('reuse a voucher number', $q$select fin_make_voucher('V1','travel',current_date,array['10000000-0000-0000-0000-000000000002']::uuid[])$q$);
select t_fails('step back a bill on a voucher', $q$select fin_step_back('10000000-0000-0000-0000-000000000001')$q$);
select t_fails('receive before claiming', format($q$select fin_voucher_step(%L,'received',current_date,480,'')$q$, (select id from vouchers)));
select fin_voucher_step((select id from vouchers), 'claimed', current_date, null, '');
select t_fails('cancel a claimed voucher', format($q$select fin_cancel_voucher(%L)$q$, (select id from vouchers)));
select fin_voucher_step((select id from vouchers), 'received', current_date, 480, 'X');
select t_is('voucher received', (select status from vouchers), 'received');
select t_fails('finance skips the functions', $q$update bills set amount = 1$q$);

select fin_save_income('20000000-0000-0000-0000-000000000001','gifts',750,current_date,'cash','','','');
select fin_save_income('20000000-0000-0000-0000-000000000002','trip',2000,current_date,'upi','Weekend trip','A donor','U1');
select fin_save_income('20000000-0000-0000-0000-000000000002','trip',2500,current_date,'upi','Weekend trip','A donor','U1');
select t_is('money collected, one entry corrected', (select count(*) || ':' || sum(amount) from income), '2:3250.00');
select t_fails('trip donation without the trip', $q$select fin_save_income('20000000-0000-0000-0000-000000000003','trip',10,current_date,'cash','','','')$q$);
select t_fails('unknown money source', $q$select fin_save_income('20000000-0000-0000-0000-000000000003','loan',10,current_date,'cash','','','')$q$);
select fin_remove_income('20000000-0000-0000-0000-000000000001');
select t_is('removing it is recorded', (select count(*)::text from history where what like 'Money collected removed%'), '1');

-- member after all that
set test.uid = '00000000-0000-0000-0000-0000000000b1';
select t_is('member sees her 2 bills', (select count(*) from bills)::text, '2');
select t_is('member sees only her own photo', (select count(*) from storage.objects)::text, '1');
select t_is('member sees 0 vouchers', (select count(*) from vouchers)::text, '0');
select t_is('member sees 0 internal notes', (select count(*) from bill_private)::text, '0');
select t_is('member sees 0 history', (select count(*) from history)::text, '0');
select t_is('member sees 0 money collected', (select count(*) from income)::text, '0');
select t_fails('member adds money collected', $q$select fin_save_income('20000000-0000-0000-0000-000000000009','gifts',10,current_date,'cash','','','')$q$);
select t_fails('member removes money collected', $q$select fin_remove_income('20000000-0000-0000-0000-000000000002')$q$);
select t_is('member sees 0 finance logins', (select count(*) from staff)::text, '0');
select t_fails('member changes a paid report', $q$select send_report('10000000-0000-0000-0000-000000000001','grocery','',current_date,9999,'x','hand')$q$);
select t_fails('member withdraws a paid report', $q$select withdraw_report('10000000-0000-0000-0000-000000000001')$q$);
select t_fails('member verifies a bill', $q$select fin_check('10000000-0000-0000-0000-000000000002','verified',1,'')$q$);
select t_fails('member marks a bill paid', $q$select fin_pay(array['10000000-0000-0000-0000-000000000002']::uuid[],'upi',current_date,'')$q$);
select t_fails('member makes a voucher', $q$select fin_make_voucher('Z','travel',current_date,array['10000000-0000-0000-0000-000000000002']::uuid[])$q$);
select t_fails('member calls the log', $q$select private.log(null,null,'x')$q$);

-- not signed in
reset test.uid; set role anon;
select t_fails('stranger reads bills', 'select * from bills');
select t_fails('stranger reads members', 'select * from profiles');
select t_fails('stranger calls whoami', 'select whoami()');
select t_fails('stranger calls finance function', $q$select fin_member('00000000-0000-0000-0000-0000000000b1','approved')$q$);

reset role;
\pset format unaligned
\pset tuples_only on
select case when ok then 'ok   ' else 'FAIL ' end || name from results;
select count(*) filter (where ok) || ' passed, ' || count(*) filter (where not ok) || ' failed' from results;
