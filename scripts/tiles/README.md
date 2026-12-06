# Kachel-Fotos

Einmalige Werkzeuge, um Fotos von Wikimedia Commons für die Kachelansicht auszuwählen.
Nicht Teil der App.

1. Suchbegriff je Schlüssel in `terms.json` eintragen (Kategorie: `kategorie`, Gruppe:
   `kategorie/gruppe`, Kleinbuchstaben).
2. `python3 -I search_candidates.py terms.json KANDIDATEN.json` sammelt freie Fotos (langsam,
   Commons drosselt).
3. Gewählte Commons-Datei (`File:…`) und deutschen Titel in `selection.json` eintragen.
4. `python3 -I fetch_tiles.py selection.json ../..` lädt die Fotos (500 px), schneidet sie auf
   480 × 360 WebP zu (`public/tiles/`) und schreibt `src/tiles/credits.json`. Vorhandene Kacheln
   bleiben erhalten; `REFETCH=1` erzeugt alle neu.
   Eigenes Foto statt Commons: Datei nach `own/` legen und in `selection.json` statt `"file"`
   `"own": "own/<name>.jpg"` eintragen. Es braucht keinen Bildnachweis und erscheint nicht auf
   der Seite „Bildnachweise“.
5. `npx vitest run src/tiles` prüft, dass jedes Foto existiert und eine freie Lizenz hat.
