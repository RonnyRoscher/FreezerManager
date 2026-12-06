-- FreezerManager: Mengen als Zahlen
--
-- Runs once, as a single transaction, after 0004. Adds weight_g, volume_ml, count and
-- count_unit to items and removals, fills them from the text column quantity and appends what
-- cannot be read as a number to details. quantity itself stays unchanged as a backup.
-- Check the result first with supabase/preview-0005.sql (uses the same parser, changes nothing).

begin;

-- parser:begin
-- Reads a quantity text like '306 g - 1 Portion', 'Glas 2 - 1 Portion' or '350 g - kl. Glas'.
-- Temporary (pg_temp): gone when the session ends.
create or replace function pg_temp.parse_quantity(q text)
  returns table (weight_g integer, volume_ml integer, count integer, count_unit text, rest text)
  language plpgsql
as $$
declare
  s text := coalesce(q, '');
  m text[];
  jar text := null;
begin
  weight_g := null; volume_ml := null; count := null; count_unit := null; rest := null;

  -- A fraction ('1/5 Glas (Rest)') is no amount: all of it is rest.
  if s ~ '\d+\s*/\s*\d+' then
    rest := nullif(btrim(regexp_replace(s, '\s+', ' ', 'g')), '');
    return next;
    return;
  end if;

  -- 'Glas 2', 'Gals 1', 'kl. Glas 3': the running number of the jar, kept as rest.
  m := regexp_match(s, '(kl\.?-?\s*)?(?:glas|gals)\s+(\d+)', 'i');
  if m is not null then
    jar := case when m[1] is not null then 'kl. ' else '' end || 'Glas ' || m[2];
    s := regexp_replace(s, '(kl\.?-?\s*)?(?:glas|gals)\s+\d+', ' ', 'i');
  end if;

  -- Weight: '306 g', '350g', '1,5 kg'; not '1 g. Fisch' (g. = ganzer).
  m := regexp_match(s, '(\d+(?:,\d+)?)\s*(kg|g)(?![.[:alpha:]])', 'i');
  if m is not null then
    weight_g := round(replace(m[1], ',', '.')::numeric * case when lower(m[2]) = 'kg' then 1000 else 1 end);
    s := regexp_replace(s, '(\d+(?:,\d+)?)\s*(kg|g)(?![.[:alpha:]])', ' ', 'i');
  end if;

  -- Volume: '750 ml', '0,5 l'.
  m := regexp_match(s, '(\d+(?:,\d+)?)\s*(ml|l)(?![.[:alpha:]])', 'i');
  if m is not null then
    volume_ml := round(replace(m[1], ',', '.')::numeric * case when lower(m[2]) = 'l' then 1000 else 1 end);
    s := regexp_replace(s, '(\d+(?:,\d+)?)\s*(ml|l)(?![.[:alpha:]])', ' ', 'i');
  end if;

  -- Number and unit: '1 Portion', '2 Portionen', '1 VE', '3 Stücke', '2 Stk.', '1 Dose', '1 Glas'.
  m := regexp_match(s, '(\d+)\s*(portionen|portion|port\.?|ve|stücke|stück|stk\.?|gläser|glas|dosen|dose)(?![[:alpha:]])', 'i');
  if m is not null then
    count := m[1]::integer;
    count_unit := case
      when lower(m[2]) ~ '^(port|ve)' then 'Portion'
      when lower(m[2]) ~ '^st' then 'Stück'
      when lower(m[2]) ~ '^gl' then 'Glas'
      else 'Dose'
    end;
    s := regexp_replace(s, '(\d+)\s*(portionen|portion|port\.?|ve|stücke|stück|stk\.?|gläser|glas|dosen|dose)(?![[:alpha:]])', ' ', 'i');
  elsif s ~* '\mglas\M' then
    -- 'kl. Glas', 'Kleines Glas': one jar; the size word stays as rest.
    count := 1;
    count_unit := 'Glas';
    s := regexp_replace(s, '\mglas\M', ' ', 'i');
  end if;

  s := btrim(regexp_replace(s, '\s+', ' ', 'g'), ' -');
  rest := nullif(btrim(concat_ws(' ', jar, nullif(s, ''))), '');
  return next;
end;
$$;
-- parser:end

alter table public.items
  add column weight_g integer check (weight_g > 0),
  add column volume_ml integer check (volume_ml > 0),
  add column count integer check (count > 0),
  add column count_unit text check (count_unit in ('Portion', 'Stück', 'Glas', 'Dose')),
  add constraint items_weight_or_volume check (weight_g is null or volume_ml is null),
  add constraint items_unit_needs_count check (count_unit is null or count is not null);

alter table public.removals
  add column weight_g integer check (weight_g > 0),
  add column volume_ml integer check (volume_ml > 0),
  add column count integer check (count > 0),
  add column count_unit text check (count_unit in ('Portion', 'Stück', 'Glas', 'Dose')),
  add constraint removals_weight_or_volume check (weight_g is null or volume_ml is null),
  add constraint removals_unit_needs_count check (count_unit is null or count is not null);

update public.items i
set (weight_g, volume_ml, count, count_unit, details) = (
  select p.weight_g, p.volume_ml, p.count, p.count_unit,
    case when p.rest is null then i.details when coalesce(i.details, '') = '' then p.rest else i.details || ', ' || p.rest end
  from pg_temp.parse_quantity(i.quantity) p
)
where i.quantity is not null;

update public.removals r
set (weight_g, volume_ml, count, count_unit, details) = (
  select p.weight_g, p.volume_ml, p.count, p.count_unit,
    case when p.rest is null then r.details when coalesce(r.details, '') = '' then p.rest else r.details || ', ' || p.rest end
  from pg_temp.parse_quantity(r.quantity) p
)
where r.quantity is not null;

drop function pg_temp.parse_quantity(text);

create or replace function public.log_item_removal() returns trigger
  language plpgsql
  security definer
  set search_path = ''
as $$
begin
  insert into public.removals (household_id, item_id, name, details, category_id, category_name, quantity, frozen_at,
                               weight_g, volume_ml, count, count_unit)
  select old.household_id, old.id, old.name, old.details, old.category_id, c.name, old.quantity, old.frozen_at,
         old.weight_g, old.volume_ml, old.count, old.count_unit
  from public.categories c
  where c.id = old.category_id;
  return old;
end;
$$;

-- Only run by the trigger.
revoke execute on function public.log_item_removal() from public, anon, authenticated;

commit;
