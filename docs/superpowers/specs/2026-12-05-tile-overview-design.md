# Kachelansicht in der Übersicht – Design

Datum: 2026-12-05

## Warum

Der Haushalt möchte auf einen Blick sehen, **wie viel von jeder Lebensmittelkategorie noch da
ist** und **ob davon schon etwas älter ist und verbraucht werden sollte**. Die bisherigen
Listenansichten („nach Kategorie“, „nach Alter“) zeigen jeden Eintrag einzeln; bei vielen
Einträgen gleicher Art („Bachforelle 8/26“, „Bachforelle 7/13“ …) geht der Überblick verloren.
Schöne, passende Fotos sollen die Ansicht angenehm und schnell erfassbar machen.

## Ziele

- Dritte Ansicht **„Kacheln“** auf der Übersichtsseite.
- Oberste Ebene: eine Kachel je Kategorie mit Foto, Name, Anzahl und Markierung für
  überfällige / bald fällige Einträge.
- Tipp auf eine Kategorie klappt sie auf: Kacheln für **Gruppen** (Name ohne Zahlen) mit Foto,
  Anzahl und ältestem Einfrierdatum.
- Tipp auf eine Gruppe zeigt die einzelnen Einträge wie in der Liste.
- Jede Kategorie und jede heutige Gruppe hat ein passendes, frei lizenziertes **Foto**, fest in
  die App eingebaut, mit Bildnachweisen.

## Nicht-Ziele

- Automatisches Laden oder Erzeugen von Bildern für neue Namen (Bildarchiv-Suche, Bild-KI).
  Kann später ergänzt werden (Weg 2/3), ohne die Ansicht umzubauen.
- Hochladen eigener Fotos durch den Nutzer.
- Zusammenführen ähnlicher, aber verschieden geschriebener Namen („Pute Hals“ /
  „Pute Halsfleisch“, „Johannes Beere“ / „Johannisbeere“).
- Änderungen an der Datenbank.

## Anti-Ziele

- Lebensmittelnamen des Haushalts gehen an einen fremden Dienst.
- Bilder mit unklarer oder nicht-kommerziell beschränkter Lizenz (NC/ND) oder ohne
  Quellenangabe.
- Eine Kachel ohne Bild oder mit kaputtem Bild.

## Ansätze (gewählt: 1)

1. **Feste Bildersammlung** (gewählt, Fotos): einmalig freie Fotos von Wikimedia Commons für
   alle heutigen Kategorien und Gruppen auswählen, verkleinert in die App einbauen. Keine
   Kosten, kein externer Dienst zur Laufzeit; neue Namen bekommen ein Ersatzbild.
2. Wie 1 plus automatische Suche in freien Archiven für neue Namen – Treffer oft daneben, Namen
   gehen an das Archiv.
3. Bild-KI über eine Supabase-Funktion – einheitlicher Stil, aber kostenpflichtiger Zugang,
   geheimer Schlüssel, mehr Einrichtung.

## Entwurf

### Ansicht

- Umschalter auf der Übersicht: `nach Kategorie | nach Alter | Kacheln`. Die gewählte Ansicht
  wird wie heute gemerkt (`localStorage`, bestehender Schlüssel der Ansicht).
- Filter „Gerät“ und „Suche“ gelten auch für die Kacheln (gezählt wird nur, was den Filter
  passiert). Kategorien ohne passende Einträge erscheinen nicht.
- **Kategorie-Kachel:** Foto, Kategoriename, Anzahl der Einträge; darunter, falls vorhanden,
  „● N überfällig“ (rot) und/oder „● N bald fällig“ (orange). „Überfällig“/„bald fällig“ wie
  heute über `expiryStatus(frozen_at, category.max_months, today)`.
- Kategorien alphabetisch (wie „nach Kategorie“).
- **Aufklappen:** Tipp auf eine Kategorie-Kachel klappt darunter (über die volle Breite) ihre
  Gruppen-Kacheln auf; erneuter Tipp klappt zu. Es ist höchstens eine Kategorie offen; das
  Öffnen einer anderen schließt die vorige. *(Meine Entscheidung: übersichtlicher am Handy.)*
- **Gruppen-Kachel:** Foto, Gruppenname, Anzahl, ältestes Einfrierdatum („ältestes:
  01.05.2026“). Das Datum ist rot bei überfällig, orange bei bald fällig (Status des ältesten
  Eintrags).
- Gruppen innerhalb einer Kategorie nach ältestem Einfrierdatum sortiert, älteste zuerst; bei
  Gleichstand alphabetisch. *(Meine Entscheidung: was zuerst weg muss, steht vorne.)*
- **Einträge:** Gruppen-Kacheln lassen sich ebenfalls aufklappen (Wunsch des Nutzers): Tipp auf
  eine Gruppen-Kachel zeigt unter der Gruppenreihe die Liste der enthaltenen Einträge mit der bestehenden `ItemRow` (nach Alter sortiert), von dort wie gewohnt zum
  Eintrag / Entnehmen. Höchstens eine Gruppe offen.
- Kacheln sind Buttons mit `aria-expanded`; Raster passt sich der Breite an (am Handy 2–3,
  am PC mehr Spalten). Fotos im Seitenverhältnis 4 : 3, `object-fit: cover`.
- Leere Zustände wie heute („Noch nichts eingefroren.“, „Keine Treffer.“, Ladefehler).

### Gruppenname

`groupName(name: string): string`:

1. Name in Wörter (durch Leerzeichen getrennt) zerlegen.
2. Jedes Wort entfernen, das eine Ziffer enthält („8/26“, „06/26“, „2x“, „500g“).
3. Rest mit einfachen Leerzeichen verbinden, außen trimmen.
4. Bleibt nichts übrig (Name nur aus Zahlen), den getrimmten Originalnamen nehmen.

Beispiele: „Bachforelle 8/26“ → „Bachforelle“; „Pute 06/26 Halsfleisch“ →
„Pute Halsfleisch“; „Roher Rogen 05/26“ → „Roher Rogen“; „Brennnessel Spinat“ unverändert.

Gruppiert wird **pro Kategorie** nach dem Schlüssel `groupName(name)` in Kleinbuchstaben.
Angezeigt wird die Schreibweise des ältesten Eintrags der Gruppe.

### Bilder

- **Zuordnung** über eine Tabelle im Code (`src/tiles/tileImages.ts`), Schlüssel aus
  normalisierten Namen (Kleinbuchstaben, Leerzeichen zusammengefasst):
  - Kategorie: `kategorie`
  - Gruppe: `kategorie/gruppe` (z. B. `geflügel/hühnchen`, `fertiggerichte/hühnchen`,
    `suppen & soßen/hühnchen` – je Kategorie ein eigenes Foto)
- **Ersatzreihenfolge** für eine Gruppe: Foto `kategorie/gruppe` → Foto einer gleichnamigen
  Gruppe in einer anderen Kategorie → Foto der Kategorie → neutrales Platzhalterbild.
  Für eine Kategorie: Foto der Kategorie → Platzhalter.
- Das neutrale Platzhalterbild ist eine kleine SVG-Grafik in der App (kein Foto), z. B. eine
  stilisierte Schneeflocke.
- Lädt ein Foto nicht (offline, Fehler), zeigt die Kachel den Platzhalter (`onError`).
- **Dateien:** `public/tiles/<name>.webp`, 480 × 360 px, WebP, Ziel unter ~40 KB je Bild.
  Dateinamen aus ASCII (z. B. `fisch--bachforelle.webp`).
- **Caching:** Die Fotos werden **nicht** in den Service-Worker-Precache aufgenommen (sonst
  lädt jedes Update alle Fotos). Stattdessen Workbox-`runtimeCaching` `CacheFirst` für
  `/tiles/` mit Ablauf (z. B. 200 Einträge, 1 Jahr). `globPatterns` enthält kein `webp`.
- **Benötigte Fotos** (Stand der Liste vom 2026-12-05):
  - Kategorien: Fertiggerichte, Fisch, Fonds, Geflügel, Gemüse, Gewürze, Honig, Kompott,
    Kräuter, Marmelade/Gelees, Obst, Pilze, Speise-Eis, Suppen & Soßen, dazu die übrigen
    Standardkategorien Fleisch, Brot & Backwaren, Sonstiges.
  - Gruppen:
    - Fertiggerichte: Buletten, Hühnchen
    - Fisch: Bachforelle, Bachsaibling, Döbel, Flussbarsch, Roher Rogen, SpK-Karpfen, Stör
    - Fonds: Fisch-Fond, Geflügel Fond
    - Geflügel: Hühnchen, Pute Hals, Pute Halsfleisch, Pute Schnitzel
    - Gemüse: Bärlauch, Bohnen, Brennnessel Spinat, Kohlrabi, Möhren
    - Gewürze: Chili, Pfeffer, Piment, Safran, Senf, Wacholder
    - Honig: Honig
    - Kompott: Brombeere, Heidelbeeren, Johannes Beere, Pflaume, Stachelbeere
    - Kräuter: Basilikum Blätter, Dill, Estragon, Petersilie, Rosmarien
    - Marmelade/Gelees: Holunder, Johannes Beere
    - Obst: Heidelbeeren
    - Pilze: Waldpilze
    - Speise-Eis: Eiscreme
    - Suppen & Soßen: Hühnchen
- **Auswahl:** Fotos von Wikimedia Commons mit Lizenz Public Domain, CC0, CC BY oder CC BY-SA.
  Bevorzugt: das Lebensmittel als Speise/Zutat erkennbar (Kompott im Glas, Gelee, Fond),
  ruhiger Hintergrund. Gleicher Inhalt darf für mehrere Schlüssel genutzt werden (z. B.
  „Pute Hals“ und „Pute Halsfleisch“).
- **Freigabe durch den Nutzer:** Vor dem Einbau bekommt der Nutzer die Auswahl zum Ansehen
  (Vorschauseite oder Liste mit Links). Er kann einzelne Fotos ablehnen; dafür wird ein
  anderes gesucht.
- **Bildnachweise:** Datei `src/tiles/tileImages.ts` enthält je Foto Titel, Urheber, Lizenz
  (Kurzname + Link) und Link zur Commons-Seite. Seite **„Bildnachweise“** (Route
  `/bildnachweise`), verlinkt unten auf der Einstellungsseite, listet alle Fotos mit diesen
  Angaben (CC BY/BY-SA verlangen Urheber, Lizenz, Quelle und Hinweis auf Bearbeitung:
  „verkleinert und zugeschnitten“).

### Demo-Modus

Die Demo-Daten bekommen ein paar Einträge mit Zahlen im Namen und mehreren Einträgen je Gruppe,
damit die Kachelansicht ohne Supabase ausprobiert werden kann.

### Tests

- `groupName`: Beispiele oben, Zahl in der Mitte, nur Zahlen, mehrfache Leerzeichen.
- Gruppierung: pro Kategorie, Groß-/Kleinschreibung, Sortierung nach ältestem Datum,
  angezeigte Schreibweise, Zähler überfällig/bald fällig.
- Bildauswahl: Ersatzreihenfolge (eigene Gruppe → gleichnamige Gruppe → Kategorie →
  Platzhalter); jeder Eintrag der Tabelle zeigt auf eine vorhandene Datei in `public/tiles/`
  und hat vollständige Nachweisangaben.
- Seite: Umschalter merkt „Kacheln“; Filter wirkt; Aufklappen/Zuklappen, nur eine Kategorie und
  eine Gruppe offen; Einträge erscheinen und verlinken; Platzhalter bei Bildfehler.
- Bildnachweise-Seite listet jedes Foto.
- Manuell: Ansicht am Handy und PC ansehen; Fotos laden; offline nach einmaligem Laden.

## Dem Umsetzenden überlassen

- Genaue Farben, Abstände, Schriftgrößen der Kacheln (passend zum bestehenden Stil).
- Wie das Aufklappen technisch im Raster umgesetzt wird (z. B. Zeile über volle Breite).
- Werkzeug zum Verkleinern der Fotos (z. B. `sharp` oder ImageMagick, nur zum einmaligen
  Erzeugen, nicht als App-Abhängigkeit).
