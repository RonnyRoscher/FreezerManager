-- FreezerManager: Entnahme-Protokoll für die Verbrauchsauswertung
--
-- Runs once, as a single transaction, after 0002. Only adds: the new table public.removals
-- and two triggers on public.items. Existing data is not changed; the log starts empty.
--
-- Every deleted item (= every withdrawal) is written to removals by the database itself, so
-- older app versions are logged too. Re-inserting the same item ("Rückgängig") removes its
-- log row again. Clients can only read the log of their own household.

begin;

create table public.removals (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  item_id uuid not null,
  name text not null,
  category_id uuid references public.categories (id) on delete set null,
  category_name text not null,
  quantity text,
  frozen_at date not null,
  removed_at timestamptz not null default now()
);

create index removals_household_id_removed_at_idx on public.removals (household_id, removed_at);
create index removals_item_id_idx on public.removals (item_id);

alter table public.removals enable row level security;

create policy "own household" on public.removals
  for select to authenticated
  using (household_id = (select public.current_household()));

revoke insert, update, delete, truncate on public.removals from anon, authenticated;
grant select on public.removals to authenticated;

-- security definer: the log is written with the rights of the function owner, since clients
-- may not write it themselves.
create function public.log_item_removal() returns trigger
  language plpgsql
  security definer
  set search_path = ''
as $$
begin
  insert into public.removals (household_id, item_id, name, category_id, category_name, quantity, frozen_at)
  select old.household_id, old.id, old.name, old.category_id, c.name, old.quantity, old.frozen_at
  from public.categories c
  where c.id = old.category_id;
  return old;
end;
$$;

create function public.unlog_item_removal() returns trigger
  language plpgsql
  security definer
  set search_path = ''
as $$
begin
  delete from public.removals r where r.item_id = new.id and r.household_id = new.household_id;
  return new;
end;
$$;

create trigger items_log_removal
  after delete on public.items
  for each row execute function public.log_item_removal();

create trigger items_unlog_removal
  after insert on public.items
  for each row execute function public.unlog_item_removal();

-- Only run by the triggers.
revoke execute on function public.log_item_removal() from public, anon, authenticated;
revoke execute on function public.unlog_item_removal() from public, anon, authenticated;

commit;
