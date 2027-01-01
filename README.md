# Offline Interactive Family Tree (HTML + GEDCOM 5.5.1 + 3D Oak)

A 100% private, offline, zero-dependency interactive genealogy application. All your data lives in **one `index.html` file**; the optional 3D view uses the small `js/` folder next to it, and `studio.py` (Python) adds optional saving to disk.

No cloud accounts, no tracking, no build step, no Node.js required. Open `index.html` directly in any modern browser, import a `.ged` / `.zip` file from **MyHeritage, Ancestry, FamilySearch, Gramps, or Geni**, or build your family tree from scratch.

---

![The 3D oak grows with every person you add: 1, 5, 14, 30 and 120 people](docs/3d-growth.jpg)
*The 3D oak grows with your data. The camera moves back as the tree gets bigger, so compare it with the size of the name cards. All names are fictional.*

## Key Features

- **11 Interactive Views (all synced automatically with your tree):**
  1. **Family Tree** — pan/zoom SVG tree with ancestors & descendants, focus/reroot on any person, color-coded grandparent lines auto-named from your tree. Switch to **3D** to see it as a living oak (see below).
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
- **3D Family Oak that grows with your data:**
  - Ancestors sit in the crown, the focus person on the trunk, descendants in the roots.
  - Starts as a young oak with one person and gets taller, wider and thicker with every person you add, up to a full-grown oak at about 80 people. Every edit or GEDCOM import redraws it automatically.
  - Four seasons, day / night, timeline playback (watch the tree fill up year by year), guided fly-through, kinship path and filters by grandparent line.
  - 100% offline: [three.js](https://threejs.org) r147 (MIT) and procedurally generated textures are included in `js/`.
- **Full GEDCOM 5.5.1 Support (Import & Export):**
  - Imports `.ged` and `.zip` exports from MyHeritage, Ancestry, FamilySearch, Gramps, Geni (UTF-8 / ANSEL / Windows-1250).
  - Supports **marriages (`MARR`)**, **divorces (`DIV` + date)** with `//` markers on the tree, and **legal vs. biological lineages (`FAMC` / `PEDI adopted` + `PEDI birth`)** with a live **Legal | Biological | Both** switcher.
  - Automatically picks the best starting root (`HOME`), computes generations, assigns branch colors, and updates every tab on import.
- **Export & Print:**
  - Save updated standalone `index.html` directly from the browser (or automatically to disk via `studio.py`).
  - Export **GEDCOM 5.5.1**, **printable SVG / PNG / PDF poster** (A4–A0), or a **self-contained HTML branch slice** to share with a relative.
- **Bilingual UI:** starts in English, switch to Polish with the **PL / EN** button at the top right (your choice is remembered). Viewing, editing and importing work in both languages.
- **Flexible dates:** type `May 14, 1988`, `14 May 1988`, `5/14/1988` (month first), `1988-05-14`, `about 1890`, `before 1900`, `after 1918` or `between 1850 and 1860`.
- **Day / Night mode**.

---

## Quick Start

### Option A — Instant (Browser Only, Zero Setup)
1. Download or clone this repository.
2. Double-click **`index.html`** to open it in your browser.
3. Click **"Import GEDCOM (.ged / .zip)"** (you can test with the included fictional `sample_tree.ged`), **"Add first person"**, or **"Load sample tree (demo)"**.
4. When done editing, click **"Save file"** to download an updated `index.html` with all your data embedded, and put it back in the same folder (next to `js/`).

### Option B — Local Auto-Save Editor (`studio.py`, Python 3.8+)
If you want changes and uploaded photos (`img/p/`) to save directly to disk with automatic timestamped backups in `_kopie/`:
- **Windows:** double-click `start_studio.bat`
- **macOS / Linux:** run `chmod +x start_studio.sh && ./start_studio.sh` (or `python3 studio.py`)
- Open `http://127.0.0.1:8765` in your browser.

*(Optional: install Pillow `pip install pillow` if you want automatic thumbnail resizing for uploaded portraits.)*

---

### About the 3D view
- Click **3D** next to *Horizontal / Vertical* on the tree tab. It needs WebGL; a dedicated graphics card helps with large trees.
- The `js/` folder must sit next to `index.html`. If you share `index.html` alone, everything else works and the 3D button simply does not appear.
- When `index.html` is opened directly from disk, browsers do not let the 3D cards read portrait files from `img/p/`. Run `studio.py` to see portraits on the 3D cards.

---

## Before you publish your own copy

Your family data is stored **inside `index.html`** (and photos in `img/`). Keep the filled-in version out of public repositories, especially details of living people.

---

## Po polsku (Szybki start)

1. Pobierz repozytorium i otwórz **`index.html`** w przeglądarce — aplikacja działa w 100% lokalnie i prywatnie (bez chmury). Szablon startuje po angielsku: kliknij **PL** w prawym górnym rogu, a wybór zostanie zapamiętany.
2. Kliknij **„Importuj GEDCOM (.ged / .zip)”** (możesz przetestować na fikcyjnym pliku `sample_tree.ged` lub wgrać eksport z MyHeritage / Ancestry / FamilySearch / Gramps), **„Dodaj pierwszą osobę”** albo **„Wypróbuj przykładowe drzewo”**.
3. Wszystkie 11 zakładek (Drzewo, Wachlarz, Mapa, Rocznice, Pokrewieństwa, Statystyki, Ciekawostki, Nazwiska, Galeria, Epoki, Indeks) automatycznie dostosowują się do Twoich danych.
4. Kliknij **3D** obok „Poziomo / Pionowo”, aby zobaczyć drzewo jako dąb. Zaczyna jako młode drzewko z jedną osobą i rośnie z każdą dodaną osobą (pełną wielkość osiąga przy ok. 80 osobach). Folder `js/` musi leżeć obok `index.html`.
5. **Uwaga:** dane rodziny są zapisane w samym `index.html`. Nie publikuj wypełnionej wersji w publicznym repozytorium.
6. Aby zapisywać zmiany i zdjęcia bezpośrednio na dysk z kopiami zapasowymi w `_kopie/`, uruchom `start_studio.bat` (Windows) lub `python3 studio.py` (macOS/Linux).

---

## Repository Structure

```text
.
├── index.html          # Complete application (empty template, ready for your tree)
├── js/                 # 3D view: three.js r147, oak textures, tree3d.js (optional)
├── studio.py           # Optional local Python server for direct disk save & photo uploads
├── start_studio.bat    # Windows launcher for studio.py
├── start_studio.sh     # macOS / Linux launcher for studio.py
├── sample_tree.ged     # Fictional 14-person GEDCOM 5.5.1 demo (incl. divorce & biological line)
├── docs/               # Picture used in this README
├── img/
│   ├── p/              # Local portraits & photos (optional)
│   └── s/              # Archival document scans (optional)
├── LICENSE             # MIT License
└── README.md
```

## License

MIT License — free to use, modify, and share.
