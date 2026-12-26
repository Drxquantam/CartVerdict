import { addTableRows, cleanText, createCollector, isStruck } from "./dom.js";

const PRICES = "#corePriceDisplay_desktop_feature_div .priceToPay,#corePrice_feature_div .priceToPay,.apexPriceToPay,#corePrice_desktop .a-price,#corePrice_feature_div .a-price,#price_inside_buybox,#priceblock_dealprice,#priceblock_ourprice";
const BULLETS = "#feature-bullets li,#productFactsDesktopExpander li,#pqv-feature-bullets li";
const ROWS = "#productOverview_feature_div tr,#productDetails_feature_div tr,table.prodDetTable tr,#technicalSpecifications_feature_div tr,#prodDetails tr";
const DESCRIPTION = "#productDescription,#aplus p,#aplus h3,#aplus h4,#aplus li,#important-information .content";
const SKIP = /customer reviews|best sellers rank|asin|date first available|item part number/i;

export function matchesAmazon(document) {
  return /(^|\.)amazon\.[a-z.]+$/.test(document.location.hostname) || Boolean(document.querySelector("#productTitle"));
}

function readPriceText(element) {
  const whole = cleanText(element.querySelector(".a-price-whole")).replace(/\s*\.\s*$/, "");
  if (whole) return `${cleanText(element.querySelector(".a-price-symbol")) || "₹"}${whole}`;
  return cleanText(element.querySelector(".a-offscreen")) || cleanText(element);
}

function addDetailBullets(collector, document) {
  document.querySelectorAll("#detailBullets_feature_div li").forEach((item) => {
    const match = cleanText(item).match(/^(.{2,60}?)\s*:\s*(.+)$/);
    if (match && !SKIP.test(match[1])) collector.addPair(item, match[1], match[2]);
  });
}

function addProductFacts(collector, document) {
  document.querySelectorAll(".product-facts-detail").forEach((fact) => {
    const cells = [...fact.querySelectorAll(".a-col-left,.a-col-right")];
    if (cells.length === 2) collector.addPair(fact, cleanText(cells[0]), cleanText(cells[1]));
  });
}

export function readAmazon(document) {
  const collector = createCollector();
  const title = document.querySelector("#productTitle");
  if (title) collector.addWhole("title", title);
  const price = [...document.querySelectorAll(PRICES)].find((element) => !isStruck(element) && /\d/.test(readPriceText(element)));
  if (price) collector.addWhole("price", price, readPriceText(price));
  document.querySelectorAll(BULLETS).forEach((bullet) => collector.addText("bullet", bullet));
  addTableRows(collector, document.querySelectorAll(ROWS), SKIP);
  addProductFacts(collector, document);
  addDetailBullets(collector, document);
  document.querySelectorAll(DESCRIPTION).forEach((block) => collector.addText("description", block));
  return { site: "Amazon", title: cleanText(title), lines: collector.lines };
}
