-- FreezerManager: Vorschau für 0005_quantity_numbers.sql
--
-- Ändert nichts. Zeigt für jede Mengenangabe (Bestand und Entnahmen), was die Umstellung
-- daraus macht: Gramm, Milliliter, Anzahl, Einheit und was an die Details angehängt wird.
-- Im SQL Editor komplett ausführen.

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

select q.quantity as alt, p.weight_g as gramm, p.volume_ml as ml, p.count as anzahl, p.count_unit as einheit,
       p.rest as zu_details, count(*)::int as eintraege
from (select quantity from public.items union all select quantity from public.removals) q
cross join lateral pg_temp.parse_quantity(q.quantity) p
where q.quantity is not null
group by 1, 2, 3, 4, 5, 6
order by eintraege desc, alt;
