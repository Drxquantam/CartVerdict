import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { checkPairs, folder, loadEngine, loadPages, loadPairs } from "./data.js";
import { measure, splitByProduct } from "./metrics.js";
import defaults from "../src/lib/thresholds.json" with { type: "json" };
import { answerEveryLine, answerWithSearch, prepare } from "./systems.js";

const mode = process.argv[2];
const own = process.argv.includes("--own");
const suffix = own ? "own" : "ready";
const cutoffFile = resolve(folder, `thresholds-${suffix}.json`);
const resultFile = resolve(folder, `results-${suffix}.json`);
if (!["tune", "test"].includes(mode)) throw new Error("Usage: node eval/evaluate.js tune|test [--own]");
if (mode === "test" && existsSync(resultFile)) throw new Error(`${resultFile} exists. The final test runs once.`);
if (mode === "test" && !existsSync(cutoffFile)) throw new Error("Run the tune step first.");

const seen = JSON.parse(readFileSync(resolve(folder, "seen-products.json"), "utf8"));
const pairs = loadPairs();
const pages = loadPages();
checkPairs(pairs, pages);
const chosen = splitByProduct(pairs, undefined, seen)[mode === "tune" ? "tuning" : "test"];
const engine = await loadEngine(own);
const items = [];
for (const pair of chosen) {
  items.push(await prepare(pair, pages.get(pair.product), engine));
  process.stdout.write(`\r${items.length} of ${chosen.length} pairs`);
}
process.stdout.write("\n");
const gold = items.map((item) => item.gold);

function* options(grid) {
  const [[name, values], ...rest] = Object.entries(grid);
  for (const value of values) {
    if (!rest.length) yield { [name]: value };
    else for (const other of options(Object.fromEntries(rest))) yield { [name]: value, ...other };
  }
}

function distance(option) {
  return Object.entries(option).reduce((sum, [name, value]) => sum + Math.abs(value - defaults[name]), 0);
}

function search(grid, answer) {
  let best = null;
  for (const option of options(grid)) {
    const cutoffs = { ...defaults, ...option };
    const score = measure(gold, items.map((item) => answer(item, cutoffs))).macroF1;
    const gap = distance(option);
    if (!best || score > best.score || (score === best.score && gap < best.gap)) best = { score, gap, cutoffs };
  }
  return { score: best.score, cutoffs: best.cutoffs };
}

if (mode === "tune") {
  const strengths = { support: [0.4, 0.5, 0.6, 0.7, 0.8, 0.9], contradict: [0.5, 0.6, 0.7, 0.8, 0.9, 0.97] };
  const withSearch = search({ ...strengths, supportSim: [0, 0.1, 0.2, 0.3, 0.4], contradictSim: [0.1, 0.16, 0.22, 0.28, 0.34, 0.4], opposite: [0.1, 0.3, 0.5, 0.7] }, answerWithSearch);
  const everyLine = search(strengths, answerEveryLine);
  writeFileSync(cutoffFile, `${JSON.stringify({ pairs: chosen.length, withSearch, everyLine }, null, 2)}\n`);
  console.log(`Tuned on ${chosen.length} pairs. Search + NLI macro F1 on tuning pairs: ${withSearch.score}`);
  console.log(`Cut-offs saved in ${cutoffFile}`);
  if (process.argv.includes("--apply")) writeFileSync(resolve("src/lib/thresholds.json"), `${JSON.stringify(withSearch.cutoffs, null, 2)}\n`);
} else {
  const { withSearch, everyLine } = JSON.parse(readFileSync(cutoffFile, "utf8"));
  const evidence = items.filter((item) => typeof item.inTopFive === "boolean");
  const results = {
    model: own ? "fine-tuned" : "ready-made",
    pairs: chosen.length,
    products: new Set(chosen.map((pair) => pair.product)).size,
    answeredByRules: items.filter((item) => item.ruled).length,
    correctLineInTopFive: { found: evidence.filter((item) => item.inTopFive).length, of: evidence.length },
    keyword: measure(gold, items.map((item) => item.keyword)),
    nliEveryLine: measure(gold, items.map((item) => answerEveryLine(item, everyLine.cutoffs))),
    searchThenNli: measure(gold, items.map((item) => answerWithSearch(item, withSearch.cutoffs)))
  };
  writeFileSync(resultFile, `${JSON.stringify(results, null, 2)}\n`);
  console.log(JSON.stringify(results, null, 2));
}
