import { readPage } from "./readers/index.js";
import { textNodes } from "./readers/dom.js";
import { isShown, matchesFlipkart, openTab } from "./readers/flipkart.js";

const HIGHLIGHT_NAME = "cartverdict";
let elements = new Map();

function toPlain({ element, ...line }) {
  return line;
}

async function read() {
  const page = await readPage(document);
  elements = new Map(page.lines.map((line) => [line.id, line]));
  return { site: page.site, title: page.title, url: location.href, partial: Boolean(page.partial), lines: page.lines.map(toPlain) };
}

function addStyles() {
  if (globalThis.__cartVerdictStyles) return;
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(`::highlight(${HIGHLIGHT_NAME}){background-color:#ffe45c;color:#14171f}.cartverdict-focus{outline:3px solid #ffcf0f!important;outline-offset:4px!important;border-radius:4px!important}`);
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
  globalThis.__cartVerdictStyles = sheet;
}

function findRange(element, text) {
  const spots = [];
  let joined = "";
  for (const node of textNodes(element)) {
    for (let index = 0; index < node.data.length; index += 1) {
      if (/[\s\u200b-\u200f\u202a-\u202e\u2060\ufeff]/.test(node.data[index])) continue;
      spots.push([node, index]);
      joined += node.data[index];
    }
  }
  const wanted = text.replace(/[\s\u200b-\u200f\u202a-\u202e\u2060\ufeff]/g, "");
  const start = joined.indexOf(wanted);
  if (start < 0 || !wanted) return null;
  const range = document.createRange();
  range.setStart(...spots[start]);
  const [lastNode, lastIndex] = spots[start + wanted.length - 1];
  range.setEnd(lastNode, lastIndex + 1);
  return range;
}

async function reveal(element) {
  if (!matchesFlipkart(document)) return;
  for (const name of ["Specifications", "Description"]) {
    if (!isShown(element)) await openTab(document, name);
  }
}

function clear() {
  CSS.highlights?.delete(HIGHLIGHT_NAME);
  document.querySelectorAll(".cartverdict-focus").forEach((element) => element.classList.remove("cartverdict-focus"));
}

async function highlight(id) {
  const line = elements.get(id);
  if (!line?.element.isConnected) return { ok: false };
  addStyles();
  clear();
  await reveal(line.element);
  const parts = line.label ? [line.label, line.value] : [line.text];
  const ranges = parts.map((part) => findRange(line.element, part)).filter(Boolean);
  if (ranges.length && CSS.highlights) CSS.highlights.set(HIGHLIGHT_NAME, new Highlight(...ranges));
  let target = line.element;
  while (!isShown(target) && target.parentElement) target = target.parentElement;
  target.classList.add("cartverdict-focus");
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  target.scrollIntoView({ behavior: calm ? "auto" : "smooth", block: "center" });
  return { ok: true, exact: ranges.length === parts.length };
}

globalThis.__cartVerdict = { read, highlight, clear };
