import { normalise } from "../lib/text.js";
import { cleanText, createCollector, findPair, isAfter, isStruck, pause, textNodes } from "./dom.js";

const PRICE = /^₹\s?\d[\d,]*$/;
const DETAILS_START = /^(product highlights|highlights|all details|specifications|product details)$/i;
const DETAILS_END = /^(ratings (and|&) reviews|similar products|questions (and|&) answers|you might be interested in|frequently bought together|manufacturer info:)/i;
const SERVICE = /\b(return|replacement|warranty|cash on delivery|exchange)\b/i;
const CONTROLS = /^(dummy|showcase|see more|show more|more|read more|all details|features, description and more|specifications|description|manufacturer info|product highlights|highlights|general)$/i;

export function matchesFlipkart(document) {
  return /(^|\.)flipkart\.com$/.test(document.location.hostname);
}

function leaves(document) {
  return textNodes(document.body).map((node) => ({ element: node.parentElement, text: normalise(node.data) }));
}

function findTab(document, name) {
  return leaves(document).find((leaf) => leaf.text === name && !leaf.element.closest("a"))?.element;
}

function describeDetails(document) {
  const all = leaves(document);
  const start = all.findIndex((leaf) => leaf.text === "All details");
  const rest = all.slice(Math.max(start, 0));
  const end = rest.findIndex((leaf) => DETAILS_END.test(leaf.text));
  return rest.slice(0, end < 0 ? undefined : end).map((leaf) => `${leaf.text}${leaf.element.closest("[hidden]") ? "-" : "+"}`).join("|");
}

async function press(document, element) {
  const before = describeDetails(document);
  element.click();
  for (let step = 0; step < 8; step += 1) {
    await pause(100);
    if (describeDetails(document) !== before) return true;
  }
  return false;
}

async function settle(document) {
  let before = describeDetails(document);
  for (let step = 0; step < 6; step += 1) {
    await pause(250);
    const now = describeDetails(document);
    if (now === before) return;
    before = now;
  }
}

export function isShown(element) {
  if (!element.getClientRects().length) return false;
  for (let box = element.parentElement; box; box = box.parentElement) {
    if (box.clientHeight === 0 && box.ownerDocument.defaultView.getComputedStyle(box).overflowY === "hidden") return false;
  }
  return true;
}

export async function openTab(document, name) {
  const tab = findTab(document, name);
  const section = findTab(document, "All details");
  if (section && (!tab || !isShown(tab))) await press(document, section);
  const ready = findTab(document, name);
  const changed = Boolean(ready && section && isAfter(section, ready) && (await press(document, ready)));
  if (changed) await settle(document);
  return changed;
}

async function waitForDetails(document) {
  for (let step = 0; step < 30; step += 1) {
    if (findTab(document, "All details") || findTab(document, "Specifications")) return;
    await pause(100);
  }
}

export async function prepareFlipkart(document) {
  if (!document.querySelector("h1")) return true;
  await waitForDetails(document);
  for (let round = 0; round < 3; round += 1) {
    await openTab(document, "Description");
    if (await openTab(document, "Specifications")) return true;
  }
  return !findTab(document, "All details");
}

function addDetails(collector, details, limit) {
  const used = new Set();
  details.forEach((leaf) => {
    if (used.has(leaf.element) || CONTROLS.test(leaf.text)) return;
    const box = findPair(leaf, limit);
    const pair = box ? textNodes(box).map((node) => ({ element: node.parentElement, text: normalise(node.data) })) : [];
    if (pair.length === 2 && pair[0].text === leaf.text && pair[0].text.length <= 60 && !CONTROLS.test(pair[1].text)) {
      pair.forEach((part) => used.add(part.element));
      collector.addPair(box, pair[0].text, pair[1].text);
    } else if (leaf.text.split(" ").length >= 4) {
      collector.addText("description", leaf.element);
    }
  });
}

export function readFlipkart(document) {
  const collector = createCollector();
  const heading = document.querySelector("h1");
  if (!heading) return { site: "Flipkart", title: "", lines: [] };
  const title = cleanText(heading).replace(/\.{3}\s*more$/, "").trim();
  collector.addWhole("title", heading, title);
  const following = leaves(document).filter((leaf) => isAfter(heading, leaf.element) && !heading.contains(leaf.element));
  const price = following.find((leaf) => PRICE.test(leaf.text) && !isStruck(leaf.element));
  if (price) collector.addWhole("price", price.element, price.text);
  const start = following.findIndex((leaf) => DETAILS_START.test(leaf.text));
  const from = start < 0 ? following.length : start;
  following.slice(0, from).filter((leaf) => SERVICE.test(leaf.text) && leaf.text.length <= 60).forEach((leaf) => collector.addWhole("service", leaf.element, leaf.text));
  const rest = following.slice(from);
  const end = rest.findIndex((leaf) => DETAILS_END.test(leaf.text));
  addDetails(collector, end < 0 ? rest : rest.slice(0, end), document.body);
  return { site: "Flipkart", title, lines: collector.lines };
}
