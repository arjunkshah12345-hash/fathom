"""Build the playable periodic table from the checked-in snapshot, without network access."""
from pathlib import Path
import json

HERE = Path(__file__).resolve().parent
SPELLINGS = {
    "sulfur": ["sulphur"], "aluminium": ["aluminum"], "caesium": ["cesium"],
    "tungsten": ["wolfram"],
}


def elements():
    rows = []
    for line in (HERE / "sources/elements.tsv").read_text().splitlines():
        if line.startswith("#") or not line.strip():
            continue
        number, symbol, name, sitelinks = line.split("\t")
        rows.append((int(number), symbol, name, int(sitelinks)))
    if [row[0] for row in rows] != list(range(1, 119)):
        raise ValueError("Expected atomic numbers 1 through 118 in order")
    if any(len({row[col] for row in rows}) != 118 for col in (1, 2)):
        raise ValueError("Element names and symbols must each be unique")
    # Start with a reproducible obscurity estimate until enough players have answered.
    ranks = {row[0]: i for i, row in enumerate(sorted(rows, key=lambda r: (-r[3], r[0])))}
    answers = []
    for number, symbol, name, _ in rows:
        rank = ranks[number] / len(rows)
        tier = next(t for cutoff, t in [(0.12, "Shallows"), (0.35, "Reef"), (0.65, "Twilight"),
                                        (0.85, "Midnight"), (1, "Abyssal")] if rank < cutoff)
        answers.append({"name": name.capitalize(), "aliases": [symbol, *SPELLINGS.get(name, [])], "tier": tier})
    return answers


if __name__ == "__main__":
    path = HERE / "catalog.json"
    data = {"elements": elements()}
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Wrote {len(data['elements'])} elements to {path.name}")
