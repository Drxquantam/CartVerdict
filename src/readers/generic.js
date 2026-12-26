import { normalise } from "../lib/text.js";
import { addTableRows, cleanText, createCollector, findPair, isAfter, isStruck, pause, textNodes } from "./dom.js";

const OUTSIDE = "nav,footer,header,aside,form,[role='navigation'],[role='dialog'],[id*='review' i],[class*='review' i],[class*='related' i],[class*='recommend' i],[class*='breadcrumb' i],[class*='cookie' i]";
const MONEY = /^(?:₹|Rs\.?|INR|\$|£|€)\s?\d[\d,]*(?:\.\d+)?$/i;

function readProductData(document) {
  const found = [];
  const visit = (value) => {
    if (Array.isArray(value)) value.forEach(visit);
    else if (value && typeof value === "object") {
      if ([].concat(value["@type"]).includes("Product")) found.push(value);
      if (value["@graph"]) visit(value["@graph"]);
    }
  };
  document.querySelectorAll("script[type='application/ld+json']").forEach((script) => {
    try {
      visit(JSON.parse(script.textContent));
    } catch {
      return;
    }
  });
  if (found.length) return found[0];
  const broken = [...document.querySelectorAll("script[type='application/ld+json']")].find((script) => /"@type"\s*:\s*"Product"/.test(script.textContent));
  const price = broken?.textContent.match(/"price"\s*:\s*"?([\d.]+)/);
  return broken ? { offers: price ? { price: price[1] } : [] } : null;
}

const MONEY_SIGN = /^(₹|Rs\.?|INR|\$|£|€)$/i;

function joinSplitPrices(leaves) {
  return leaves.flatMap((leaf, index) => {
    const next = leaves[index + 1];
    if (!MONEY_SIGN.test(leaf.text) || !next || !/^\d[\d,]*(\.\d+)?$/.test(next.text)) return [leaf];
    let box = leaf.element;
    while (!box.contains(next.element)) box = box.parentElement;
    return [{ element: box, text: `${leaf.text}${next.text}` }];
  });
}

function findPrice(document, heading, data) {
  const offer = [].concat(data?.offers || [])[0];
  const expected = Number(offer?.price || offer?.lowPrice);
  const leaves = textNodes(document.body).map((node) => ({ element: node.parentElement, text: normalise(node.data) }));
  const options = joinSplitPrices(leaves)
    .filter((leaf) => MONEY.test(leaf.text) && !isStruck(leaf.element) && !leaf.element.closest(OUTSIDE));
  const amount = (leaf) => Number(leaf.text.replace(/^\D+/, "").replace(/,/g, ""));
  return options.find((leaf) => expected && amount(leaf) === expected) || options.find((leaf) => heading && isAfter(heading, leaf.element)) || null;
}

function isPicker(element) {
  return Boolean(element.closest("label") || element.querySelector("label,input,[role='radio'],[role='option']"));
}

function isMostlyLinks(element) {
  const linked = [...element.querySelectorAll("a")].map(cleanText).join("").length;
  return linked > cleanText(element).length * 0.6;
}

function isProductText(element) {
  return !element.closest(OUTSIDE) && !isMostlyLinks(element);
}

const END = /^(similar products?|related products?|you (may|might) also like|recommended|customers also|frequently bought|(ratings?|customer|product)?\s*(and|&)?\s*reviews?|recently viewed|people also)/i;

function readLeaves(document, heading) {
  const following = textNodes(document.body).map((node) => ({ element: node.parentElement, text: normalise(node.data) })).filter((leaf) => isAfter(heading, leaf.element) && !heading.contains(leaf.element));
  const end = following.findIndex((leaf) => END.test(leaf.text));
  return (end < 0 ? following : following.slice(0, end)).filter((leaf) => !leaf.element.closest(OUTSIDE));
}

function findPairs(document, leaves) {
  const boxes = new Map();
  leaves.forEach((leaf) => {
    const box = findPair(leaf, document.body);
    if (box && !boxes.has(box) && !box.closest("a,tr,dl") && !isPicker(box)) boxes.set(box, textNodes(box).map((node) => normalise(node.data)));
  });
  const shape = (box) => `${box.tagName}.${box.className}/${box.parentElement.tagName}.${box.parentElement.className}`;
  const counts = Map.groupBy([...boxes.keys()], shape);
  return [...boxes].filter(([box, [label, value]]) => counts.get(shape(box)).length >= 3 && label.length <= 50 && /\p{L}/u.test(label) && !MONEY_SIGN.test(label) && value.length <= 300);
}

function addBullet(collector, item) {
  const text = cleanText(item);
  const parts = text.match(/^([^:.]{2,40}):\s+(.{1,80})$/);
  if (parts) collector.addPair(item, parts[1], parts[2]);
  else collector.addText("bullet", item);
}

export async function waitForProduct(document) {
  let size = -1;
  for (let step = 0; step < 15; step += 1) {
    const before = size;
    size = document.body.textContent.length;
    const heading = [...document.querySelectorAll("h1")].find((element) => cleanText(element));
    if (size === before && heading && findPrice(document, heading, readProductData(document))) return;
    await pause(200);
  }
}

export function readGeneric(document) {
  const collector = createCollector();
  const data = readProductData(document);
  const heading = [...document.querySelectorAll("h1")].find((element) => cleanText(element));
  const price = findPrice(document, heading, data);
  const title = cleanText(heading) || document.title;
  if (!data && !price) return { site: document.location.hostname, title, lines: [] };
  if (heading) collector.addWhole("title", heading);
  if (price) collector.addWhole("price", price.element, price.text);
  const root = document.querySelector("main,[role='main']") || document.body;
  root.querySelectorAll("dt").forEach((term) => {
    if (term.nextElementSibling?.tagName === "DD" && isProductText(term)) collector.addPair(term.nextElementSibling, cleanText(term), cleanText(term.nextElementSibling));
  });
  addTableRows(collector, [...root.querySelectorAll("tr")].filter(isProductText));
  const leaves = heading ? readLeaves(document, heading) : [];
  const pairs = findPairs(document, leaves);
  pairs.forEach(([box, [label, value]]) => collector.addPair(box, label, value));
  const inPair = (element) => pairs.some(([box]) => box.contains(element));
  [...root.querySelectorAll("li")].filter((item) => !item.querySelector("li") && !inPair(item) && !isPicker(item) && isProductText(item)).forEach((item) => addBullet(collector, item));
  [...root.querySelectorAll("p")].filter((item) => !item.closest("li,td") && isProductText(item)).forEach((item) => collector.addText("description", item));
  root.querySelectorAll("[itemprop='description'],[class*='description' i]").forEach((block) => {
    if (!block.querySelector("p,li") && isProductText(block)) collector.addText("description", block);
  });
  leaves.filter((leaf) => leaf.text.split(" ").length >= 4 && !leaf.element.closest("a,li,p,td,dd,label") && !inPair(leaf.element)).forEach((leaf) => collector.addText("description", leaf.element));
  return { site: document.location.hostname, title, lines: collector.lines };
}
