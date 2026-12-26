import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { folder } from "./data.js";

const read = (name) => JSON.parse(readFileSync(resolve(folder, name), "utf8"));
const ready = read("results-ready.json");
const own = read("results-own.json");
const timing = read("timing.json");
const row = (name, left, right) => `| ${name} | ${left} | ${right} |`;
const detail = (name, key) => {
  const { precision, recall, f1, count } = own.searchThenNli.perClass[key];
  return `| ${name} | ${precision} | ${recall} | ${f1} | ${count} |`;
};
const text = `## Results

Tested once per model on ${own.pairs} labelled needs from ${own.products} products that were not used for tuning. The score is macro F1, where 1 is perfect.

| Method | Ready-made model | Fine-tuned model |
|---|---|---|
${row("Keyword match", ready.keyword.macroF1, own.keyword.macroF1)}
${row("NLI on every line", ready.nliEveryLine.macroF1, own.nliEveryLine.macroF1)}
${row("Search + NLI", ready.searchThenNli.macroF1, own.searchThenNli.macroF1)}

All three rows use the same rules for prices, sizes and specification rows, which answered ${own.answeredByRules} of the ${own.pairs} needs. The search step put the labelled line in its top 5 for ${own.correctLineInTopFive.found} of ${own.correctLineInTopFive.of} needs that had one and were not answered by rules.

Search + NLI with the fine-tuned model, by answer:

| Answer | Precision | Recall | F1 | Labels |
|---|---|---|---|---|
${detail("Yes", "yes")}
${detail("No", "no")}
${detail("Not stated", "not_stated")}

A check took a median of ${timing.medianSeconds} s and at most ${timing.slowestSeconds} s on ${timing.pages} saved pages, on a laptop with an ${timing.processor}. That excludes the first download and start-up.

This is a small test, so the gap between the two models is uncertain. Claude drafted most of the labels from the saved page text, without seeing CartVerdict's answers, and the author reviewed the drafts and accepted all of them. Claude also helped write CartVerdict. The method is in [docs/evaluation.md](docs/evaluation.md).

`;
const file = resolve("README.md");
const page = readFileSync(file, "utf8");
const start = page.indexOf("## Results\n");
const end = page.indexOf("## Limits\n");
if (start < 0 || end < start) throw new Error("README sections not found");
writeFileSync(file, page.slice(0, start) + text + page.slice(end));
