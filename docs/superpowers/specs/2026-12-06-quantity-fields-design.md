# Mengen als Zahlen – Konzept

## Ziel und Warum

Die Menge eines Eintrags ist heute ein freier Text („306 g - 1 Portion“). Damit kann die App
nicht rechnen. Künftig gibt es getrennte Zahlenfelder für **Gewicht (g)**, **Volumen (ml)**
und **Anzahl** mit **Einheit**. Die vorhandenen Einträge und das Entnahme-Protokoll werden
einmalig ausgewertet und umgestellt. Die Verbrauchsansicht schätzt danach nach **Portionen**
statt nach Einträgen und zeigt zusätzlich Gewichts- und Volumenverbrauch.

**Ziele**
- Zahlenfelder im Formular statt Freitext; Etikett, Liste und Detailseite zeigen die Menge
  daraus zusammengesetzt.
- Alle bestehenden Angaben (Bestand und Entnahmen) werden zerlegt; nichts geht verloren.
- Verbrauch: Prognose, Saison-Bedarf und Balken nach Portionen; Gewicht/Volumen pro Sorte
  einsehbar.

**Nicht-Ziele**
- Einheitenumrechnung zwischen Gewicht und Volumen, Nährwerte, Rezepte.
- Löschen des alten Textfelds (kommt in einer späteren Umstellung, wenn alles passt).

**Anti-Ziele** (wäre ein Fehlschlag, auch wenn es technisch läuft)
- Angaben gehen beim Umstellen verloren oder werden stillschweigend falsch gelesen.
- Das Etikett wird länger und schneidet ab.
- Die Umstellung verändert Daten, bevor der Nutzer das Ergebnis gesehen hat.

## Vorgaben aus dem Gespräch

- Flüssigkeiten in Milliliter; Gläser und Stück als Anzahl.
- „VE“ (Verpackungseinheit) ist eine Portion; es war nur die Kurzform fürs Etikett.
- „Glas 2“ ist die laufende Nummer des Glases, keine Menge.
- Weg A: Umstellung in der Datenbank, mit Vorschau vorab; altes Textfeld bleibt als Sicherung.
- Verbrauch primär nach Portionen; Gewicht und Volumen zusätzlich irgendwo einsehbar.

## Ansätze (gewählt: A)

- **A) Datenbank-Umstellung mit Vorschau** – zerlegt Bestand *und* Entnahme-Protokoll; die
  Verbrauchsansicht hat sofort Zahlen für die Vergangenheit. Zerlegung in SQL, gegen alle
  realen Angaben getestet. **Gewählt.**
- B) Knopf in der App – kann das Protokoll nicht ändern (nur die Datenbank schreibt es);
  vergangene Entnahmen blieben ohne Zahlen.
- C) Nur beim Rechnen auslesen – Formular bliebe Freitext; verfehlt den Wunsch.

## Datenmodell

Neue Spalten in `items` und `removals` (alle optional):

| Spalte | Typ | Regel |
|---|---|---|
| `weight_g` | integer | > 0; nicht zusammen mit `volume_ml` |
| `volume_ml` | integer | > 0 |
| `count` | integer | > 0 |
| `count_unit` | text | `Portion`, `Stück`, `Glas`, `Dose`; nur zusammen mit `count` |

`quantity` (Text) bleibt bestehen und wird von der neuen App nicht mehr geschrieben.

Der Entnahme-Trigger (`log_item_removal`) übernimmt künftig auch die vier neuen Spalten.

## Umstellung `0005_quantity_numbers.sql`

1. Spalten anlegen (mit Prüfregeln), Trigger ersetzen.
2. Jede Mengenangabe in `items` und `removals` mit derselben Zerlegungs-Funktion lesen und die
   Spalten füllen; nicht lesbarer Rest wird an `details` angehängt (`Details, Rest`, ohne
   Details nur `Rest`).
3. Die Zerlegungs-Funktion ist eine temporäre Funktion (`pg_temp`), bleibt also nicht in der
   Datenbank zurück. Dieselbe Funktion steht in der **Vorschau** `supabase/preview-0005.sql`,
   die nur `alt → Gewicht | Volumen | Anzahl | Einheit | Rest` auflistet und nichts ändert.
   Ein Test stellt sicher, dass beide Funktionstexte gleich sind.
4. Eine Transaktion; ein zweiter Lauf schlägt fehl und ändert nichts (wie bei 0003/0004).

### Zerlegungsregeln (aus den realen Angaben)

In dieser Reihenfolge; was eine Regel liest, ist für die folgenden verbraucht:

| Regel | Beispiele | Ergebnis |
|---|---|---|
| Bruch → Rest | „1/5 Glas (Rest)“ | alles Rest, keine Anzahl |
| Glasnummer → Rest | „Glas 2“, „Gals 1“, „kl. Glas 3“, „kl.- Glas 4“, „Glas 14-1 Portion“ | Rest „Glas 2“ / „kl. Glas 3“ („Gals“ → „Glas“) |
| Gewicht | „306 g“, „350g“, „1,5 kg“ | 306 / 350 / 1500 g; nicht „1 g. Fisch“ (g mit Punkt = „ganzer“) |
| Volumen | „750 ml“, „0,5 l“ | 750 / 500 ml |
| Zahl + Einheit | „1 Portion“, „2 Portionen“, „1 VE“, „3 Stück(e)“, „Stk.“, „1 Dose“, „1 Glas“, „Port.“ | Anzahl + Einheit (VE → Portion) |
| Einheit ohne Zahl | „kl. Glas“, „Kleines Glas“, „Glas“ (ohne andere Anzahl) | 1 Glas; „kl.“/„Kleines“ als Rest |
| Rest | „Fisch kpl.“, „Angeln“, „div. Port.“, „Zweige“, „Geschn.“, „Schachtel“, „1 g. Fisch“ | an Details angehängt |

Bindestriche, doppelte Leerzeichen und Rest aus reinen Trennzeichen entfallen. „Glas“ ohne
Zahl neben einer anderen Anzahl („Glas - 1 Portion“) ergibt 1 Portion und Rest „Glas“.
Der Test enthält **alle** Angaben aus der Liste des Nutzers mit ihrem erwarteten Ergebnis.

## App

- **Formular:** Ein Mengenfeld mit Auswahlknöpfen **Gewicht (g) / Volumen (ml)** – nur eins
  von beiden ergibt Sinn –, dazu „Anzahl“ und „Einheit“ (Auswahl, Vorgabe Portion). Nur ganze
  Zahlen > 0 oder leer; sonst Hinweis „Bitte ganze Zahl angeben“. Einheit ohne Anzahl wird
  nicht gespeichert. In der Datenbank ist höchstens eine der Spalten `weight_g`/`volume_ml`
  gefüllt (Prüfregel).
- **Vorauswahl:** Wird ein Name gewählt oder eingetippt, den es schon gab (Bestand oder
  Entnahmen, Vergleich ohne Groß-/Kleinschreibung), stellt das Formular Gewicht/Volumen so
  ein wie beim jüngsten Eintrag dieses Namens, der eine der beiden Angaben hat; ebenso die
  Einheit der Anzahl. Ohne Vorgeschichte: Gewicht und Portion. Geschieht nur beim Ändern des
  Namens; eine eigene Wahl danach bleibt bestehen. Beim Bearbeiten gilt die gespeicherte
  Angabe des Eintrags.
- **Anzeige** (Liste, Entnehmen, Detail): „306 g · 1 Portion“, „750 ml“, „2 Gläser“;
  ab 1000 als „1,2 kg“ / „1,5 l“. Mehrzahl: Portionen, Stück, Gläser, Dosen.
- **Etikett:** Kurzformen „306 g · 1 Port.“, „2 Stk.“, „1 Gl.“, „1 Dose“; kg/l wie oben.
- **Übergang:** Hat ein Eintrag keine Zahlen, aber noch den alten Text (angelegt mit der
  alten App zwischen Umstellung und Veröffentlichung), wird der alte Text angezeigt.
- Demo-Daten und Speicher-Repository auf die neuen Felder umstellen.

## Verbrauchsansicht

- **Portionen statt Einträge:** Jeder Eintrag zählt mit seiner Anzahl (gleich welcher
  Einheit), ohne Anzahl als 1. Das gilt für Bestand, Rate, Prognose, Saison-Bedarf und Balken.
- **Einheitenname** einer Sorte: die häufigste Einheit ihrer Einträge („Ø 2 Gläser pro
  Monat“); Kategorien sagen „Portionen“.
- **Gewicht/Volumen:** eine zusätzliche Zeile je Sorte, nur wenn Angaben vorhanden sind:
  „Gewicht: Bestand 1,8 kg · Ø 650 g pro Monat“ bzw. „Volumen: …“. Die Rate stammt aus den
  Entnahmen mit Gewichtsangabe im selben Zeitraum wie die Portionsrate.

## Reihenfolge der Veröffentlichung

1. Nutzer führt die Vorschau aus und prüft sie.
2. Nutzer führt `0005` aus und prüft mit `check-migration.sql` Teil 5.
3. Direkt danach wird die neue App veröffentlicht (sie setzt die Spalten voraus).

## Dem Umsetzer überlassen (meine Entscheidungen, korrigierbar)

- Stück/Glas/Dose zählen für die Schätzung wie Portionen (eine Annäherung).
- Gewicht-/Volumenzeile im Verbrauch statt eigener Ansicht.
- Formatierung kg/l ab 1000 mit einer Nachkommastelle.
- Die Vorauswahl stellt auch die Einheit der Anzahl ein (nicht nur Gewicht/Volumen).
