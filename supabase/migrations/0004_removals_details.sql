-- FreezerManager: Details im Entnahme-Protokoll
--
-- Runs once, as a single transaction, after 0003. Adds the column details to public.removals
-- and lets the removal trigger fill it, so the freeze form can suggest details of withdrawn
-- items too. Earlier log rows keep details = null; nothing else changes.

begin;

alter table public.removals add column details text;

create or replace function public.log_item_removal() returns trigger
  language plpgsql
  security definer
  set search_path = ''
as $$
begin
  insert into public.removals (household_id, item_id, name, details, category_id, category_name, quantity, frozen_at)
  select old.household_id, old.id, old.name, old.details, old.category_id, c.name, old.quantity, old.frozen_at
  from public.categories c
  where c.id = old.category_id;
  return old;
end;
$$;

-- Only run by the trigger.
revoke execute on function public.log_item_removal() from public, anon, authenticated;

commit;
