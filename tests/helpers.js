import { readFileSync } from "node:fs";
import { JSDOM } from "jsdom";

export function loadPage(name, url) {
  return new JSDOM(readFileSync(new URL(`./pages/${name}.html`, import.meta.url), "utf8"), { url }).window.document;
}

export function makeLines(...items) {
  return items.map((item, id) => {
    if (typeof item === "string") return { id, source: "bullet", text: item };
    const [label, value] = item;
    return label === "price" ? { id, source: "price", text: value } : { id, source: "spec", label, value, text: `${label}: ${value}` };
  });
}
