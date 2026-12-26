import { existsSync, readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { env } from "@huggingface/transformers";
import { createEngine } from "../src/lib/engine.js";
import { MODELS, READY_MADE_NLI } from "../src/lib/models.js";

export const folder = resolve(process.env.CARTVERDICT_EVAL || "eval");

export function productKey(address) {
  const url = new URL(address);
  const id = url.pathname.match(/\/dp\/([A-Z0-9]{10})|\/p\/(itm\w+)/i);
  return `${url.origin}${id ? id[0] : url.pathname}`;
}

export function loadPairs() {
  const file = resolve(folder, "pairs.json");
  if (!existsSync(file)) throw new Error(`Missing ${file}. Label pages with eval/label.html and export pairs.json first.`);
  return JSON.parse(readFileSync(file, "utf8"));
}

export function loadPages() {
  const source = resolve(folder, "private/pages");
  const files = readdirSync(source).filter((name) => name.endsWith(".json"));
  return new Map(files.map((name) => JSON.parse(readFileSync(resolve(source, name), "utf8"))).map((page) => [productKey(page.url), page]));
}

export function checkPairs(pairs, pages) {
  const problems = pairs.flatMap((pair) => {
    const page = pages.get(pair.product);
    if (!page) return [`No saved page for ${pair.product}`];
    if (pair.line && !page.lines.some((line) => line.text === pair.line)) return [`Line not on page: ${pair.line}`];
    return [];
  });
  if (problems.length) throw new Error([...new Set(problems)].join("\n"));
}

export function loadEngine(own = false) {
  env.localModelPath = ".models/";
  env.allowRemoteModels = !own;
  return createEngine({ models: { ...MODELS, nli: own ? { id: "own/cartverdict-nli" } : READY_MADE_NLI } });
}
