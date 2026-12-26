export const CLASSES = ["yes", "no", "not_stated"];

const round = (value) => Math.round(value * 1000) / 1000;

export function measure(gold, predicted) {
  const perClass = Object.fromEntries(CLASSES.map((name) => {
    const hits = gold.filter((answer, index) => answer === name && predicted[index] === name).length;
    const claimed = predicted.filter((answer) => answer === name).length;
    const actual = gold.filter((answer) => answer === name).length;
    const precision = claimed ? hits / claimed : 0;
    const recall = actual ? hits / actual : 0;
    const f1 = precision + recall ? (2 * precision * recall) / (precision + recall) : 0;
    return [name, { precision: round(precision), recall: round(recall), f1: round(f1), count: actual }];
  }));
  const f1 = (name) => perClass[name].f1;
  return { macroF1: round(CLASSES.reduce((sum, name) => sum + f1(name), 0) / CLASSES.length), unclear: predicted.filter((answer) => answer === "unclear").length, perClass };
}

function order(text) {
  let hash = 2166136261;
  for (const letter of `cartverdict:${text}`) hash = Math.imul(hash ^ letter.codePointAt(0), 16777619) >>> 0;
  return hash;
}

export function splitByProduct(pairs, target = Math.round(pairs.length / 3), seen = []) {
  const known = pairs.filter((pair) => seen.includes(pair.product));
  const groups = Object.entries(Object.groupBy(pairs.filter((pair) => !seen.includes(pair.product)), (pair) => pair.product)).sort(([left], [right]) => order(left) - order(right));
  const reachable = new Map([[0, []]]);
  groups.forEach(([product, items]) => {
    [...reachable.entries()].forEach(([size, chosen]) => {
      const next = size + items.length;
      if (next + known.length <= target && !reachable.has(next)) reachable.set(next, [...chosen, product]);
    });
  });
  const tuning = new Set([...seen, ...reachable.get(Math.max(...reachable.keys()))]);
  return { tuning: pairs.filter((pair) => tuning.has(pair.product)), test: pairs.filter((pair) => !tuning.has(pair.product)) };
}
