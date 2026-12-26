import { readFileSync } from "node:fs";
import { env } from "@huggingface/transformers";
import { createEngine } from "../src/lib/engine.js";
import { judgePage } from "../src/lib/judge.js";

env.cacheDir = ".models/cache/";
env.localModelPath = ".models/";
const cases = JSON.parse(readFileSync(new URL("../tests/model-cases.json", import.meta.url)));
const engine = await createEngine();
let correct = 0;
for (const [expected, need, text] of cases) {
  const [label, value] = text.split(": ");
  const target = value ? { source: "spec", label, value, text } : { source: "bullet", text };
  const lines = [target, { source: "spec", label: "Country of Origin", value: "India", text: "Country of Origin: India" }].map((line, id) => ({ id, ...line }));
  const [result] = await judgePage({ lines, needs: [need], engine });
  if (result.answer === expected) correct += 1;
  else console.log(`expected ${expected}, got ${result.answer}: ${need} | ${text}`);
}
console.log(`${correct} of ${cases.length} development cases correct`);
