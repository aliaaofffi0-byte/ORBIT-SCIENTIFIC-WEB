#!/usr/bin/env python3
import sys, os, json, zipfile, re, tempfile, shutil
import xml.etree.ElementTree as ET
from datetime import datetime, timedelta

MAIN_SHEET_PREFIX = "Scopus Sources "
ACCEPTED_PREFIX = "Accepted Titles "
DISCONTINUED_PREFIX = "Discontinued Titles "

NS_MAIN = "http://schemas.openxmlformats.org/spreadsheetml/2006/main"
NS_REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
NS_PKG = "http://schemas.openxmlformats.org/package/2006/relationships"

def excel_date(v):
    try:
        x = float(v)
        # Excel 1900 date system, with the historical leap-year offset represented by 1899-12-30.
        dt = datetime(1899, 12, 30) + timedelta(days=x)
        return dt.isoformat(timespec="seconds")
    except Exception:
        return str(v or "").strip()

def normalize_issn(v):
    x = re.sub(r"[^0-9Xx]", "", str(v or "")).upper()
    if len(x) != 8:
        return None
    return x[:4] + "-" + x[4:]

def load_shared_strings(z):
    name = "xl/sharedStrings.xml"
    if name not in z.namelist():
        return []
    out = []
    with z.open(name) as fh:
        for ev, elem in ET.iterparse(fh, events=("end",)):
            if elem.tag == f"{{{NS_MAIN}}}si":
                out.append("".join((t.text or "") for t in elem.iter() if t.tag == f"{{{NS_MAIN}}}t"))
                elem.clear()
    return out

def workbook_sheets(z):
    wb = ET.fromstring(z.read("xl/workbook.xml"))
    rels = ET.fromstring(z.read("xl/_rels/workbook.xml.rels"))
    relmap = {r.attrib["Id"]: r.attrib["Target"] for r in rels}
    result = []
    sheets = wb.find(f"{{{NS_MAIN}}}sheets")
    for s in sheets:
        rid = s.attrib.get(f"{{{NS_REL}}}id")
        target = relmap.get(rid)
        if target and not target.startswith("xl/"):
            target = "xl/" + target.lstrip("/")
        result.append({"name": s.attrib["name"], "path": target})
    return result

def cell_value(cell, shared):
    t = cell.attrib.get("t")
    v = None
    inline = None
    for child in cell:
        if child.tag == f"{{{NS_MAIN}}}v":
            v = child.text
        elif child.tag == f"{{{NS_MAIN}}}is":
            inline = "".join((t.text or "") for t in child.iter() if t.tag == f"{{{NS_MAIN}}}t")
    if t == "s" and v is not None:
        try:
            return shared[int(v)]
        except Exception:
            return v
    if t == "inlineStr":
        return inline or ""
    return v or ""

def col_from_ref(ref):
    m = re.match(r"([A-Z]+)", ref or "")
    return m.group(1) if m else ""

def rows_from_sheet(z, sheet_path, shared):
    with z.open(sheet_path) as fh:
        for ev, elem in ET.iterparse(fh, events=("end",)):
            if elem.tag == f"{{{NS_MAIN}}}row":
                rnum = int(elem.attrib.get("r", "0") or "0")
                row = {}
                for cell in elem:
                    if cell.tag != f"{{{NS_MAIN}}}c":
                        continue
                    col = col_from_ref(cell.attrib.get("r", ""))
                    if col:
                        row[col] = cell_value(cell, shared)
                yield rnum, row
                elem.clear()

def clean(v):
    return str(v or "").strip()

def source_record(row):
    subject_cols = [
        ("Z","General"),
        ("AA","Agricultural and Biological Sciences"),
        ("AB","Arts and Humanities"),
        ("AC","Biochemistry, Genetics and Molecular Biology"),
        ("AD","Business, Management and Accounting"),
        ("AE","Chemical Engineering"),
        ("AF","Chemistry"),
        ("AG","Computer Science"),
        ("AH","Decision Sciences"),
        ("AI","Earth and Planetary Sciences"),
        ("AJ","Economics, Econometrics and Finance"),
        ("AK","Energy"),
        ("AL","Engineering"),
        ("AM","Environmental Science"),
        ("AN","Immunology and Microbiology"),
        ("AO","Materials Science"),
        ("AP","Mathematics"),
        ("AQ","Medicine"),
        ("AR","Neuroscience"),
        ("AS","Nursing"),
        ("AT","Pharmacology, Toxicology and Pharmaceutics"),
        ("AU","Physics and Astronomy"),
        ("AV","Psychology"),
        ("AW","Social Sciences"),
        ("AX","Veterinary"),
        ("AY","Dentistry"),
        ("AZ","Health Professions"),
    ]
    top_cols = [
        ("V","Life Sciences"),
        ("W","Social Sciences"),
        ("X","Physical Sciences"),
        ("Y","Health Sciences"),
    ]
    subjects = [name for col, name in subject_cols if clean(row.get(col))]
    top = [name for col, name in top_cols if clean(row.get(col))]
    related = [clean(row.get(c)) for c in ("O","P","Q","R") if clean(row.get(c))]
    return {
        "source_id": clean(row.get("A")),
        "title": clean(row.get("B")),
        "issn": normalize_issn(row.get("C")),
        "eissn": normalize_issn(row.get("D")),
        "status": clean(row.get("E")),
        "coverage": clean(row.get("F")),
        "discontinued_by_scopus": clean(row.get("G")) == "Discontinued by Scopus",
        "languages": clean(row.get("H")),
        "medline_sourced": bool(clean(row.get("I"))),
        "open_access_status": clean(row.get("J")),
        "articles_in_press": bool(clean(row.get("K"))),
        "added_this_snapshot": bool(clean(row.get("L"))),
        "source_type": clean(row.get("M")),
        "title_history_note": clean(row.get("N")),
        "related_titles": related,
        "publisher": clean(row.get("S")),
        "main_publisher": clean(row.get("T")),
        "asjc_codes": clean(row.get("U")),
        "top_level": top,
        "subject_areas": subjects,
    }

def accepted_record(row):
    return {
        "title": clean(row.get("A")),
        "issn": normalize_issn(row.get("B")),
        "eissn": normalize_issn(row.get("C")),
        "acceptance_date": excel_date(row.get("D")),
        "publisher": clean(row.get("E")),
    }

def discontinued_record(row):
    def num_or_none(v):
        s = clean(v)
        if not s:
            return None
        try:
            return int(float(s))
        except Exception:
            return s
    return {
        "source_id": clean(row.get("A")),
        "title": clean(row.get("B")),
        "issn": normalize_issn(row.get("C")),
        "eissn": normalize_issn(row.get("D")),
        "publisher": clean(row.get("E")),
        "change_type": clean(row.get("F")),
        "final_year": num_or_none(row.get("G")),
        "final_volume": clean(row.get("H")),
        "final_issue": clean(row.get("I")),
        "final_pages": clean(row.get("J")),
    }

def main():
    if len(sys.argv) != 3:
        print("Usage: orbit_publish_extract_scopus_xlsx.py FILE.xlsx OUTPUT_DIR", file=sys.stderr)
        return 2
    xlsx = os.path.abspath(sys.argv[1])
    outdir = os.path.abspath(sys.argv[2])
    os.makedirs(outdir, exist_ok=True)

    with zipfile.ZipFile(xlsx) as z:
        shared = load_shared_strings(z)
        sheets = workbook_sheets(z)
        by_name = {s["name"]:s["path"] for s in sheets}

        main_name = next((n for n in by_name if n.startswith(MAIN_SHEET_PREFIX)), None)
        accepted_name = next((n for n in by_name if n.startswith(ACCEPTED_PREFIX)), None)
        discontinued_name = next((n for n in by_name if n.startswith(DISCONTINUED_PREFIX)), None)
        if not main_name or not accepted_name or not discontinued_name:
            raise RuntimeError("Required Scopus workbook sheets were not found")

        snapshot = main_name[len(MAIN_SHEET_PREFIX):].strip()
        meta = {
            "snapshot": snapshot,
            "main_sheet": main_name,
            "accepted_sheet": accepted_name,
            "discontinued_sheet": discontinued_name,
            "workbook_sheets": [s["name"] for s in sheets],
            "total_main_rows": 0,
            "journal_rows": 0,
            "active_journals": 0,
            "inactive_journals": 0,
            "book_series_rows": 0,
            "trade_journal_rows": 0,
            "accepted_rows": 0,
            "discontinued_rows": 0,
        }

        with open(os.path.join(outdir, "sources.ndjson"), "w", encoding="utf-8") as out:
            for rnum, row in rows_from_sheet(z, by_name[main_name], shared):
                if rnum < 2 or not row:
                    continue
                meta["total_main_rows"] += 1
                rec = source_record(row)
                stype = rec["source_type"]
                if stype == "Journal":
                    meta["journal_rows"] += 1
                    if rec["status"] == "Active":
                        meta["active_journals"] += 1
                    elif rec["status"] == "Inactive":
                        meta["inactive_journals"] += 1
                    if rec["title"]:
                        out.write(json.dumps(rec, ensure_ascii=False) + "\n")
                elif stype == "Book Series":
                    meta["book_series_rows"] += 1
                elif stype == "Trade Journal":
                    meta["trade_journal_rows"] += 1

        with open(os.path.join(outdir, "accepted.ndjson"), "w", encoding="utf-8") as out:
            for rnum, row in rows_from_sheet(z, by_name[accepted_name], shared):
                if rnum <= 3 or not row:
                    continue
                rec = accepted_record(row)
                if rec["title"]:
                    meta["accepted_rows"] += 1
                    out.write(json.dumps(rec, ensure_ascii=False) + "\n")

        with open(os.path.join(outdir, "discontinued.ndjson"), "w", encoding="utf-8") as out:
            for rnum, row in rows_from_sheet(z, by_name[discontinued_name], shared):
                if rnum <= 2 or not row:
                    continue
                rec = discontinued_record(row)
                if rec["title"]:
                    meta["discontinued_rows"] += 1
                    out.write(json.dumps(rec, ensure_ascii=False) + "\n")

    with open(os.path.join(outdir, "meta.json"), "w", encoding="utf-8") as fh:
        json.dump(meta, fh, ensure_ascii=False, indent=2)

    print(json.dumps(meta, ensure_ascii=False))
    return 0

if __name__ == "__main__":
    raise SystemExit(main())
