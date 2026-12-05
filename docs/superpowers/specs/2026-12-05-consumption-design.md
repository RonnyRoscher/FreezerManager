# Verbrauch – Design

Datum: 2026-12-05

## Warum

Der Haushalt möchte wissen, **wie schnell bestimmte Lebensmittel verbraucht werden**, und zwar
für zwei Zwecke (Wunsch: „am besten beides“):

1. **Rückblick:** Was wurde wann und wie schnell gegessen?
2. **Planung:** Wie lange reicht der Vorrat noch, und reicht er bis zum nächsten Nachschub?
   Viele Lebensmittel kommen saisonal (Fisch aus der Angelsaison, Beeren, Pilze, Kräuter aus der
   Ernte); die Planungsfrage lautet dann „Bis April brauchen wir noch ca. 8, da sind 6 – es
   fehlen 2“.

Grundlage sind die **Entnahmen**. Heute löscht „Entnehmen“ den Eintrag ohne Spur; es gibt keine
Historie. Darum wird ab der Umstellung jede Entnahme protokolliert. Frühere Entnahmen lassen
sich nicht rekonstruieren (vom Nutzer akzeptiert).

## Ziele

- Jede Entnahme wird **lückenlos** protokolliert – auch von Geräten mit älterer App-Version.
  „Rückgängig“ nach dem Entnehmen entfernt den Protokolleintrag wieder.
- Neue Seite **„Verbrauch“** mit
  - Rückblick: Entnahmen pro Monat als Balkendiagramm und Durchschnitt pro Monat,
  - Prognose „reicht noch ca. N Monate“,
  - Prognose bis zum nächsten Nachschub („bis April fehlen ca. 2“), mit dem erwarteten
    Nachschub **automatisch aus den Einfrierdaten** geschätzt (Weg A) und sichtbar begründet.
- Auswertung auf zwei Ebenen: **je Gruppe** (wie in der Kachelansicht, Name ohne Zahlen) und
  **je Kategorie**.

## Nicht-Ziele

- Saison bzw. Nachschubtermin von Hand eintragen (Weg B) – kann später kommen; das Design soll
  es nicht verbauen.
- Mengen in Gramm/Kilo summieren. Gezählt wird in **Einträgen (Packungen)**; das Feld „Menge“
  ist Freitext.
- Vergangene Entnahmen nachträglich erfassen oder importieren.
- Entnahmen im Protokoll bearbeiten oder löschen (außer über „Rückgängig“).
- Benachrichtigungen („Bachforelle wird knapp“).

## Anti-Ziele

- Das Entnehmen funktioniert anders oder langsamer als heute, oder Bestandsansichten
  (Übersicht, Suche, Scannen, Live-Aktualisierung) verhalten sich anders.
- Eine Prognose aus zu wenigen Daten, die wie eine sichere Aussage aussieht.
- Daten des Haushalts gehen an einen fremden Dienst.
- Ein Haushalt sieht Entnahmen eines anderen Haushalts.

## Ansätze

Mitschreiben der Entnahmen (gewählt: **1**):

1. **Die Datenbank schreibt mit (gewählt):** neue Tabelle, eine Trigger-Funktion legt beim
   Löschen eines Eintrags automatisch eine Protokollzeile an; beim Wiedereinfügen desselben
   Eintrags („Rückgängig“) wird sie entfernt. Lückenlos, unabhängig von der App-Version, das
   Entnehmen in der App bleibt unverändert. Kosten: etwas mehr SQL in der Umstellung.
2. Die App schreibt nach dem Löschen eine Zeile: zwei getrennte Schritte, bei
   Verbindungsabbruch fehlt die Entnahme, alte App-Versionen schreiben nichts.
3. Einträge nicht mehr löschen, sondern als entnommen markieren: jede lesende Stelle müsste
   angepasst werden – größtes Risiko für den bestehenden Bestand.

Nachschubtermin (gewählt: **A**): A – automatisch aus den Monaten, in denen eine Gruppe bisher
eingefroren wurde; B – von Hand je Kategorie/Gruppe (später).

## Entwurf

### Datenbank (Migration `0003_removals.sql`)

Tabelle `public.removals`:

| Spalte | Typ | Bedeutung |
|---|---|---|
| `id` | uuid, PK, `gen_random_uuid()` | |
| `household_id` | uuid, not null, → `households(id)` **on delete cascade** | Haushalt des Eintrags |
| `item_id` | uuid, not null | id des gelöschten Eintrags (kein FK, der Eintrag ist weg) |
| `name` | text, not null | Name zum Zeitpunkt der Entnahme |
| `category_id` | uuid, → `categories(id)` **on delete set null** | |
| `category_name` | text, not null | Kategoriename zum Zeitpunkt der Entnahme (falls die Kategorie später gelöscht wird) |
| `quantity` | text | Menge (Freitext), nur zur Anzeige |
| `frozen_at` | date, not null | Einfrierdatum des Eintrags |
| `removed_at` | timestamptz, not null, `now()` | Zeitpunkt der Entnahme |

- Index auf `(household_id, removed_at)` und auf `item_id`.
- **Trigger nach `delete` auf `items`** (je Zeile, `security definer`): fügt eine Zeile mit den
  Werten des gelöschten Eintrags ein; `category_name` aus `categories`.
- **Trigger nach `insert` auf `items`** (je Zeile, `security definer`): löscht Zeilen in
  `removals` mit `item_id = new.id`. Das macht „Rückgängig“ (`restoreItem` fügt denselben
  Eintrag mit derselben id wieder ein) rückstandsfrei. Neue Einträge haben neue ids und treffen
  nichts.
- **Zugriff (RLS):** Lesen nur für den eigenen bzw. aktiven Haushalt
  (`household_id = public.current_household()`, wie bei den anderen Tabellen). Kein Einfügen,
  Ändern oder Löschen durch Clients; das tun nur die Trigger.
- Wird ein Haushalt gelöscht, verschwindet sein Protokoll mit (cascade), damit das Protokoll das
  Löschen eines leeren Haushalts nicht blockiert.
- Jedes Löschen eines Eintrags gilt als Entnahme. Heute ist „Entnehmen“ der einzige Weg, einen
  Eintrag zu löschen.
- Bestehende Daten bleiben unberührt; das Protokoll beginnt leer.
- Die Umstellung führt der Nutzer wie bei den Haushalten selbst im Supabase-SQL-Editor aus; er
  bekommt eine Schritt-für-Schritt-Anleitung. Die App muss **auch vor der Umstellung**
  funktionieren: fehlt die Tabelle, zeigt die Verbrauchsseite einen Hinweis („Die
  Verbrauchsauswertung ist noch nicht eingerichtet.“), alle anderen Seiten wie gehabt.

### App-Daten

- Typ `Removal { id, item_id, name, category_id, category_name, quantity, frozen_at, removed_at }`.
- `Repository.listRemovals(): Promise<Removal[]>` – alle Entnahmen des aktiven Haushalts.
- Supabase: einfache Abfrage auf `removals`. Speicher-/Demo-Repository: führt das Protokoll beim
  `removeItem` selbst und entfernt es bei `restoreItem`, damit sich die App ohne Supabase genauso
  verhält. Die Demo-Daten bekommen eine erfundene Entnahme-Historie (mehrere Monate, saisonale
  Fischgruppe), damit die Seite im Demo-Modus etwas zeigt.

### Gruppierung

- Gruppe = `groupName(name)` aus `src/domain/tiles.ts` (Wörter mit Ziffern entfernt),
  Schlüssel in Kleinbuchstaben, **je Kategorie** – genau wie die Kachelansicht.
- Kategorie einer Entnahme: `category_id`, wenn die Kategorie noch existiert (aktueller Name),
  sonst `category_name`.
- Bestand einer Gruppe = Anzahl der aktuellen Einträge (`listItems`) mit gleichem
  Kategorie-/Gruppenschlüssel.

### Berechnungen (reine Funktionen, gut testbar)

- **Monatsreihe:** Entnahmen pro Kalendermonat für die letzten 12 Monate inkl. laufendem Monat.
- **Verbrauchsrate** (Einträge pro Monat): Entnahmen der Gruppe in den letzten **180 Tagen**
  geteilt durch die abgedeckte Zeit in Monaten (Tage / 30,4). Abgedeckt ist
  `min(180 Tage, Tage seit der ersten protokollierten Entnahme des Haushalts)` – so verzerrt der
  späte Start des Protokolls die Rate nicht.
- **Genug Daten** für Prognosen, wenn das Protokoll des Haushalts mindestens **30 Tage** abdeckt
  und die Gruppe mindestens **2 Entnahmen** im Zeitraum hat. Sonst statt Prognose:
  „Noch zu wenig Daten“ (bei < 30 Tagen mit „Prognose ab <Datum>“).
- **Reicht noch:** Bestand / Rate, angezeigt gerundet („ca. 3 Monate“; unter 1 Monat „unter
  einem Monat“; Bestand 0 „aufgebraucht“).
- **Saison (Weg A):** Monate (1–12), in denen Einträge der Gruppe eingefroren wurden – aus
  `frozen_at` des aktuellen Bestands **und** der protokollierten Entnahmen.
  - Mindestens **3** Einfrierdaten nötig, sonst keine Saison.
  - Die größte Lücke aufeinanderfolgender Monate ohne Einfrieren (zyklisch über den
    Jahreswechsel) bestimmen. Ist sie **mindestens 4 Monate** lang, ist die Gruppe saisonal;
    Saisonbeginn = erster Monat nach der Lücke, Saisonende = letzter Monat vor der Lücke.
  - Liegt heute in der Saison: kein Nachschubtermin, Hinweis „Saison läuft (Apr–Sep)“.
  - Sonst: nächster Nachschub = 1. des nächsten Saisonbeginn-Monats.
- **Bis zum Nachschub:** Bedarf = Rate × Monate bis zum Nachschub; fehlend =
  `max(0, aufrunden(Bedarf − Bestand))`. Anzeige „Bis April: Bedarf ca. 8, Bestand 6 – es fehlen
  ca. 2“ bzw. „Bis April: reicht“. Immer mit Begründung „bisher eingefroren Apr–Sep“.
- Kategorie-Ebene: Summen über ihre Gruppen (Monatsreihe, Rate, Bestand, reicht noch). Keine
  Saisonprognose auf Kategorie-Ebene (Gruppen einer Kategorie haben verschiedene Saisons).

### Seite „Verbrauch“

- Route `/verbrauch`, eigener Eintrag „Verbrauch“ in der Navigation (zwischen „Übersicht“ und
  „Scannen“), Symbol `◔`. *(Meine Entscheidung; die Leiste am Handy hat dann 5 bzw. beim Admin 6
  Einträge – muss am 360-px-Handy lesbar bleiben.)*
- Oben Auswahl der Kategorie (`Alle Kategorien` + Kategorien, gemerkt wie die Übersichtsansicht
  per `sessionStorage`).
- **Kategorie-Karte(n):** Name, Bestand, Ø pro Monat, reicht noch, Balkendiagramm der letzten 12
  Monate.
- **Gruppen-Zeilen** unter ihrer Kategorie: Name, Bestand, Ø pro Monat, reicht noch,
  Nachschub-Zeile (falls saisonal), kleines Balkendiagramm (12 Monate).
  - Sortierung: Gruppen mit Prognose nach „reicht noch“ (knappste zuerst), dann Gruppen ohne
    genug Daten alphabetisch.
  - Gruppen mit Entnahmen, aber ohne Bestand, erscheinen mit „aufgebraucht“ (für den Rückblick).
  - Gruppen mit Bestand, aber ohne Entnahmen: „noch keine Entnahmen“.
- **Diagramme:** selbst gezeichnete SVG-Balken (keine Diagramm-Bibliothek), Monatskürzel als
  Achse, Wert per `title` bzw. zugänglicher Text („Juni: 3 Entnahmen“), Farben aus den
  bestehenden CSS-Variablen, hell/dunkel passend.
- Leere Zustände: Protokoll leer → „Noch keine Entnahmen protokolliert. Ab jetzt wird jede
  Entnahme gezählt.“; Tabelle fehlt → Hinweis oben; Ladefehler wie auf anderen Seiten.
- Daten werden beim Öffnen geladen (kein Live-Abo nötig).

### Sichtbare Texte (Deutsch)

„Verbrauch“, „Ø 2,5 pro Monat“, „reicht noch ca. 3 Monate“, „reicht noch unter einem Monat“,
„aufgebraucht“, „noch keine Entnahmen“, „Noch zu wenig Daten“, „Saison läuft (Apr–Sep)“,
„Bis April: Bedarf ca. 8, Bestand 6 – es fehlen ca. 2“, „Bis April: reicht“,
„bisher eingefroren Apr–Sep“. Monatsnamen deutsch.

### Tests

- SQL (wie bestehende SQL-Tests): Löschen eines Eintrags legt genau eine Protokollzeile mit
  richtigen Werten an; Wiedereinfügen derselben id entfernt sie; neues Einfügen berührt nichts;
  Haushalt A sieht keine Entnahmen von Haushalt B; Clients können nicht direkt schreiben;
  Löschen eines Haushalts löscht sein Protokoll.
- Repository-Speicher: `removeItem` protokolliert, `restoreItem` nimmt es zurück.
- Berechnungen: Monatsreihe, Rate mit kurzem Protokoll, Schwellen für „zu wenig Daten“,
  „reicht noch“-Rundung, Saison inkl. Jahreswechsel (z. B. Nov–Feb), ganzjährige Gruppe ohne
  Saison, < 3 Einfrierdaten, heute in der Saison, fehlende Menge bis zum Nachschub.
- Seite: Kategorieauswahl, Sortierung, „aufgebraucht“, „noch keine Entnahmen“, Hinweis bei
  fehlender Tabelle, leeres Protokoll, Navigationseintrag.
- Manuell: am Handy ansehen; Entnehmen + Rückgängig gegen die echte Datenbank nach der
  Umstellung.

## Dem Umsetzenden überlassen

- Genaue Gestaltung der Karten und Diagramme (passend zum bestehenden Stil).
- Aufteilung in Dateien und Funktionsnamen der Berechnungen.
- Wie die fehlende Tabelle erkannt wird (Fehlercode der Supabase-Abfrage).
- Inhalt der erfundenen Demo-Historie.
