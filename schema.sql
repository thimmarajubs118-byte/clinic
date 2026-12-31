-- Run once in Supabase SQL Editor on an EMPTY project.
create table public.profiles(
 id uuid primary key, -- auth user id; no FK so records survive login deletion
 full_name text not null check(char_length(full_name) between 2 and 80),
 phone text check(phone ~ '^[0-9+ -]{7,15}$'),
 role text not null default 'patient' check(role in('patient','doctor','receptionist','admin')),
 active boolean not null default true,
 deletion_requested_at timestamptz);
create table public.appointments(
 id bigint generated always as identity primary key,
 patient_id uuid not null references profiles, doctor_id uuid not null references profiles,
 visit_date date not null, token_no int not null,
 status text not null default 'booked' check(status in('booked','in_progress','done','cancelled')),
 unique(doctor_id,visit_date,token_no));
create unique index one_booking on appointments(patient_id,doctor_id,visit_date) where status<>'cancelled';
create table public.records(
 id bigint generated always as identity primary key,
 patient_id uuid not null references profiles, doctor_id uuid not null default auth.uid() references profiles,
 diagnosis text not null check(char_length(diagnosis) between 1 and 2000),
 prescription text not null check(char_length(prescription) between 1 and 2000),
 created_at timestamptz not null default now());

create function my_role() returns text language sql stable security definer set search_path=public as
$$select role from profiles where id=auth.uid() and active$$;
create function treats(p uuid) returns boolean language sql stable security definer set search_path=public as
$$select coalesce(my_role()='doctor',false) and exists(select 1 from appointments where doctor_id=auth.uid() and patient_id=p and status<>'cancelled')$$;

create function new_user() returns trigger language plpgsql security definer set search_path=public as $$
begin insert into profiles(id,full_name,phone) values(new.id,new.raw_user_meta_data->>'full_name',new.raw_user_meta_data->>'phone'); return new; end$$;
create trigger on_signup after insert on auth.users for each row execute function new_user();

alter table profiles enable row level security;
alter table appointments enable row level security;
alter table records enable row level security;
revoke all on profiles,appointments,records from anon,authenticated;
grant select on profiles,appointments,records to authenticated;
grant update(full_name,phone) on profiles to authenticated;
grant insert(patient_id,diagnosis,prescription) on records to authenticated;
grant update(diagnosis,prescription) on records to authenticated;

create policy p_read on profiles for select to authenticated using(id=auth.uid() or my_role() in('admin','receptionist') or treats(id));
create policy p_edit on profiles for update to authenticated using(id=auth.uid() and active) with check(id=auth.uid());
create policy a_read on appointments for select to authenticated using((patient_id=auth.uid() and my_role()='patient') or (doctor_id=auth.uid() and my_role()='doctor') or my_role() in('admin','receptionist'));
create policy r_read on records for select to authenticated using((patient_id=auth.uid() and my_role()='patient') or treats(patient_id));
create policy r_add on records for insert to authenticated with check(doctor_id=auth.uid() and treats(patient_id));
create policy r_edit on records for update to authenticated using(doctor_id=auth.uid() and treats(patient_id)) with check(doctor_id=auth.uid());

create function list_doctors() returns table(id uuid,full_name text) language sql stable security definer set search_path=public as
$$select id,full_name from profiles where role='doctor' and active and my_role() is not null$$;

create function book(doc uuid, day date, patient uuid default null) returns int language plpgsql security definer set search_path=public as $$
declare who uuid:=coalesce(patient,auth.uid()); n int; r text:=my_role(); today date:=(now() at time zone 'Asia/Kolkata')::date;
begin
 if r is null or not (r in('admin','receptionist') or (r='patient' and who=auth.uid())) then raise exception 'Not allowed'; end if;
 if day is null or day<today or day>today+30 then raise exception 'Choose a date within 30 days'; end if;
 if not exists(select 1 from profiles where id=doc and role='doctor' and active)
  or not exists(select 1 from profiles where id=who and role='patient' and active) then raise exception 'Invalid doctor or patient'; end if;
 perform pg_advisory_xact_lock(hashtext(doc::text||day::text));
 select coalesce(max(token_no),0)+1 into n from appointments where doctor_id=doc and visit_date=day;
 insert into appointments(patient_id,doctor_id,visit_date,token_no) values(who,doc,day,n);
 return n;
end$$;

create function set_status(appt bigint, new_status text) returns void language plpgsql security definer set search_path=public as $$
declare a appointments; r text:=my_role();
begin
 select * into a from appointments where id=appt for update;
 if a.id is null or r is null or a.status in('done','cancelled') or not coalesce(
   r in('admin','receptionist') or (r='doctor' and a.doctor_id=auth.uid())
   or (r='patient' and a.patient_id=auth.uid() and new_status='cancelled' and a.status='booked'),false)
 then raise exception 'Not allowed'; end if;
 update appointments set status=new_status where id=appt;
end$$;

create function request_deletion() returns void language sql security definer set search_path=public as
$$update profiles set deletion_requested_at=now() where id=auth.uid() and role='patient'$$;

create function admin_update(target uuid, new_role text default null, erase boolean default false) returns void language plpgsql security definer set search_path=public as $$
begin
 if my_role() is distinct from 'admin' or target=auth.uid() then raise exception 'Not allowed'; end if;
 if erase then
  update profiles set full_name='Deleted patient',phone=null,active=false where id=target and role='patient' and deletion_requested_at is not null;
  if found then update appointments set status='cancelled' where patient_id=target and status='booked'; end if;
 else update profiles set role=new_role where id=target and active; end if;
end$$;

revoke execute on all functions in schema public from public,anon;
grant execute on function my_role(),treats(uuid),list_doctors(),book(uuid,date,uuid),set_status(bigint,text),request_deletion(),admin_update(uuid,text,boolean) to authenticated;

-- After registering yourself, make the first admin:
-- update public.profiles set role='admin' where id=(select id from auth.users where email='YOU@EXAMPLE.COM');
