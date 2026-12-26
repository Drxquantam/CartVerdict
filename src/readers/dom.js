import { normalise, splitSentences } from "../lib/text.js";

const IGNORED = "script,style,noscript,template,svg,select,button";

function isDecoration(element, known) {
  const hidden = element.closest("[aria-hidden='true']");
  if (!hidden || element.closest(".a-price")) return false;
  if (!known.has(hidden)) known.set(hidden, hidden !== element.ownerDocument.body && !hidden.querySelector("h1,#productTitle"));
  return known.get(hidden);
}

export function textNodes(root) {
  const nodes = [];
  const known = new Map();
  const walker = root.ownerDocument.createTreeWalker(root, 4);
  while (walker.nextNode()) {
    const node = walker.currentNode;
    if (normalise(node.data) && !node.parentElement.closest(IGNORED) && !isDecoration(node.parentElement, known)) nodes.push(node);
  }
  return nodes;
}

export function cleanText(element) {
  return element ? normalise(textNodes(element).map((node) => node.data).join(" ")) : "";
}

export function isAfter(first, second) {
  return Boolean(first.compareDocumentPosition(second) & 4);
}

export function isStruck(element) {
  if (element.closest("del,s,strike,.a-text-price")) return true;
  const view = element.ownerDocument.defaultView;
  return /line-through/.test(view?.getComputedStyle(element).textDecorationLine || view?.getComputedStyle(element).textDecoration || "");
}

export function createCollector() {
  const lines = [];
  const seen = new Set();

  function push(line) {
    const key = line.text.toLowerCase();
    if (line.text.length < 2 || lines.length >= 300 || (line.source !== "price" && seen.has(key))) return;
    seen.add(key);
    lines.push({ id: lines.length, ...line });
  }

  return {
    lines,
    addText(source, element) {
      splitSentences(cleanText(element)).forEach((text) => push({ source, text, element }));
    },
    addWhole(source, element, text = cleanText(element)) {
      push({ source, text: normalise(text), element });
    },
    addPair(element, rawLabel, rawValue) {
      const label = normalise(rawLabel).replace(/\s*:$/, "");
      const value = normalise(rawValue);
      if (label && value && value !== label) push({ source: "spec", label, value, text: `${label}: ${value}`, element });
    }
  };
}

export function addTableRows(collector, rows, skip = /$^/) {
  rows.forEach((row) => {
    const cells = [...row.children].filter((cell) => /^(TH|TD)$/.test(cell.tagName));
    if (cells.length !== 2) return;
    const label = cleanText(cells[0]);
    if (!skip.test(label)) collector.addPair(row, label, cleanText(cells[1]));
  });
}

export function findPair(leaf, limit) {
  let box = leaf.element;
  while (box.parentElement && box.parentElement !== limit) {
    const count = textNodes(box).length;
    if (count > 2) return null;
    if (count === 2) return box;
    box = box.parentElement;
  }
  return null;
}

export function pause(milliseconds) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}
