"""Train and evaluate Fathom's offline answer matcher (Python 3.9+, Node 22.12+).

From the project root, on a CPU with no packages or downloads:

    python3 training/train.py --bundled-only
    python3 training/train.py --catalog training/catalog.json

Both write training/weights.json. --output PATH selects another destination.
With no flags the trainer adds training/catalog.json when present.
"""
import argparse
from collections import Counter, defaultdict
import hashlib
import json
import math
from pathlib import Path
import random
import subprocess
import tempfile

HERE = Path(__file__).resolve().parent
SEED = 4729

# Category-specific counterexamples. Each row is anchored to an answer so that
# near misses are evaluated with the confusable entity actually in the pool.
CONTRASTS = {
    "equator": {"colombia": ["Columbia", "Chile"], "brazil": ["Brazilian", "Argentina"]},
    "chessmen": {"knight": ["night", "knights", "squire"], "bishop": ["bishops", "archbishop"]},
    "orbital-neighbors": {"europa": ["Europe", "European"], "callisto": ["Callista", "Titan"]},
    "canada": {"alberta": ["Albert", "Alberto"], "yukon": ["Yukon River", "Alaska"]},
    "latin-symbols": {"carbon": ["carton", "carbons", "silicon"], "sulfur": ["sulfide", "sulfate"],
                     "fluorine": ["fluorite", "fluoride", "chlorine"], "boron": ["baron", "borax"]},
    "olympic-rings": {"green": ["greed", "grey"], "black": ["blank", "white"]},
    "sets-of-teeth": {"molar": ["moral", "solar", "enamel"], "canine": ["caning", "canister"]},
    "classical-orders": {"ionic": ["ionics", "iconic", "ion"], "doric": ["Doris", "Gothic"]},
    "hand-bones": {"lunate": ["lunates", "ulna"], "hamate": ["hamster", "humerus"]},
    "great-lakes": {"superior": ["superiors", "superiority", "Lake Winnipeg"]},
    "planets": {"earth": ["hearth", "earthy", "Venus"], "uranus": ["uranium", "Pluto"]},
    "neighbors-of-germany": {"austria": ["Australia", "Austrian"], "france": ["franc", "francs"]},
    "track-decathlon": {"100 metres": ["200 metres", "1000 metres"], "shot put": ["shot pit", "triple jump"]},
    "time-keepers": {"metre": ["metro", "metric"], "kelvin": ["Melvin", "joule"]},
    "metric-prefixes": {"kilo": ["kilos", "kiln"], "mega": ["mesa", "micro"]},
    "greek-vowels": {"omega": ["omegas", "omicra", "beta"], "alpha": ["alphas", "aleph"]},
    "south-america": {"guyana": ["Guyane", "Guyanan", "Guiana"], "chile": ["chili", "chill"]},
    "zodiac": {"aries": ["arise", "Ares", "Orion"], "virgo": ["virago", "Virgil"]},
    "muses": {"thalia": ["dahlia", "Athena"], "clio": ["clip", "Hera"]},
    "boxing": {"lightweight": ["lightweights", "cruiserweight"]},
    "woodwinds": {"flute": ["fluted", "flute player", "lute"], "oboe": ["oboes", "hobo"]},
    "shakespeare": {"helena": ["Helen", "Helene", "Hamlet"], "hermia": ["hernia", "Hermes"]},
}


def bridge(mode, data):
    result = subprocess.run(["node", str(HERE / "matcher-tools.js"), mode],
                            input=json.dumps(data), text=True, stdout=subprocess.PIPE, check=True)
    return json.loads(result.stdout)


def stable(text):
    return hashlib.sha256(f"{SEED}/{text}".encode()).hexdigest()


def forms(row):
    return [row["name"], *row["aliases"]]


def split_entities(pools):
    """Connected components of ALL normalized canonical and alias strings."""
    parent = {}

    def root(form):
        parent.setdefault(form, form)
        while form != parent[form]:
            parent[form] = parent[parent[form]]
            form = parent[form]
        return form

    for rows in pools.values():
        for row in rows:
            for alias in row["aliases"]:
                a, b = root(row["name"]), root(alias)
                parent[max(a, b)] = min(a, b)
            root(row["name"])
    groups = sorted({root(f) for f in parent}, key=stable)
    held = set(groups[:max(1, len(groups) // 4)])
    train, test = {}, {}
    for category, rows in sorted(pools.items()):
        train[category] = [r for r in rows if root(r["name"]) not in held]
        test[category] = [r for r in rows if root(r["name"]) in held]
    return train, test, [len(groups) - len(held), len(held)]


def variants(form):
    """Seeded edits at different positions; yield unique plausible typing slips."""
    rng = random.Random(int(stable(form), 16))
    words = form.split()
    options = [i for i, w in enumerate(words) if w.isascii() and w.isalpha() and len(w) >= 4]
    if not options:
        return []
    index = rng.choice(options)
    word = words[index]
    middle = rng.randrange(1, len(word) - 1)
    other = rng.randrange(1, len(word) - 1)
    keys = next(row for row in ("qwertyuiop", "asdfghjkl", "zxcvbnm") if word[other] in row)
    neighbor = keys[(keys.index(word[other]) + (1 if word[other] != keys[-1] else -1))]
    edits = [word[:middle] + word[middle + 1] + word[middle] + word[middle + 2:],
             word[:middle] + word[middle] + word[middle:],
             word + word[-1],
             word[:other] + word[other + 1:],
             word[:other] + neighbor + word[other + 1:]]
    if len(word) >= 10:
        vowels = [i for i in range(3, len(word) - 3) if word[i] in "aeiou"]
        pos = rng.choice(vowels) if vowels else rng.randrange(3, len(word) - 3)
        letter = rng.choice([ch for ch in "aeiou" if ch != word[pos]])
        changed = word[:pos] + letter + word[pos + 1:]
        edits.extend([changed, changed + rng.choice("xyz")])
    return sorted({" ".join(words[:index] + [edit] + words[index + 1:]) for edit in edits if edit != word})


def known(pools):
    return {f for rows in pools.values() for row in rows for f in forms(row)}


def wrong_words(category, name, excluded):
    return [w.lower() for w in CONTRASTS.get(category, {}).get(name, []) if w.lower() not in excluded]


def fit(train, all_names):
    positives, negatives = set(), set()
    # One deletion from each form indexes all potential one-edit near neighbors.
    buckets = defaultdict(list)
    owners = defaultdict(set)
    for category, rows in train.items():
        for row in rows:
            for form in forms(row):
                owners[form].add(row["name"])
                positives.update((guess, form) for guess in variants(form) if guess not in all_names)
                negatives.update((wrong, form) for wrong in wrong_words(category, row["name"], all_names))
    for form in sorted(owners):
        if len(form) < 4:
            continue
        keys = {form} | {form[:i] + form[i + 1:] for i in range(len(form))}
        others = {other for key in keys for other in buckets[key]}
        for other in others:
            if owners[form].isdisjoint(owners[other]):
                negatives.update(((other, form), (form, other)))
        for key in keys:
            buckets[key].append(form)
    # Explicit real-word labels take precedence over synthetic corruptions.
    positives.difference_update(negatives)
    examples = [(pair, label) for label, pairs in [(0, negatives), (1, positives)] for pair in sorted(pairs)]
    features = bridge("features", [pair for pair, _ in examples])
    counts = Counter((tuple(x), y) for x, (_, y) in zip(features, examples) if x)
    totals = [sum(n for (_, label), n in counts.items() if label == y) for y in [0, 1]]
    if not all(totals):
        raise ValueError("Training requires both positive and near-miss pairs")
    # Class-balanced batch logistic regression with L2 regularization.
    coef = [0.] * len(next(iter(counts))[0])
    for _ in range(600):
        gradient = [0.002 * w for w in coef]
        gradient[0] = 0.
        for (x, y), count in counts.items():
            score = sum(v * w for v, w in zip(x, coef))
            error = (1 / (1 + math.exp(-score)) - y) * count / (2 * totals[y])
            for i, v in enumerate(x):
                gradient[i] += error * v
        coef = [w - 0.8 * g for w, g in zip(coef, gradient)]
    # Equal class priors above, conservative odds and runner-up separation below.
    return {"version": 2, "coefficients": [round(w, 9) for w in coef],
            "threshold": round(math.log(3), 9), "margin": round(math.log(2), 9)}, totals


def evaluate(model, test, all_pools):
    labels, queries = [], []
    all_names = known(all_pools)
    held_names = known(test)
    for category, rows in test.items():
        category_names = {f for row in all_pools[category] for f in forms(row)}
        other_words = sorted(held_names - category_names, key=stable)
        for idx, row in enumerate(sorted(rows, key=lambda r: stable(r["name"]))[:128]):
            name = row["name"]

            def add(kind, guess, expected, omit=None):
                queries.append([category, guess, omit])
                labels.append((kind, expected))

            add("canonical", name, name)
            for alias in row["aliases"]:
                # An ambiguous alias is an abstention unless a canonical name wins.
                exact = [r["name"] for r in all_pools[category] if r["name"] == alias]
                matches = [r["name"] for r in all_pools[category] if alias in r["aliases"]]
                expected = exact[0] if exact else matches[0] if len(matches) == 1 else None
                add("alias" if expected else "ambiguous_alias", alias, expected)
            for form in forms(row):
                for typo in variants(form):
                    if typo not in all_names and typo not in wrong_words(category, name, set()):
                        add("synthetic_typo", typo, name)
            for word in wrong_words(category, name, category_names | (all_names - held_names)):
                add("related_real_word", word, None)
            if other_words:
                add("other_category", other_words[idx % len(other_words)], None)
            if len(rows) > 1 and name not in {f for r in rows if r is not row for f in forms(r)}:
                add("removed_member", name, None, omit=name)
    guesses = bridge("evaluate", {"model": model, "pools": all_pools, "queries": queries})
    result = {}
    for (kind, expected), got, (category, guess, _) in zip(labels, guesses, queries):
        stats = result.setdefault(kind, {"trials": 0, "correct": 0, "false_accepts": 0, "misses": 0})
        stats["trials"] += 1
        stats["correct"] += got == expected
        stats["false_accepts"] += got is not None and got != expected
        stats["misses"] += got is None and expected is not None
        if got is not None and got != expected:
            examples = stats.setdefault("false_accept_examples", [])
            if len(examples) < 5:
                examples.append({"category": category, "guess": guess, "matched": got})
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sources = parser.add_mutually_exclusive_group()
    sources.add_argument("--bundled-only", action="store_true", help="ignore the expanded catalog")
    sources.add_argument("--catalog", type=Path, help="merge this category-keyed JSON catalog")
    parser.add_argument("--output", type=Path, default=HERE / "weights.json")
    args = parser.parse_args()
    catalog = args.catalog
    if catalog is None and not args.bundled_only and (HERE / "catalog.json").exists():
        catalog = HERE / "catalog.json"
    data = json.loads(catalog.read_text(encoding="utf8")) if catalog is not None else {}
    if not isinstance(data, dict):
        parser.error("catalog must be an object keyed by puzzle ID")
    pools = bridge("pools", data)
    train, test, sizes = split_entities(pools)
    assert known(train).isdisjoint(known(test))
    model, totals = fit(train, known(pools))
    metrics = evaluate(model, test, pools)
    with tempfile.NamedTemporaryFile("w", dir=args.output.parent, delete=False, encoding="utf8") as temp:
        temp.write(json.dumps(model, indent=2) + "\n")
    artifact = Path(temp.name)
    artifact.chmod(0o644)
    artifact.replace(args.output)
    print(json.dumps({"catalog": str(catalog) if catalog else None, "train_entities": sizes[0],
                      "held_out_entities": sizes[1], "training_negative_pairs": totals[0],
                      "training_positive_pairs": totals[1], "held_out": metrics}, indent=2))


if __name__ == "__main__":
    main()
