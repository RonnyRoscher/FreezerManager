-- FreezerManager: Prüfung der Umstellungen (nur lesend, ändert nichts).
-- Im Supabase SQL Editor jeweils einen Teil markieren und ausführen.

-- ===========================================================================
-- TEIL 1: Zeilenzahlen je Tabelle
-- Läuft VOR und NACH 0002. Vor und nach der Umstellung müssen die Zahlen
-- identisch sein (bzw. im Test-Projekt mit denen der Produktion übereinstimmen).
-- ===========================================================================

select 'freezers' as tabelle, count(*) as zeilen from public.freezers
union all select 'compartments', count(*) from public.compartments
union all select 'categories', count(*) from public.categories
union all select 'items', count(*) from public.items
order by tabelle;

-- ===========================================================================
-- TEIL 2: Haushalte (erst NACH 0002 ausführen; vorher gibt es household_id nicht)
-- ===========================================================================

-- 2a) Zeilen je Haushalt. Nach der Umstellung steht alles bei "Unser Haushalt".
select h.name as haushalt,
       (select count(*) from public.freezers f where f.household_id = h.id) as freezers,
       (select count(*) from public.compartments c where c.household_id = h.id) as compartments,
       (select count(*) from public.categories k where k.household_id = h.id) as categories,
       (select count(*) from public.items i where i.household_id = h.id) as items,
       (select count(*) from public.profiles p where p.household_id = h.id) as mitglieder
from public.households h
order by h.name;

-- 2b) Zeilen ohne Haushalt: jede Zeile muss 0 sein.
select 'freezers' as tabelle, count(*) as ohne_haushalt from public.freezers where household_id is null
union all select 'compartments', count(*) from public.compartments where household_id is null
union all select 'categories', count(*) from public.categories where household_id is null
union all select 'items', count(*) from public.items where household_id is null
union all select 'profiles', count(*) from public.profiles where household_id is null
order by tabelle;

-- ===========================================================================
-- TEIL 3: Entnahme-Protokoll (erst NACH 0003 ausführen)
-- ===========================================================================

-- 3a) Protokollierte Entnahmen. Direkt nach der Umstellung 0, danach eine je Entnahme.
select count(*)::int as entnahmen from public.removals;

-- 3b) Beide Trigger müssen aufgeführt sein: items_log_removal und items_unlog_removal.
select tgname as trigger from pg_trigger
where tgrelid = 'public.items'::regclass and tgname in ('items_log_removal', 'items_unlog_removal')
order by tgname;

-- ===========================================================================
-- TEIL 4: Details im Entnahme-Protokoll (erst NACH 0004 ausführen)
-- ===========================================================================

-- 4a) Eine Zeile: details | text
select column_name, data_type from information_schema.columns
where table_schema = 'public' and table_name = 'removals' and column_name = 'details';

-- 4b) Die letzten Entnahmen mit ihren Details (vor der Umstellung leer).
select name, details, removed_at from public.removals order by removed_at desc limit 5;

-- ===========================================================================
-- TEIL 5: Mengen als Zahlen (erst NACH 0005 ausführen)
-- ===========================================================================

-- 5a) Einträge mit und ohne Zahlen. Ohne Zahlen bleiben nur Einträge, deren Menge leer war
--     oder sich gar nicht lesen ließ (z. B. „1/5 Glas (Rest)“).
select 'eingelagert' as wo, count(*) filter (where weight_g is not null or volume_ml is not null or count is not null)::int as mit_zahlen,
       count(*) filter (where weight_g is null and volume_ml is null and count is null)::int as ohne_zahlen
from public.items
union all
select 'entnommen', count(*) filter (where weight_g is not null or volume_ml is not null or count is not null)::int,
       count(*) filter (where weight_g is null and volume_ml is null and count is null)::int
from public.removals;

-- 5b) Die zehn neuesten Einträge mit ihren Zahlen.
select name, weight_g, volume_ml, count, count_unit, details, quantity as alt
from public.items order by created_at desc limit 10;
