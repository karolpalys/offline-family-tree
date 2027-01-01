#!/usr/bin/env python3
"""
Family Tree Studio – lokalny serwer edytora i generatora wycinków rodzinnych.
Działa w oparciu o standardową bibliotekę Pythona (+ Pillow do przycinania wycinków aktów).
"""
from __future__ import annotations

import argparse
import base64
import copy
import datetime
import html as html_lib
import io
import json
import mimetypes
import os
import re
import shutil
import socket
import sys
import threading
import urllib.parse
import webbrowser
import zipfile
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

try:
    from PIL import Image, ImageOps
    HAS_PIL = True
except ImportError:
    HAS_PIL = False

BASE_DIR = Path(__file__).resolve().parent
INDEX_PATH = BASE_DIR / "index.html"
BACKUP_DIR = BASE_DIR / "_kopie"
EXPORT_DIR = BASE_DIR / "_eksporty"
DATA_PREFIX = "<script>window.__DATA__="
DATA_SUFFIX = "</script>"

SAVE_LOCK = threading.Lock()


# ───────────────────────── ODCZYT I ZAPIS index.html ─────────────────────────

def read_index_parts() -> tuple[str, dict, str]:
    """Zwraca (prefix_html, data_dict, suffix_html) z index.html."""
    raw = INDEX_PATH.read_text(encoding="utf-8")
    m = re.search(r"<script>window\.__DATA__=(\{.*?\});?</script>", raw, flags=re.S)
    if not m:
        raise ValueError("window.__DATA__ block not found in index.html")
    data = json.loads(m.group(1))
    return raw[:m.start()], data, raw[m.end():]


def recompute_stats(data: dict) -> dict:
    P = data.get("P", {})
    R = data.get("R", {})
    st = dict(data.get("STATS") or {})
    st["persons"] = len(P)
    st["book"] = sum(1 for p in P.values() if p.get("src") == "book")
    st["new"] = len(data.get("NEW") or [])
    st["recs"] = len(R)
    st["pages"] = len({r.get("page") for r in R.values() if r.get("page")})
    st["wy"] = 0
    data["STATS"] = st
    return st


def save_data_to_index(new_data: dict) -> dict:
    """Waliduje dane, zapisuje kopię zapasową i atomowo aktualizuje index.html."""
    if not isinstance(new_data, dict):
        raise ValueError("Invalid data format.")
    for key in ("P", "R", "EV", "MAR", "CIEK", "DIFF"):
        if key not in new_data:
            raise ValueError(f"Missing data key: {key}")
    if not isinstance(new_data["P"], dict) or len(new_data["P"]) < 1:
        raise ValueError("The list of people (P) must not be empty.")

    with SAVE_LOCK:
        pre, _old, suf = read_index_parts()
        stats = recompute_stats(new_data)

        BACKUP_DIR.mkdir(parents=True, exist_ok=True)
        ts = datetime.datetime.now().strftime("%Y%m%d_%H%M%S")
        bak_path = BACKUP_DIR / f"index_{ts}.html"
        shutil.copy2(INDEX_PATH, bak_path)

        # Zachowaj max 30 ostatnich kopii automatycznych (nie usuwaj backupów z ręczną nazwą)
        auto_baks = sorted(BACKUP_DIR.glob("index_20*.html"))
        for old_bak in auto_baks[:-30]:
            try:
                old_bak.unlink()
            except OSError:
                pass

        payload = DATA_PREFIX + json.dumps(new_data, ensure_ascii=False, separators=(",", ":")) + DATA_SUFFIX
        out_html = pre + payload + suf

        tmp_path = INDEX_PATH.with_suffix(".html.tmp")
        tmp_path.write_text(out_html, encoding="utf-8", newline="\n")
        os.replace(tmp_path, INDEX_PATH)

        return {"ok": True, "backup": str(bak_path.name), "stats": stats}


# ───────────────────────── PRZYCINANIE SKANÓW (PILLOW) ─────────────────────────

def image_file_to_data_uri(rel_path: str, max_width: int = 800, quality: int = 80) -> str | None:
    """Konwertuje lokalne zdjęcie z img/p/ na lekki data:image/jpeg;base64,... do pojedynczego pliku HTML."""
    if not rel_path or rel_path.startswith("data:"):
        return rel_path or None
    img_path = BASE_DIR / rel_path
    if not img_path.exists() or not HAS_PIL:
        return None
    try:
        with Image.open(img_path) as im:
            im = im.convert("RGB")
            if im.width > max_width or im.height > max_width:
                im.thumbnail((max_width, max_width), Image.Resampling.LANCZOS)
            buf = io.BytesIO()
            im.save(buf, format="JPEG", quality=quality, optimize=True)
            b64 = base64.b64encode(buf.getvalue()).decode("ascii")
            return f"data:image/jpeg;base64,{b64}"
    except Exception:
        return None


def save_uploaded_photo(payload: dict) -> dict:
    """Zapisuje przesłane zdjęcie z przeglądarki do img/p/ (z korektą orientacji EXIF)."""
    if not HAS_PIL:
        raise RuntimeError("Pillow is not installed - the photo cannot be saved (pip install pillow).")
    pid = re.sub(r"[^A-Za-z0-9_-]+", "", str(payload.get("person_id") or "osoba"))[:40] or "osoba"
    role = payload.get("role") or "portrait"
    data_url = str(payload.get("data_url") or "")
    m = re.match(r"^data:image/[^;]+;base64,(.+)$", data_url, flags=re.S)
    if not m:
        raise ValueError("Invalid image format (expected data:image/...;base64,...).")
    raw = base64.b64decode(m.group(1))
    out_dir = BASE_DIR / "img" / "p"
    out_dir.mkdir(parents=True, exist_ok=True)
    ts = datetime.datetime.now().strftime("%Y%m%d_%H%M%S")
    full_name = f"u_{pid}_{ts}.jpg"
    full_path = out_dir / full_name

    with Image.open(io.BytesIO(raw)) as im:
        im = ImageOps.exif_transpose(im).convert("RGB")
        full_im = im.copy()
        full_im.thumbnail((1800, 1800), Image.Resampling.LANCZOS)
        full_im.save(full_path, format="JPEG", quality=86, optimize=True)
        if role == "portrait":
            thumb_name = f"up_{pid}_{ts}.jpg"
            thumb_path = out_dir / thumb_name
            th = im.copy()
            th.thumbnail((420, 420), Image.Resampling.LANCZOS)
            th.save(thumb_path, format="JPEG", quality=85, optimize=True)
            return {"ok": True, "photo": f"img/p/{thumb_name}", "full": f"img/p/{full_name}"}
        return {"ok": True, "src": f"img/p/{full_name}", "full": f"img/p/{full_name}"}


def crop_record_to_data_uri(rec: dict, max_width: int = 1000, quality: int = 82) -> str | None:
    """Przycina wycinek aktu z img/s/ na podstawie c0/c1 i zwraca data:image/jpeg;base64,..."""
    if rec.get("crop_img"):
        return rec["crop_img"]
    page = rec.get("page")
    if not page or not HAS_PIL:
        return None
    img_path = BASE_DIR / page
    if not img_path.exists():
        return None
    try:
        with Image.open(img_path) as im:
            im = im.convert("RGB")
            w, h = im.size
            c0 = max(0.0, min(1.0, float(rec.get("c0", 0.0))))
            c1 = max(c0 + 0.02, min(1.0, float(rec.get("c1", 1.0))))
            y0 = max(0, int(round(c0 * h)))
            y1 = min(h, int(round(c1 * h)))
            if y1 - y0 < 20:
                y0, y1 = 0, h
            cropped = im.crop((0, y0, w, y1))
            if cropped.width > max_width:
                nh = max(1, int(round(cropped.height * (max_width / cropped.width))))
                cropped = cropped.resize((max_width, nh), Image.Resampling.LANCZOS)
            buf = io.BytesIO()
            cropped.save(buf, format="JPEG", quality=quality, optimize=True)
            b64 = base64.b64encode(buf.getvalue()).decode("ascii")
            return f"data:image/jpeg;base64,{b64}"
    except Exception:
        return None


# ───────────────────────── WYCINANIE GAŁĘZI RODZINNYCH ─────────────────────────

def parse_year(s: str | None) -> int | None:
    if not s:
        return None
    m = re.search(r"1[5-9]\d\d|20\d\d", str(s))
    return int(m.group(0)) if m else None


def is_likely_living(p: dict) -> bool:
    if p.get("d") and str(p.get("d")).strip():
        return False
    if p.get("dr"):
        return False
    by = parse_year(p.get("b"))
    if by is not None:
        return by >= 1930
    gen = p.get("gen")
    return gen is not None and gen <= 1


def compute_slice_ids(
    P: dict,
    mode: str,
    root_id: str,
    exclude_ids: list[str] | None = None,
) -> set[str]:
    """Oblicza zbiór ID osób należących do wycinka w zadanym trybie."""
    if root_id not in P:
        raise ValueError(f"Unknown starting person ID: {root_id}")
    excl = set(exclude_ids or [])

    def ancestors_of(start: str) -> set[str]:
        seen: set[str] = set()
        stack = [start]
        while stack:
            x = stack.pop()
            if not x or x in seen or x not in P or x in excl:
                continue
            seen.add(x)
            px = P[x]
            if px.get("f"):
                stack.append(px["f"])
            if px.get("m"):
                stack.append(px["m"])
            if px.get("bf"):
                stack.append(px["bf"])
            if px.get("bm"):
                stack.append(px["bm"])
        return seen

    def descendants_of(starts: set[str], include_spouses: bool = True) -> set[str]:
        seen: set[str] = set()
        stack = list(starts)
        while stack:
            x = stack.pop()
            if not x or x in seen or x not in P or x in excl:
                continue
            seen.add(x)
            px = P[x]
            for k in px.get("k") or []:
                if k in P and k not in excl and k not in seen:
                    stack.append(k)
        if include_spouses:
            for x in list(seen):
                for sp in P[x].get("sp") or []:
                    if sp in P and sp not in excl:
                        seen.add(sp)
        return seen

    if mode == "all":
        return {pid for pid in P if pid not in excl}

    if mode == "ancestors":
        return ancestors_of(root_id)

    if mode == "descendants":
        return descendants_of({root_id}, include_spouses=True)

    # Domyślny tryb "branch" (Cała gałąź osoby):
    # - wszyscy przodkowie root_id
    # - wszyscy potomkowie tych przodków (rodzeństwo, wujostwo, kuzynostwo) + ich małżonkowie
    # - potomkowie root_id + małżonkowie root_id
    # - ŚCIANA u małżonków: NIE wchodzimy w górę do przodków małżonków!
    anc = ancestors_of(root_id)
    keep = descendants_of(anc, include_spouses=True)
    return keep


def build_sliced_data(data: dict, opts: dict) -> tuple[dict, set[str]]:
    """Zwraca (sliced_data_dict, used_page_paths) dla trybów branch/ancestors/descendants."""
    P_all = data["P"]
    mode = opts.get("mode", "branch")
    root_id = opts.get("root_id") or "g2"
    exclude_ids = opts.get("exclude_ids") or []
    include_unote = bool(opts.get("include_unote", False))
    hide_living_dates = bool(opts.get("hide_living_dates", False))
    anon_living = bool(opts.get("anon_living", False))
    hide_diff = bool(opts.get("hide_diff", False))
    fmt = opts.get("format", "html_crops")

    keep = compute_slice_ids(P_all, mode, root_id, exclude_ids)
    home_id = opts.get("home_id")
    if not home_id or home_id not in keep:
        home_id = root_id

    # Kopia osób z oczyszczonymi referencjami + obsługa zdjęć portretowych (img/p/)
    new_P: dict = {}
    used_pages: set[str] = set()
    anon_set: set[str] = set()
    for pid in keep:
        p = copy.deepcopy(P_all[pid])
        if p.get("f") not in keep:
            p["f"] = None
        if p.get("m") not in keep:
            p["m"] = None
        if p.get("bf") and p.get("bf") not in keep:
            p.pop("bf", None)
        if p.get("bm") and p.get("bm") not in keep:
            p.pop("bm", None)
        p["sp"] = [s for s in (p.get("sp") or []) if s in keep]
        p["k"] = [k for k in (p.get("k") or []) if k in keep]
        if not include_unote:
            p.pop("unote", None)
        liv = is_likely_living(p)
        if anon_living and liv:
            anon_set.add(pid)
            p["g"] = "Osoba żyjąca"
            p["s"] = "(prywatne)"
            p["b"] = ""
            p["d"] = ""
            p["dom"] = ""
            p["occ"] = ""
            p["note"] = ""
            p["rel"] = ""
            p.pop("photo", None)
            p.pop("photoFull", None)
            p.pop("photos", None)
            p.pop("unote", None)
            p.pop("ged", None)
            p.pop("br", None)
            p.pop("dr", None)
        elif hide_living_dates and liv:
            p["b"] = ""
            p["dom"] = ""
            if p.get("ged"):
                p["ged"]["birth"] = ""
                p["ged"]["bplace"] = ""
        # Zdjęcia portretowe i galeria
        if fmt == "html_text":
            p.pop("photo", None)
            p.pop("photoFull", None)
            p.pop("photos", None)
        elif fmt == "html_crops":
            if p.get("photo"):
                u = image_file_to_data_uri(p["photo"], max_width=360, quality=80)
                if u:
                    p["photo"] = u
                else:
                    p.pop("photo", None)
            if p.get("photoFull"):
                u = image_file_to_data_uri(p["photoFull"], max_width=900, quality=80)
                if u:
                    p["photoFull"] = u
                else:
                    p.pop("photoFull", None)
            if p.get("photos"):
                new_ph = []
                for ph in p["photos"]:
                    if ph.get("pdf"):
                        continue
                    u = image_file_to_data_uri(ph.get("full") or ph.get("src") or "", max_width=900, quality=78)
                    if u:
                        item = {"src": u, "full": u, "title": ph.get("title", "")}
                        for extra_k in ("date", "loc", "desc"):
                            if ph.get(extra_k):
                                item[extra_k] = ph[extra_k]
                        new_ph.append(item)
                if new_ph:
                    p["photos"] = new_ph
                else:
                    p.pop("photos", None)
        elif fmt == "zip_full":
            for kph in ("photo", "photoFull"):
                if p.get(kph) and not str(p[kph]).startswith("data:"):
                    used_pages.add(p[kph])
            for ph in p.get("photos") or []:
                for kph in ("src", "full"):
                    if ph.get(kph) and not str(ph[kph]).startswith("data:"):
                        used_pages.add(ph[kph])
        new_P[pid] = p

    # Zdarzenia (EV) i użyte rekordy (R)
    new_EV: dict = {}
    used_recs: set[str] = set()
    for pid in keep:
        evs = []
        if pid in anon_set:
            new_EV[pid] = []
            continue
        living_mask = hide_living_dates and is_likely_living(P_all[pid])
        for ev in data.get("EV", {}).get(pid, []):
            if living_mask and ev.get("kind") == "birth":
                continue
            evc = copy.deepcopy(ev)
            if evc.get("who") and evc["who"] not in keep:
                evc["who"] = None
            if evc.get("rec"):
                used_recs.add(evc["rec"])
            evs.append(evc)
        new_EV[pid] = evs

    for pid, p in new_P.items():
        if p.get("br"):
            used_recs.add(p["br"])
        if p.get("dr"):
            used_recs.add(p["dr"])

    new_MAR = []
    for m in data.get("MAR", []):
        if m.get("h") in keep and m.get("w") in keep:
            mc = copy.deepcopy(m)
            if mc.get("rec"):
                used_recs.add(mc["rec"])
            new_MAR.append(mc)

    # Ciekawostki tylko dla osób w wycinku
    new_CIEK = []
    for c in data.get("CIEK", []):
        mentions = re.findall(r"\[\[([^|\]]+)\|", c.get("x", ""))
        if any(mid in keep for mid in mentions):
            cc = copy.deepcopy(c)
            # Zamień linki do osób spoza wycinka na zwykły tekst
            cc["x"] = re.sub(
                r"\[\[([^|\]]+)\|([^\]]+)\]\]",
                lambda m: m.group(0) if m.group(1) in keep else m.group(2),
                cc["x"],
            )
            if cc.get("rec") and cc["rec"] not in used_recs:
                used_recs.add(cc["rec"])
            new_CIEK.append(cc)

    new_DIFF = []
    if not hide_diff:
        for d in data.get("DIFF", []):
            if d.get("p") in keep:
                dc = copy.deepcopy(d)
                if dc.get("rec"):
                    used_recs.add(dc["rec"])
                new_DIFF.append(dc)

    # Rekordy aktów (R) + ewentualne osadzenie przyciętych wycinków
    new_R: dict = {}
    R_all = data.get("R", {})
    for rid in sorted(used_recs):
        if rid not in R_all:
            continue
        r = copy.deepcopy(R_all[rid])
        if r.get("page"):
            used_pages.add(r["page"])
        if fmt == "html_crops":
            uri = crop_record_to_data_uri(r)
            if uri:
                r["crop_img"] = uri
                r["page"] = ""
        elif fmt == "html_text":
            r["page"] = ""
            r.pop("crop_img", None)
        new_R[rid] = r

    root_name = f"{new_P[home_id].get('g', '')} {new_P[home_id].get('s', '')}".strip()
    title = (opts.get("title") or "").strip() or (f"Family tree – {root_name}" if (data.get("META") or {}).get("lang") == "en" else f"Drzewo rodzinne – {root_name}")
    dedication = (opts.get("dedication") or "").strip()

    sliced = {
        "CIEK": new_CIEK,
        "P": new_P,
        "MAR": new_MAR,
        "EV": new_EV,
        "LINE": [x for x in data.get("LINE", []) if x in keep],
        "FAM": [x for x in data.get("FAM", []) if x in keep],
        "R": new_R,
        "DIFF": new_DIFF,
        "NEW": [x for x in data.get("NEW", []) if x in keep],
        "STATS": copy.deepcopy(data.get("STATS", {})),
        "META": {
            "isSlice": True,
            "title": title,
            "dedication": dedication,
            "home": home_id,
            "homeLabel": new_P[home_id].get("g") or root_name,
            "hideDiff": hide_diff or len(new_DIFF) == 0,
            "hideEdit": True,
            "generatedAt": datetime.datetime.now().strftime("%Y-%m-%d"),
        },
    }
    recompute_stats(sliced)
    return sliced, used_pages


# ───────────────────────── KARTA POKREWIEŃSTWA (A ↔ B) ─────────────────────────

def find_kinship_paths(P: dict, a: str, b: str) -> dict | None:
    """Znajduje najbliższego wspólnego przodka i dwie ścieżki od niego do a i b."""
    def anc_paths(start: str) -> dict[str, list[str]]:
        res = {start: [start]}
        q = [start]
        while q:
            cur = q.pop(0)
            p = P.get(cur)
            if not p:
                continue
            for par in (p.get("f"), p.get("m")):
                if par and par in P and par not in res:
                    res[par] = res[cur] + [par]
                    q.append(par)
        return res

    pa = anc_paths(a)
    pb = anc_paths(b)
    common = set(pa.keys()) & set(pb.keys())
    if not common:
        return None
    best = min(common, key=lambda c: len(pa[c]) + len(pb[c]))
    # Ścieżki od wspólnego przodka w dół (bez samego wspólnego przodka)
    down_a = list(reversed(pa[best]))[1:]
    down_b = list(reversed(pb[best]))[1:]
    return {"common": best, "down_a": down_a, "down_b": down_b}


def render_kinship_card_html(data: dict, opts: dict) -> str:
    """Generuje samowystarczalną kartę pokrewieństwa A ↔ B w stylu 'Dwie gałęzie rodzinne'."""
    P = data["P"]
    R = data["R"]
    EV = data["EV"]
    a = opts.get("root_id")
    b = opts.get("person_b")
    en = (opts.get("lang") or (data.get("META") or {}).get("lang")) == "en"

    def L(pl: str, eng: str) -> str:
        return eng if en else pl

    if a not in P or b not in P:
        raise ValueError("Choose two valid people for the kinship card.")
    res = find_kinship_paths(P, a, b)
    if not res:
        raise ValueError("These two people have no common ancestor in this tree.")

    c_id = res["common"]
    da = res["down_a"]
    db = res["down_b"]
    pc = P[c_id]

    def full_name(pid: str) -> str:
        p = P[pid]
        return f"{p.get('g', '')} {p.get('s', '')}".strip()

    def short_span(pid: str) -> str:
        p = P[pid]
        parts = []
        if p.get("b"):
            parts.append(f"{L('ur.', 'b.')} {p['b']}")
        if p.get("d"):
            parts.append(f"{L('zm.', 'd.')} {p['d']}")
        sps = [full_name(s) for s in (p.get("sp") or []) if s in P]
        if sps:
            label = L("m.", "husband:") if p.get("x") == "F" else L("ż.", "wife:")
            parts.append(f"{label} {', '.join(sps[:2])}")
        return " · ".join(parts)

    def rel_row_label(step: int) -> tuple[str, str]:
        if step == 0:
            # Sprawdź czy różne matki/ojcowie (przyrodnie)
            if da and db:
                pa0, pb0 = P[da[0]], P[db[0]]
                half = (pa0.get("f") != pb0.get("f")) or (pa0.get("m") != pb0.get("m"))
                if half:
                    return (L("rodzeństwo przyrodnie", "half-siblings"), L("jeden wspólny rodzic", "one shared parent"))
            return (L("rodzeństwo rodzone", "full siblings"), L("ci sami rodzice", "same parents"))
        if step == 1:
            return (L("kuzyni 1. stopnia", "first cousins"), L("rodzeństwo stryjeczne / cioteczne", ""))
        if en:
            suffix = "th" if 10 <= step % 100 <= 20 else {1: "st", 2: "nd", 3: "rd"}.get(step % 10, "th")
            return ({2: "second cousins", 3: "third cousins"}.get(step, f"{step}{suffix} cousins"), "")
        return (f"kuzyni {step}. stopnia", "")

    title = (opts.get("title") or "").strip() or L(f"Pokrewieństwo: {full_name(a)} i {full_name(b)}", f"Relationship: {full_name(a)} and {full_name(b)}")
    dedication = (opts.get("dedication") or "").strip()
    if not dedication:
        dedication = L(
            f"{full_name(a)} i {full_name(b)} pochodzą od tego samego przodka: "
            f"{full_name(c_id)}. Poniżej zestawienie obu gałęzi pokolenie po pokoleniu "
            f"wraz z zachowanymi aktami z ksiąg.",
            f"{full_name(a)} and {full_name(b)} descend from the same ancestor: "
            f"{full_name(c_id)}. Both branches are shown below, generation by generation, "
            f"with the surviving records from the registers.",
        )

    # Zbierz kluczowe akty dla osób na ścieżkach (wspólny przodek + obie gałęzie)
    path_ids = [c_id] + da + db
    acts_html = []
    seen_recs = set()
    for pid in path_ids:
        for ev in EV.get(pid, []):
            rid = ev.get("rec")
            if not rid or rid in seen_recs or rid not in R:
                continue
            if ev.get("kind") not in ("birth", "marr", "death"):
                continue
            seen_recs.add(rid)
            rec = R[rid]
            uri = crop_record_to_data_uri(rec) if opts.get("format") != "html_text" else None
            fields = "".join(
                f"<dt>{html_lib.escape(str(k))}</dt><dd>{html_lib.escape(str(v))}</dd>"
                for k, v in (rec.get("f") or [])
            )
            alt_txt = L("Wycinek aktu", "Record excerpt")
            img_tag = f'<img src="{uri}" alt="{alt_txt}">' if uri else ""
            acts_html.append(
                f'<article class="act-card">'
                f'<h3>{html_lib.escape(full_name(pid))} — {html_lib.escape(ev.get("title", L("Akt", "Record")))} ({html_lib.escape(str(ev.get("date") or ev.get("y") or ""))})</h3>'
                f'<p class="meta">{html_lib.escape(rec.get("book", ""))} · {html_lib.escape(rec.get("scan", ""))}</p>'
                f'{img_tag}'
                f'<dl class="fields">{fields}</dl>'
                f'</article>'
            )

    # Wiersze pokoleń
    max_len = max(len(da), len(db))
    rows_html = []
    for i in range(max_len):
        id_a = da[i] if i < len(da) else None
        id_b = db[i] if i < len(db) else None
        is_last = i == max_len - 1
        r_main, r_sub = rel_row_label(i) if (id_a and id_b) else ("", "")
        box_a = (
            f'<div class="node ga"><b>{html_lib.escape(full_name(id_a))}</b><small>{html_lib.escape(short_span(id_a))}</small></div>'
            if id_a else '<div class="empty"></div>'
        )
        box_b = (
            f'<div class="node gb"><b>{html_lib.escape(full_name(id_b))}</b><small>{html_lib.escape(short_span(id_b))}</small></div>'
            if id_b else '<div class="empty"></div>'
        )
        rows_html.append(
            f'<div class="gen{" you" if is_last else ""}">'
            f'{box_a}'
            f'<div class="rel"><span>{html_lib.escape(r_main)}</span>{html_lib.escape(r_sub)}</div>'
            f'{box_b}'
            f'</div>'
        )

    acts_section = ""
    if acts_html:
        acts_section = (
            '<section class="band acts"><div class="wrap">'
            f'<h2>{L("Zachowane akty z ksiąg", "Surviving records")} ({len(acts_html)})</h2>'
            + "".join(acts_html)
            + '</div></section>'
        )

    return f"""<!DOCTYPE html>
<html lang="{L('pl', 'en')}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>{html_lib.escape(title)}</title>
<link href="https://fonts.googleapis.com/css2?family=Alegreya:wght@500;700;800&family=Alegreya+Sans:wght@400;500;700&display=swap" rel="stylesheet">
<style>
:root{{--bg:#fbfaf6;--paper:#fff;--ink:#1d1812;--mute:#6b604f;--rule:#ddd5c6;--a:#2742c8;--b:#137a6d;--soft:#f4efe5}}
*{{box-sizing:border-box}}
body{{margin:0;background:var(--bg);color:var(--ink);font:16px/1.55 "Alegreya Sans",system-ui,sans-serif}}
h1,h2,h3{{font-family:Alegreya,Georgia,serif;margin:0;line-height:1.12}}
.band{{padding:clamp(24px,4vw,52px) max(4vw,16px)}}
.wrap{{max-width:960px;margin:0 auto}}
.top h1{{font-size:clamp(30px,4.6vw,46px);font-weight:800}}
.lead{{font-size:18px;color:var(--mute);margin:14px 0 28px;max-width:70ch}}
.root{{display:grid;justify-items:center;text-align:center;margin-bottom:8px}}
.node{{background:var(--paper);border:1px solid var(--rule);border-radius:10px;padding:11px 15px;line-height:1.35}}
.node b{{font-family:Alegreya,Georgia,serif;font-size:19px;display:block}}
.node small{{color:var(--mute);font-size:14px}}
.root .node{{border-color:var(--ink);border-width:2px;padding:13px 22px}}
.gen{{display:grid;grid-template-columns:minmax(0,1fr) 10.5rem minmax(0,1fr);align-items:stretch}}
.gen>.node{{margin-top:16px;position:relative}}
.gen>.node::before{{content:"";position:absolute;left:50%;top:-17px;height:16px;border-left:2px solid}}
.ga{{border-left:4px solid var(--a)}}.ga::before{{color:var(--a)}}
.gb{{border-left:4px solid var(--b)}}.gb::before{{color:var(--b)}}
.rel{{align-self:center;text-align:center;font-size:13.5px;color:var(--mute);padding:16px 8px 0;line-height:1.3}}
.rel span{{display:block;font-family:Alegreya,Georgia,serif;color:var(--ink);font-size:15.5px;font-weight:700}}
.you .node{{background:var(--ink);color:var(--bg);border-color:var(--ink)}}
.you .node small{{color:inherit;opacity:.78}}
.acts{{background:var(--soft);border-top:1px solid var(--rule)}}
.acts h2{{font-size:clamp(24px,3.2vw,34px);margin-bottom:20px}}
.act-card{{background:var(--paper);border:1px solid var(--rule);border-radius:12px;padding:16px 18px;margin-bottom:16px}}
.act-card h3{{font-size:21px}}
.act-card .meta{{margin:4px 0 10px;font-size:14px;color:var(--mute)}}
.act-card img{{display:block;width:100%;height:auto;border-radius:6px;border:1px solid var(--rule);margin-bottom:10px}}
.fields{{display:grid;grid-template-columns:9em minmax(0,1fr);gap:4px 12px;margin:0;font-size:14.5px}}
.fields dt{{color:var(--mute)}}.fields dd{{margin:0}}
footer{{padding:22px max(4vw,16px);text-align:center;color:var(--mute);font-size:13.5px;border-top:1px solid var(--rule)}}
@media(max-width:640px){{.gen{{grid-template-columns:1fr 1fr;gap:8px}}.rel{{grid-column:1/-1;grid-row:2;padding-top:4px}}}}
</style>
</head>
<body>
<header class="band top"><div class="wrap">
<h1>{html_lib.escape(title)}</h1>
<p class="lead">{html_lib.escape(dedication)}</p>
<div class="root"><div class="node"><b>{html_lib.escape(full_name(c_id))}</b><small>{html_lib.escape(short_span(c_id))}</small></div></div>
{"".join(rows_html)}
</div></header>
{acts_section}
<footer>{L("Wygenerowano z archiwum „Family Tree Studio”", "Generated with Family Tree Studio")} · {datetime.datetime.now().strftime(L("%d.%m.%Y", "%Y-%m-%d"))}</footer>
</body>
</html>
"""


def slugify_filename(name: str) -> str:
    pl = str.maketrans("ąćęłńóśźżĄĆĘŁŃÓŚŹŻ", "acelnoszzACELNOSZZ")
    s = name.translate(pl)
    s = re.sub(r"[^A-Za-z0-9._-]+", "_", s).strip("_")
    return s[:80] or "Drzewo_wycinek"


def run_export(opts: dict) -> tuple[Path, bytes, str]:
    """Wykonuje eksport, zapisuje plik w _eksporty/ i zwraca (path, bytes, mime)."""
    pre, data, suf = read_index_parts()
    # Jeśli klient przesłał świeższe dane (np. z niezapisanymi edycjami), użyj ich
    if isinstance(opts.get("data_override"), dict):
        data = opts["data_override"]

    EXPORT_DIR.mkdir(parents=True, exist_ok=True)
    mode = opts.get("mode", "branch")
    fmt = opts.get("format", "html_crops")
    ts = datetime.datetime.now().strftime("%Y%m%d")

    if mode == "kinship":
        html_out = render_kinship_card_html(data, opts)
        raw_bytes = html_out.encode("utf-8")
        fname = slugify_filename(opts.get("title") or ("Relationship_" if opts.get("lang") == "en" else "Pokrewienstwo_") + f"{opts.get('root_id')}_{opts.get('person_b')}") + f"_{ts}.html"
        out_path = EXPORT_DIR / fname
        out_path.write_bytes(raw_bytes)
        return out_path, raw_bytes, "text/html; charset=utf-8"

    sliced, used_pages = build_sliced_data(data, opts)
    payload = DATA_PREFIX + json.dumps(sliced, ensure_ascii=False, separators=(",", ":")) + DATA_SUFFIX
    html_out = pre + payload + suf
    title_slug = slugify_filename(sliced["META"]["title"])

    if fmt == "zip_full":
        fname = f"{title_slug}_{ts}.zip"
        out_path = EXPORT_DIR / fname
        buf = io.BytesIO()
        with zipfile.ZipFile(buf, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=6) as zf:
            zf.writestr("index.html", html_out.encode("utf-8"))
            for pg in sorted(used_pages):
                pg_path = BASE_DIR / pg
                if pg_path.exists():
                    zf.write(pg_path, arcname=pg)
            # 3D view (js folder), so the 3D button also works in the shared copy
            for js_path in sorted((BASE_DIR / "js").glob("*.js")):
                zf.write(js_path, arcname=f"js/{js_path.name}")
        raw_bytes = buf.getvalue()
        out_path.write_bytes(raw_bytes)
        return out_path, raw_bytes, "application/zip"

    fname = f"{title_slug}_{ts}.html"
    out_path = EXPORT_DIR / fname
    raw_bytes = html_out.encode("utf-8")
    out_path.write_bytes(raw_bytes)
    return out_path, raw_bytes, "text/html; charset=utf-8"


# ───────────────────────── SERWER HTTP (TRYB EDYTORA) ─────────────────────────

class StudioHandler(BaseHTTPRequestHandler):
    def log_message(self, fmt: str, *args) -> None:
        # Ciche logi dla statycznych obrazków, pokazuj tylko API i główną stronę
        if args and any(str(args[0]).startswith(p) for p in ("POST /api", "GET / ", "GET /index")):
            sys.stderr.write(f"[Studio] {args[0]} -> {args[1]}\n")

    def _send_json(self, code: int, obj: dict) -> None:
        raw = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(raw)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(raw)

    def do_GET(self) -> None:
        parsed = urllib.parse.urlparse(self.path)
        path = urllib.parse.unquote(parsed.path)

        if path == "/api/ping":
            self._send_json(200, {
                "ok": True,
                "mode": "studio",
                "pillow": HAS_PIL,
                "base_dir": str(BASE_DIR),
                "exports_dir": str(EXPORT_DIR),
            })
            return

        if path in ("/", ""):
            path = "/index.html"

        # Bezpieczne rozwiązywanie ścieżki wyłącznie wewnątrz BASE_DIR
        target = (BASE_DIR / path.lstrip("/")).resolve()
        try:
            target.relative_to(BASE_DIR)
        except ValueError:
            self.send_error(403)
            return

        if not target.is_file():
            self.send_error(404)
            return

        ctype, _ = mimetypes.guess_type(str(target))
        if not ctype:
            ctype = "application/octet-stream"
        if ctype.startswith("text/") or ctype == "application/javascript":
            ctype += "; charset=utf-8"

        data = target.read_bytes()
        self.send_response(200)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(data)))
        if target.name == "index.html":
            self.send_header("Cache-Control", "no-store")
        else:
            self.send_header("Cache-Control", "public, max-age=3600")
        self.end_headers()
        self.wfile.write(data)

    def do_POST(self) -> None:
        parsed = urllib.parse.urlparse(self.path)
        length = int(self.headers.get("Content-Length", "0"))
        if length <= 0 or length > 50 * 1024 * 1024:
            self._send_json(400, {"ok": False, "error": "Invalid request size."})
            return
        body = self.rfile.read(length)
        try:
            payload = json.loads(body.decode("utf-8"))
        except Exception as e:
            self._send_json(400, {"ok": False, "error": f"JSON error: {e}"})
            return

        if parsed.path == "/api/save":
            try:
                res = save_data_to_index(payload)
                self._send_json(200, res)
            except Exception as e:
                self._send_json(400, {"ok": False, "error": str(e)})
            return

        if parsed.path == "/api/upload_photo":
            try:
                res = save_uploaded_photo(payload)
                self._send_json(200, res)
            except Exception as e:
                self._send_json(400, {"ok": False, "error": str(e)})
            return

        if parsed.path == "/api/export":
            try:
                out_path, raw_bytes, mime = run_export(payload)
                self.send_response(200)
                self.send_header("Content-Type", mime)
                self.send_header("Content-Length", str(len(raw_bytes)))
                self.send_header("Content-Disposition", f'attachment; filename="{out_path.name}"')
                self.send_header("X-Export-Filename", out_path.name)
                self.send_header("X-Export-Path", urllib.parse.quote(str(out_path)))
                self.send_header("Cache-Control", "no-store")
                self.end_headers()
                self.wfile.write(raw_bytes)
            except Exception as e:
                self._send_json(400, {"ok": False, "error": str(e)})
            return

        self.send_error(404)


def pick_port(start: int = 8765) -> int:
    for p in range(start, start + 30):
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
            try:
                s.bind(("127.0.0.1", p))
                return p
            except OSError:
                continue
    raise RuntimeError("Nie znaleziono wolnego portu w zakresie 8765–8794.")


def main() -> None:
    ap = argparse.ArgumentParser(description="Family Tree Studio - local editor and branch exporter")
    ap.add_argument("--port", type=int, default=8765)
    ap.add_argument("--no-browser", action="store_true")
    ap.add_argument("--export", action="store_true", help="Command line mode: export a branch and exit")
    ap.add_argument("--mode", default="branch", choices=["branch", "ancestors", "descendants", "kinship"])
    ap.add_argument("--root", dest="root_id", default="g2")
    ap.add_argument("--person-b", dest="person_b", default="")
    ap.add_argument("--home", dest="home_id", default="")
    ap.add_argument("--format", default="html_crops", choices=["html_crops", "zip_full", "html_text"])
    ap.add_argument("--title", default="")
    ap.add_argument("--dedication", default="")
    ap.add_argument("--include-unote", action="store_true")
    ap.add_argument("--hide-living", action="store_true")
    ap.add_argument("--hide-diff", action="store_true")
    args = ap.parse_args()

    if args.export:
        out_path, raw_bytes, _mime = run_export({
            "mode": args.mode,
            "root_id": args.root_id,
            "person_b": args.person_b,
            "home_id": args.home_id,
            "format": args.format,
            "title": args.title,
            "dedication": args.dedication,
            "include_unote": args.include_unote,
            "hide_living_dates": args.hide_living,
            "hide_diff": args.hide_diff,
        })
        print(f"OK: {out_path} ({len(raw_bytes)/1024/1024:.2f} MB)")
        return

    port = pick_port(args.port)
    url = f"http://127.0.0.1:{port}/"
    srv = ThreadingHTTPServer(("127.0.0.1", port), StudioHandler)
    print("============================================================")
    print("  Family Tree Studio – local editor")
    print(f"  Address: {url}")
    print(f"  Folder:  {BASE_DIR}")
    print(f"  Pillow:  {'yes (scan cropping enabled)' if HAS_PIL else 'not installed (optional)'}")
    print("  To stop the server, close this window or press Ctrl+C.")
    print("============================================================")
    if not args.no_browser:
        threading.Timer(0.6, lambda: webbrowser.open(url)).start()
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        print("\nStopping the server…")
        srv.server_close()


if __name__ == "__main__":
    main()
