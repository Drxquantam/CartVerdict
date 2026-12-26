import argparse
import gzip
import hashlib
import io
import json
import random
import re
import tarfile
from collections import Counter
from multiprocessing import Pool, cpu_count
from pathlib import Path

MATERIALS = ["cotton", "polyester", "leather", "faux leather", "wool", "linen", "silk", "nylon", "rubber", "plastic", "wood", "bamboo", "glass", "ceramic", "stainless steel", "aluminum", "iron", "brass", "silicone", "canvas", "velvet", "denim", "suede", "marble"]
COLOURS = ["black", "white", "red", "blue", "green", "grey", "brown", "pink", "yellow", "beige", "purple", "orange", "silver", "gold", "navy"]
RELATED = [{"leather", "faux leather", "suede"}, {"cotton", "denim", "canvas", "velvet"}, {"blue", "navy"}, {"grey", "silver"}, {"brown", "beige"}, {"gold", "yellow"}, {"wood", "bamboo"}]

FEATURES = [
    ("waterproof", r"\bwater\s?-?proof", ["Not waterproof", "Not suitable for rain", "Keep away from water", "Waterproof: No"]),
    ("machine washable", r"\bmachine[\s-]wash", ["Hand wash only", "Do not machine wash", "Dry clean only"]),
    ("dishwasher safe", r"\bdishwasher[\s-]safe", ["Not dishwasher safe", "Hand wash only", "Do not put in the dishwasher"]),
    ("microwave safe", r"\bmicrowave[\s-](safe|able)", ["Not microwave safe", "Do not use in a microwave"]),
    ("wireless", r"\bwireless|\bbluetooth", ["Connectivity: Wired", "Connects with a cable only"]),
    ("adjustable", r"\badjustable|\badjusts?\b", ["Fixed size, cannot be adjusted", "Not adjustable"]),
    ("foldable", r"\bfoldable|\bfolds\b|\bcollapsible", ["Does not fold", "Rigid frame that cannot be folded"]),
    ("lightweight", r"\blight[\s-]?weight", ["Heavy build", "Heavy-duty and weighty construction"]),
    ("breathable", r"\bbreathable", ["Not breathable", "Does not let air through"]),
    ("rechargeable", r"\brechargeable", ["Uses disposable batteries", "Not rechargeable"]),
    ("BPA free", r"\bbpa[\s-]free", ["Contains BPA", "Not BPA free"]),
    ("non-slip", r"\bnon[\s-]?slip|\banti[\s-]?(slip|skid)|\bslip[\s-]resistant", ["Can be slippery on wet floors", "No anti-slip coating"]),
    ("for outdoor use", r"\boutdoors?\b", ["For indoor use only", "Not suitable for outdoor use"]),
    ("for running", r"\brunning\b|\bjogging\b", ["Not suitable for running", "For casual wear only"]),
    ("for travel", r"\btravel", ["Not suitable for travel", "Too large to travel with"]),
    ("easy to clean", r"\beasy to clean|\beasily cleaned|\bwipes? clean", ["Difficult to clean", "Needs professional cleaning"]),
]

NEARBY = {
    "waterproof": r"water|rain|splash|wet|moisture|liquid|submer|leak",
    "machine washable": r"wash|clean|care",
    "dishwasher safe": r"wash|clean|dish",
    "microwave safe": r"microwave|oven|heat",
    "wireless": r"wire|cable|bluetooth|connect|wifi|wi-fi",
    "adjustable": r"adjust|fit|height|strap|flexib|custom",
    "foldable": r"fold|collaps|compact|stor(e|age)",
    "lightweight": r"light|weigh|heavy|portable|carry",
    "breathable": r"breath|air|ventilat|cool|mesh|cotton",
    "rechargeable": r"charg|batter|power",
    "BPA free": r"bpa|food|safe|plastic|chemical",
    "non-slip": r"slip|grip|skid|rubber|traction",
    "for outdoor use": r"outdoor|outside|garden|patio|weather|camp|indoor|travel|hik",
    "for running": r"run|jog|sport|athlet|gym|train|walk|active|exercise",
    "for travel": r"travel|trip|portable|carry|compact|luggage|suitcase",
    "easy to clean": r"clean|wash|wipe|care|stain",
}
NEGATION = re.compile(r"\b(not|no|non|never|without|avoid|don't|isn't|cannot|except)\b", re.I)
SPECIFIC = re.compile("|".join(sorted(map(re.escape, MATERIALS + COLOURS), key=len, reverse=True)), re.I)


def clean(text):
    return re.sub(r"\s+", " ", re.sub(r"[\u200b-\u200f\ufeff]", "", text)).strip()


def english(values):
    return [clean(item["value"]) for item in values or [] if str(item.get("language_tag", "en")).startswith("en") and isinstance(item.get("value"), str)]


def list_members(archive):
    with tarfile.open(archive) as bundle:
        return [member.name for member in bundle if member.name.endswith(".json.gz")]


def read_member(archive, name):
    with tarfile.open(archive) as bundle:
        with gzip.open(io.BytesIO(bundle.extractfile(name).read()), "rt", encoding="utf-8") as rows:
            for row in rows:
                if '"bullet_point"' in row and '"en_' in row:
                    yield json.loads(row)


def sentence(need, opposite=False):
    return f"This product is not {need}." if opposite else f"This product is {need}."


def short_lines(product):
    lines = []
    for bullet in english(product.get("bullet_point")):
        pieces = [bullet] if len(bullet) <= 160 else re.split(r"(?<=[.!?;])\s+", bullet)
        lines.extend(piece for piece in pieces if 12 <= len(piece) <= 240)
    return list(dict.fromkeys(lines))


def named(value, options):
    words = value.lower().replace("gray", "grey").replace("aluminium", "aluminum")
    found = [option for option in options if re.search(rf"\b{re.escape(option)}\b", words)]
    if "faux leather" in found and "leather" in found:
        found.remove("leather")
    return found


def unrelated(value, options, rng):
    group = set().union(*(names for names in RELATED if value in names)) | {value}
    return rng.choice([option for option in options if option not in group])


def attribute_pairs(product, lines, rng):
    pairs = []
    for field, labels, options in [("material", ["Material", "Outer material", "Fabric Type"], MATERIALS), ("color", ["Colour", "Color"], COLOURS)]:
        for value in english(product.get(field))[:1]:
            found = named(value, options)
            if len(found) != 1 or len(value) > 60:
                continue
            line = f"{rng.choice(labels)}: {value}"
            other = unrelated(found[0], options, rng)
            pairs.append((line, sentence(found[0]), "entailment", field))
            pairs.append((line, sentence(other), "contradiction", field))
            pairs.append((line, sentence(found[0], True), "contradiction", field))
            pairs.append((line, sentence(other, True), "entailment", field))
            silent = [text for text in lines if not SPECIFIC.search(text)]
            if silent:
                pairs.append((rng.choice(silent), sentence(rng.choice([found[0], other])), "neutral", field))
    return pairs


def feature_pairs(lines, rng):
    pairs = []
    everything = " ".join(lines)
    for need, pattern, against in FEATURES:
        mentioned = re.search(pattern, everything, re.I)
        if not mentioned and rng.random() >= 0.05:
            continue
        stated = [line for line in lines if re.search(pattern, line, re.I) and not NEGATION.search(re.sub(r"\bnon[\s-]", "", line, flags=re.I))]
        if stated:
            line = rng.choice(stated)
            pairs.append((line, sentence(need), "entailment", need))
            pairs.append((line, sentence(need, True), "contradiction", need))
            denial = rng.choice(against)
            pairs.append((denial, sentence(need), "contradiction", need))
            pairs.append((denial, sentence(need, True), "entailment", need))
        silent = [line for line in lines if not re.search(NEARBY[need], line, re.I)]
        if silent:
            pairs.append((rng.choice(silent), sentence(need, rng.random() < 0.3), "neutral", need))
    if re.search(r"\bwater[\s-]?(resistant|repellent)", everything, re.I) and not re.search(r"water\s?-?proof", everything, re.I):
        line = next((text for text in lines if re.search(r"\bwater[\s-]?(resistant|repellent)", text, re.I)), None)
        if line:
            pairs.append((line, sentence("waterproof"), "neutral", "waterproof"))
    return pairs


def held_out(values, count):
    return values[:-count], values[-count:]


def flip(need):
    if need.startswith("is not "):
        return need.replace("is not ", "is ", 1)
    return need.replace("is ", "is not ", 1) if need.startswith("is ") else None


def phrase_pairs(bank, lines, rng, repeats=4):
    groups = {"train": [], "valid": []}
    labels = {"yes": "entailment", "no": "contradiction", "near": "neutral"}
    reverse = {"entailment": "contradiction", "contradiction": "entailment"}
    for topic, entry in bank.items():
        known_needs, new_needs = ([], entry["needs"]) if entry.get("held_out") else held_out(entry["needs"], 1)
        silent = [line for line in lines if not re.search(NEARBY.get(topic, topic.split()[-1]), line, re.I) and not NEGATION.search(line) and len(line) < 140]
        for kind, label in labels.items():
            old, new = ([], entry[kind]) if entry.get("held_out") else held_out(entry[kind], 1)
            for group, texts, needs, times in [("train", old, known_needs, repeats), ("valid", new, new_needs + known_needs[:1], 1)]:
                for text in texts:
                    for need in needs:
                        for turn in range(times):
                            line = text
                            if turn % 2 and silent:
                                other = rng.choice(silent).rstrip(".")
                                line = rng.choice([f"{other}. {text}", f"{text}. {other}"])
                            groups[group].append((line, f"This product {need}.", label, f"phrase {topic}"))
                            if label in reverse and flip(need) and turn == 0:
                                groups[group].append((line, f"This product {flip(need)}.", reverse[label], f"phrase {topic}"))
    return groups


def general_pairs(path, limit, rng):
    rows = [json.loads(row) for row in open(path, encoding="utf-8")]
    rng.shuffle(rows)
    return [(clean(row["premise"]), clean(row["hypothesis"]), row["gold"], "general") for row in rows if row["gold"] in ("entailment", "contradiction", "neutral")][:limit]


def in_validation(product_id):
    return int(hashlib.sha256(product_id.encode()).hexdigest(), 16) % 10 == 0


def balance(pairs, limit, rng):
    unique = list(dict.fromkeys(pairs))
    rng.shuffle(unique)
    counts = Counter()
    kept = []
    for pair in unique:
        key = (pair[2], pair[3])
        if counts[key] < limit:
            counts[key] += 1
            kept.append(pair)
    smallest = min(Counter(pair[2] for pair in kept).values())
    totals = Counter()
    result = []
    for pair in kept:
        if totals[pair[2]] < smallest:
            totals[pair[2]] += 1
            result.append(pair)
    return result


def process_member(task):
    archive, name, limit = task
    rng = random.Random(name)
    groups = {"train": [], "valid": []}
    seen = set()
    for product in read_member(archive, name):
        if len(seen) >= limit:
            break
        lines = short_lines(product)
        if product["item_id"] in seen or not lines:
            continue
        seen.add(product["item_id"])
        group = "valid" if in_validation(product["item_id"]) else "train"
        groups[group].extend(attribute_pairs(product, lines, rng) + feature_pairs(lines, rng))
    return len(seen), groups


def write(path, pairs):
    with open(path, "w", encoding="utf-8") as output:
        for line, need, label, topic in pairs:
            output.write(json.dumps({"line": line, "need": need, "label": label, "topic": topic}, ensure_ascii=False) + "\n")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("archive")
    parser.add_argument("--out", default="data")
    parser.add_argument("--phrases", default="phrases.json")
    parser.add_argument("--general", default="wanli-train.jsonl")
    parser.add_argument("--general-valid", default="wanli-test.jsonl")
    parser.add_argument("--general-limit", type=int, default=20000)
    parser.add_argument("--limit", type=int, default=250)
    parser.add_argument("--per-file", type=int, default=4000)
    options = parser.parse_args()
    rng = random.Random(7)
    tasks = [(options.archive, name, options.per_file) for name in list_members(options.archive)]
    with Pool(max(1, min(4, cpu_count() // 2))) as pool:
        parts = pool.map(process_member, tasks, chunksize=1)
    groups = {name: [pair for _, part in parts for pair in part[name]] for name in ("train", "valid")}
    folder = Path(options.out)
    folder.mkdir(parents=True, exist_ok=True)
    real_train = balance(groups["train"], options.limit, rng)
    known = {(pair[0], pair[1]) for pair in real_train}
    real_valid = balance([pair for pair in groups["valid"] if (pair[0], pair[1]) not in known], max(4, options.limit // 8), rng)
    fillers = sorted({pair[0] for pair in real_train if pair[2] == "neutral"})
    phrases = phrase_pairs(json.loads(Path(options.phrases).read_text(encoding="utf-8")), fillers, rng)
    train = list(dict.fromkeys(real_train + phrases["train"] + general_pairs(options.general, options.general_limit, rng)))
    rng.shuffle(train)
    sets = {"train": train, "valid-products": real_valid, "valid-phrases": phrases["valid"], "valid-general": general_pairs(options.general_valid, 2000, rng)}
    for name, pairs in sets.items():
        write(folder / f"{name}.jsonl", pairs)
    report = {name: {"rows": len(pairs), **Counter(pair[2] for pair in pairs)} for name, pairs in sets.items()}
    sources = Counter("phrases" if pair[3].startswith("phrase ") else pair[3] if pair[3] == "general" else "products" for pair in train)
    print(json.dumps({"products read": sum(count for count, _ in parts), "training sources": sources, **report}, indent=1))


if __name__ == "__main__":
    main()
