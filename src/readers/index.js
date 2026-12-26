import { matchesAmazon, readAmazon } from "./amazon.js";
import { matchesFlipkart, prepareFlipkart, readFlipkart } from "./flipkart.js";
import { readGeneric, waitForProduct } from "./generic.js";

export async function readPage(document) {
  if (matchesFlipkart(document)) {
    const complete = await prepareFlipkart(document);
    return { ...readFlipkart(document), partial: !complete };
  }
  if (matchesAmazon(document)) {
    const page = readAmazon(document);
    if (page.lines.length >= 12) return page;
    const wider = readGeneric(document);
    return wider.lines.length > page.lines.length ? { ...wider, site: page.site, title: page.title || wider.title } : page;
  }
  await waitForProduct(document);
  return readGeneric(document);
}
