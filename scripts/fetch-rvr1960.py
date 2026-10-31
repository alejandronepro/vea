#!/usr/bin/env python3
"""Build public/bibles/rvr1960 from xtiam57/church-utils (RVR1960 per-book JSON).

Usage: python3 scripts/fetch-rvr1960.py public/bibles/rvr1960 public/bibles/kjv
The kjv dir is only used for English book names + chapter-count checks.
Text (c) Sociedades Biblicas en America Latina 1960, renewed (c) Sociedades Biblicas Unidas 1988.
"""
import json, os, re, sys, urllib.request
def clean(v):
    v = v.replace("/n", " ").replace("\n", " ").replace("|par", " ").replace("|", "").replace("{", "").replace("\u201d", "")
    v = v.replace("_", "").replace("=", "-")
    return re.sub(r"\s+", " ", v).strip()

BASE = "https://raw.githubusercontent.com/xtiam57/church-utils/master/dist/biblia/"
SLUGS = "genesis exodo levitico numeros deuteronomio josue jueces rut 1_samuel 2_samuel 1_reyes 2_reyes 1_cronicas 2_cronicas esdras nehemias ester job salmos proverbios eclesiastes cantares isaias jeremias lamentaciones ezequiel daniel oseas joel amos abdias jonas miqueas nahum habacuc sofonias hageo zacarias malaquias mateo marcos lucas juan hechos romanos 1_corintios 2_corintios galatas efesios filipenses colosenses 1_tesalonicenses 2_tesalonicenses 1_timoteo 2_timoteo tito filemon hebreos santiago 1_pedro 2_pedro 1_juan 2_juan 3_juan judas apocalipsis".split()
out, ref = sys.argv[1], sys.argv[2]
refmeta = json.load(open(os.path.join(ref, "meta.json")))
os.makedirs(out, exist_ok=True)
meta = {"id":"rvr1960","name":"Reina-Valera 1960","abbreviation":"RVR1960","language":"es","books":[]}
total=0
for i, s in enumerate(SLUGS):
    data = json.load(urllib.request.urlopen(BASE + s + ".json", timeout=60))
    assert isinstance(data, list) and all(isinstance(c, list) and all(isinstance(v, str) for v in c) for c in data), s
    data = [[clean(v) for v in c] for c in data]
    n = sum(len(c) for c in data); total += n
    r = refmeta["books"][i]
    if len(data) != r["chapters"]: print("CHAPTER MISMATCH", s, len(data), r["chapters"])
    meta["books"].append({"name": r["name"], "chapters": len(data), "verses": n})
    json.dump(data, open(os.path.join(out, f"{i}.json"), "w"), ensure_ascii=False, separators=(",",":"))
json.dump(meta, open(os.path.join(out, "meta.json"), "w"), ensure_ascii=False, indent=2)
print("books", len(SLUGS), "verses", total)
