# Offline Interactive Family Tree (Single-File HTML + GEDCOM 5.5.1)

A 100% private, offline, zero-dependency interactive genealogy application packed into a **single self-contained `index.html` file** — with optional local saving via Python (`studio.py`).

No cloud accounts, no tracking, no build step, no Node.js required. Open `index.html` directly in any modern browser, import a `.ged` / `.zip` file from **MyHeritage, Ancestry, FamilySearch, Gramps, or Geni**, or build your family tree from scratch.

---

## Key Features

- **11 Interactive Views (all synced automatically with your tree):**
  1. **Family Tree** — pan/zoom SVG tree with ancestors & descendants, focus/reroot on any person, color-coded grandparent lines auto-named from your tree.
  2. **Fan Chart** — semicircular multi-generation ancestor fan chart.
  3. **World Map** — offline vector map + optional OpenStreetMap tiles, automatic bounding-box fit, timeline playback, migration arcs, built-in ~130-city offline gazetteer + opt-in OSM Nominatim geocoder for smaller villages.
  4. **Birthdays & Anniversaries** — automatic calendar of births, deaths, and wedding anniversaries.
  5. **Relationship Calculator** — shortest kinship path between any two people (in Polish and English).
  6. **Statistics** — generation breakdown, lifespan metrics, top names & surnames, timeline histogram.
  7. **Family Stories** — add rich family stories with clickable `[[person_id|Name]]` links directly to the tree.
  8. **Surnames** — automatic directory of all surnames in your tree with date ranges, places, and clickable person lists.
  9. **Gallery** — portraits, family photos, and cropped archival document scans.
  10. **Historical Timeline (Eras)** — see who in your tree was alive in any year (`1700–present`) and how old they were.
  11. **People Index** — instant full-text search across names, dates, places, occupations, and notes.
- **Full GEDCOM 5.5.1 Support (Import & Export):**
  - Imports `.ged` and `.zip` exports from MyHeritage, Ancestry, FamilySearch, Gramps, Geni (UTF-8 / ANSEL / Windows-1250).
  - Supports **marriages (`MARR`)**, **divorces (`DIV` + date)** with `//` markers on the tree, and **legal vs. biological lineages (`FAMC` / `PEDI adopted` + `PEDI birth`)** with a live **Legal | Biological | Both** switcher.
  - Automatically picks the best starting root (`HOME`), computes generations, assigns branch colors, and updates every tab on import.
- **Export & Print:**
  - Save updated standalone `index.html` directly from the browser (or automatically to disk via `studio.py`).
  - Export **GEDCOM 5.5.1**, **printable SVG / PNG / PDF poster** (A4–A0), or a **self-contained HTML branch slice** to share with a relative.
- **Bilingual UI (PL / EN)** and **Day / Night mode**.

---

## Quick Start

### Option A — Instant (Browser Only, Zero Setup)
1. Download or clone this repository.
2. Double-click **`index.html`** to open it in your browser.
3. Click **"Import GEDCOM (.ged / .zip)"** (you can test with the included fictional `sample_tree.ged`), **"Add first person"**, or **"Load sample tree (demo)"**.
4. When done editing, click **"Save HTML"** to download an updated self-contained `index.html` with all your data embedded.

### Option B — Local Auto-Save Editor (`studio.py`, Python 3.8+)
If you want changes and uploaded photos (`img/p/`) to save directly to disk with automatic timestamped backups in `_kopie/`:
- **Windows:** double-click `start_studio.bat`
- **macOS / Linux:** run `chmod +x start_studio.sh && ./start_studio.sh` (or `python3 studio.py`)
- Open `http://127.0.0.1:8765` in your browser.

*(Optional: install Pillow `pip install pillow` if you want automatic thumbnail resizing for uploaded portraits.)*

---

## Po polsku (Szybki start)

1. Pobierz repozytorium i otwórz **`index.html`** w przeglądarce — aplikacja działa w 100% lokalnie i prywatnie (bez chmury).
2. Kliknij **„Importuj GEDCOM (.ged / .zip)”** (możesz przetestować na fikcyjnym pliku `sample_tree.ged` lub wgrać eksport z MyHeritage / Ancestry / FamilySearch / Gramps), **„Dodaj pierwszą osobę”** albo **„Wypróbuj przykładowe drzewo”**.
3. Wszystkie 11 zakładek (Drzewo, Wachlarz, Mapa, Rocznice, Pokrewieństwa, Statystyki, Ciekawostki, Nazwiska, Galeria, Epoki, Indeks) automatycznie dostosowują się do Twoich danych.
4. Aby zapisywać zmiany i zdjęcia bezpośrednio na dysk z kopiami zapasowymi w `_kopie/`, uruchom `start_studio.bat` (Windows) lub `python3 studio.py` (macOS/Linux).

---

## Repository Structure

```text
.
├── index.html          # Complete single-file application (empty template, ready for your tree)
├── studio.py           # Optional local Python server for direct disk save & photo uploads
├── start_studio.bat    # Windows launcher for studio.py
├── start_studio.sh     # macOS / Linux launcher for studio.py
├── sample_tree.ged     # Fictional 14-person GEDCOM 5.5.1 demo (incl. divorce & biological line)
├── img/
│   ├── p/              # Local portraits & photos (optional)
│   └── s/              # Archival document scans (optional)
├── LICENSE             # MIT License
└── README.md
```

## License

MIT License — free to use, modify, and share.
