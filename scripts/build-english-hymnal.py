#!/usr/bin/env python3
"""
Build src/renderer/domain/hymnal-en.json: the English SDA Hymnal, public-domain
texts only.

The 1985 Seventh-day Adventist Hymnal is copyrighted as a collection, and many
of its texts are too. Vea ships only the hymns listed in
scripts/english-hymnal-public-domain.json, whose words are public domain. The
rest can be loaded by each church from its own copy (Vea's hymn import).

Source text: the `hymns.db` SQLite file from the `sda-hymnal` npm package
(https://registry.npmjs.org/sda-hymnal/-/sda-hymnal-1.0.5.tgz). Download and
unpack it anywhere, then:

    python3 scripts/build-english-hymnal.py path/to/package/data/hymns.db
"""

import json
import re
import sqlite3
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
ALLOW = ROOT / "scripts" / "english-hymnal-public-domain.json"
OUT = ROOT / "src" / "renderer" / "domain" / "hymnal-en.json"

# Typos in the source text, fixed here so a rebuild keeps them fixed.
FIXES = {
    447: [
        ("dessert paths", "desert paths"),
        ("words of lire", "words of life"),
        ("Master's percepts", "Master's precepts"),
    ],
}


# Title typos in the source.
TITLE_FIXES = {
    16: "All People That on Earth Do Dwell",
    106: "Give to Our God Immortal Praise",
}


def clean(text):
    if not text:
        return None
    lines = [re.sub(r"\s+", " ", line).strip() for line in text.replace("\r", "").split("\n")]
    out = "\n".join(line for line in lines if line)
    return out or None


def main(db_path):
    allow = set(json.loads(ALLOW.read_text())["numbers"])
    db = sqlite3.connect(db_path)
    sections = db.execute("select Title, FirstHymn, LastHymn from Sections").fetchall()

    def category(number):
        for title, first, last in sections:
            if first <= number <= last:
                return title
        return ""

    hymns = []
    rows = db.execute(
        "select number, title, refrain, refrain2, verse1, verse2, verse3, verse4, verse5, verse6, verse7 "
        "from Hymns order by number"
    )
    for number, title, refrain, refrain2, *verses in rows:
        if number not in allow:
            continue
        stanzas = [clean(v) for v in verses if clean(v)]
        # A second refrain is rare; it is sung as its own section after the last stanza.
        if clean(refrain2):
            stanzas.append(clean(refrain2))
        hymn = {
            "number": number,
            "title": TITLE_FIXES.get(number, title.strip()),
            "category": category(number),
            "stanzas": stanzas,
            "chorus": clean(refrain),
            "timing": None,
            "slides": None,
            "bibleReference": None,
        }
        for old, new in FIXES.get(number, []):
            hymn["stanzas"] = [s.replace(old, new) for s in hymn["stanzas"]]
        hymns.append(hymn)

    missing = allow - {h["number"] for h in hymns}
    if missing:
        sys.exit(f"Not in the source: {sorted(missing)}")
    OUT.write_text(json.dumps(hymns, ensure_ascii=False, indent=1) + "\n")
    print(f"{len(hymns)} hymns -> {OUT.relative_to(ROOT)}")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    main(sys.argv[1])
