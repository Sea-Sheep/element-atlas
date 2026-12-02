"""Build the checked-in catalog from the 2013 IECSC PDF and ChEBI 3-star SDF."""
import argparse
import bisect
from collections import Counter
import gzip
import json
from pathlib import Path
import re
import unicodedata

import pymupdf
from rdkit import Chem, RDLogger
from rdkit.Chem import rdDepictor, rdMolDescriptors

CAS = re.compile(r"[1-9]\d{1,6}-\d\d-\d")
HEADER = re.compile(r">\s*<(.+?)>")
FORMULA = re.compile(r"([A-Z][a-z]?)(\d*)")
LEVELS = ("N", "R", "SR", "SSR", "UR")
LEGACY_CAS = set("""
79-20-9 141-78-6 554-12-1 623-42-7 105-37-3 109-60-4
7732-18-5 124-38-9 10028-15-6 13453-07-1 7647-14-5 7727-37-9 471-34-1
7782-42-5 7704-34-9 10544-50-0 7439-89-6 1314-62-1 1333-74-0 7782-44-7
7664-41-7 1305-78-8 1305-62-0 1066-33-7 144-55-8 12125-02-9 497-19-8
1310-73-2 630-08-0 141-53-7 62-76-0 563-72-4 7446-09-5 7446-11-9 7664-93-9
144-62-7 7778-18-9 15189-51-2 7440-57-5 7647-01-0 7440-44-0
""".split())


def inventory(pdf):
    with pymupdf.open(pdf) as document:
        for number, page in enumerate(document, 1):
            matrix = page.rotation_matrix
            columns = [[] for _ in range(7)]
            edges = [71, 108, 243, 313, 512, 661, 718, 776]
            for *box, word, _block, _line, _index in page.get_text("words"):
                rect = pymupdf.Rect(*box) * matrix
                column = bisect.bisect_right(edges, rect.x0) - 1
                if 0 <= column < len(columns) and 120 < rect.y0 < 550:
                    columns[column].append((rect.y0, rect.x0, word))
            if not any(CAS.fullmatch(word) for _, _, word in columns[-1]):
                continue
            boundaries = sorted({round((item["rect"] * matrix).y0, 1) for item in page.get_drawings()
                                 if (item["rect"] * matrix).width > 110 and (item["rect"] * matrix).height < 2})
            rows = {}
            for index, column in enumerate(columns):
                for y, x, word in column:
                    rows.setdefault(bisect.bisect_right(boundaries, y), [[] for _ in columns])[index].append((y, x, word))
            for serial, chinese, aliases, english, _, formula, identifiers in rows.values():
                if len(serial) != 1 or not serial[0][2].isdigit() or len(identifiers) != 1:
                    continue
                cas = identifiers[0][2]
                if not CAS.fullmatch(cas):
                    continue
                joined = ["".join(w for _, _, w in sorted(column)) for column in (chinese, aliases, formula)]
                name, alias, raw_formula = [unicodedata.normalize("NFKC", value) for value in joined]
                if not re.search(r"[\u3400-\u9fff]", name) or len(name) > 50 or not english:
                    continue
                yield cas, (name, alias, raw_formula, number, int(serial[0][2]))


def chebi(sdf):
    fields = {}
    field = None
    with gzip.open(sdf, "rt", encoding="utf-8", errors="replace") as stream:
        for line in stream:
            line = line.strip()
            if line == "$$$$":
                yield fields
                fields = {}
                field = None
            elif match := HEADER.match(line):
                field = match[1].lower()
            elif field and line:
                fields.setdefault(field, []).append(line)
            elif not line:
                field = None


def formula_counts(value):
    value = re.sub(r"[\s·.]", "", value)
    if not re.fullmatch(r"(?:[A-Z][a-z]?\d*)+", value):
        return None
    counts = Counter()
    for symbol, count in FORMULA.findall(value):
        counts[symbol] += int(count or 1)
    return counts


def diagram(mol, inorganic):
    if inorganic and len(Chem.GetMolFrags(mol)) == 1 and mol.GetNumAtoms() <= 4:
        mol = Chem.AddHs(mol)
    if mol.GetNumAtoms() == 1 and mol.GetAtomWithIdx(0).GetAtomicNum() == 1:
        mol = Chem.AddHs(mol)
    rdDepictor.Compute2DCoords(mol)
    conf = mol.GetConformer()
    Chem.WedgeMolBonds(mol, conf)
    atoms = []
    for atom in mol.GetAtoms():
        position = conf.GetAtomPosition(atom.GetIdx())
        charge = atom.GetFormalCharge()
        sign = "⁺" if charge > 0 else "⁻" if charge < 0 else ""
        magnitude = str(abs(charge)).translate(str.maketrans("0123456789", "⁰¹²³⁴⁵⁶⁷⁸⁹")) if abs(charge) > 1 else ""
        label = atom.GetSymbol()
        if label == "C" and not inorganic and atom.GetDegree() and not charge:
            label = ""
        if label and atom.GetTotalNumHs() and label != "H":
            count = atom.GetTotalNumHs()
            label += "H" + (str(count).translate(str.maketrans("0123456789", "₀₁₂₃₄₅₆₇₈₉")) if count > 1 else "")
        atoms.append([label + magnitude + sign, round(position.x * 19), round(position.y * -19)])
    bonds = []
    for bond in mol.GetBonds():
        order = bond.GetBondTypeAsDouble()
        direction = bond.GetBondDir()
        if direction == Chem.BondDir.BEGINWEDGE:
            order = "wedge"
        elif direction == Chem.BondDir.BEGINDASH:
            order = "dash"
        if order not in (1, 1.5, 2, 3, "wedge", "dash"):
            return None
        bonds.append([bond.GetBeginAtomIdx(), bond.GetEndAtomIdx(), order])
    return atoms, bonds


def candidates(records, sdf):
    excluded = re.compile(r"聚合物|树脂|混合物|聚合产物|反应产物|水溶液|合金|消旋|±")
    # Aqueous ammonia and silicon carbide require different representations.
    excluded_cas = LEGACY_CAS | {"1336-21-6", "409-21-2"}
    inorganic_carbon = re.compile(r"^(?:碳酸|氰化|异氰酸|硫氰酸)")
    for record in chebi(sdf):
        names = record.get("chebi name")
        links = record.get("chebi id")
        smiles = record.get("smiles")
        keys = record.get("inchikey")
        if not (names and links and smiles and keys):
            continue
        for cas in sorted(set(record.get("cas registry numbers", [])) & records.keys() - excluded_cas):
            name, alias, raw_formula, page, serial = records[cas]
            if excluded.search(name) or not (expected := formula_counts(raw_formula)):
                continue
            mol = Chem.MolFromSmiles(smiles[0])
            if mol is None or Chem.GetFormalCharge(mol) or not 1 <= mol.GetNumHeavyAtoms() <= 25:
                continue
            if any(atom.GetIsotope() for atom in mol.GetAtoms()):
                continue
            formula = rdMolDescriptors.CalcMolFormula(mol)
            if expected != formula_counts(formula):
                continue
            fragments = Chem.GetMolFrags(mol, asMols=True)
            if len(fragments) > 1 and (len(fragments) > 6 or any(not Chem.GetFormalCharge(fragment) for fragment in fragments)):
                continue
            if any(atom.GetNumRadicalElectrons() for atom in mol.GetAtoms() if mol.GetNumAtoms() > 1):
                continue
            elements = set(expected)
            tags = []
            if len(elements) == 1:
                category = "element"
                # Bulk phases require reviewed crystal diagrams in the hand-authored catalog.
                if mol.GetNumAtoms() == 1:
                    continue
            elif ("C" not in elements or expected in (Counter(C=1, O=1), Counter(C=1, O=2))
                  or (len(fragments) > 1 and inorganic_carbon.match(name)
                      and all(atom.GetSymbol() != "C" or all(neighbor.GetSymbol() in ("O", "N", "S")
                              for neighbor in atom.GetNeighbors()) for atom in mol.GetAtoms()))):
                category = "inorganic"
                if len(fragments) > 1 and not name.startswith("氢氧化"):
                    tags.append("salt")
            elif "N" in elements:
                category = "nitrogen"
            elif elements <= set("C H F Cl Br I".split()):
                category = "hydrocarbon"
            elif "O" in elements:
                category = "oxygen"
            else:
                category = "other"
            if category not in ("element", "inorganic"):
                tags.extend(tag for symbol, tag in (("O", "oxygen"), ("N", "nitrogen")) if symbol in elements)
            drawings = diagram(mol, category in ("inorganic", "element"))
            if not drawings:
                continue
            key = keys[0]
            if key != Chem.MolToInchiKey(mol):
                continue
            chebi_id = int(links[0].split(":")[-1])
            yield (chebi_id, cas, key, name, alias, names[0], formula, category, tags, page, serial, len(fragments), *drawings)


def build(pdf, sdf, output, limit):
    records = dict(inventory(pdf))
    print(f"Inventory CAS records: {len(records)}", flush=True)
    selected = {}
    names = set()
    cas_numbers = set()
    for row in sorted(candidates(records, sdf), key=lambda row: (len(row[-2]), row[0])):
        key = row[2].split("-")[0]
        if key in selected or row[3] in names or row[1] in cas_numbers:
            continue
        selected[key] = row
        names.add(row[3])
        cas_numbers.add(row[1])
    print(f"Candidates: {Counter(row[7] for row in selected.values())}", flush=True)
    ranked = sorted(selected.values(), key=lambda row: (row[7] not in ("element", "inorganic", "hydrocarbon", "other"),
                                                         len(row[-2]), row[0]))
    rows = []
    counts = Counter()
    for chebi_id, cas, key, name, alias, english, formula, category, tags, page, serial, fragments, atoms, bonds in ranked[:limit]:
        rarity_index = counts[category] % 20
        counts[category] += 1
        rarity = LEVELS[0 if rarity_index < 8 else 1 if rarity_index < 13 else 2 if rarity_index < 17 else 3 if rarity_index < 19 else 4]
        aliases = [value.strip() for value in re.split(r"[;；]", alias)] + [english]
        rows.append([chebi_id, cas, key, name, [value for value in dict.fromkeys(aliases) if value and value != name],
                     formula, category, tags, rarity, page, serial, fragments > 1, atoms, bonds])
    print(f"Selected: {counts}", flush=True)
    if len(rows) != limit:
        raise SystemExit(f"Expected {limit} cards, obtained {len(rows)}")
    contents = "// Generated by scripts/build-expansion.py. See docs/card-sources.md.\nexport const expansionRows = [\n"
    for row in sorted(rows):
        contents += "  " + json.dumps(row, ensure_ascii=False, separators=(",", ":")) + ",\n"
    output.write_text(contents + "];\n", encoding="utf-8", newline="\n")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("pdf", type=Path)
    parser.add_argument("sdf", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--limit", type=int, default=961)
    args = parser.parse_args()
    RDLogger.DisableLog("rdApp.*")
    build(args.pdf, args.sdf, args.output, args.limit)
