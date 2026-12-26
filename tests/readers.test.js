import { describe, expect, it } from "vitest";
import { normalise } from "../src/lib/text.js";
import { readAmazon } from "../src/readers/amazon.js";
import { prepareFlipkart, readFlipkart } from "../src/readers/flipkart.js";
import { readGeneric } from "../src/readers/generic.js";
import { loadPage } from "./helpers.js";

const texts = (page) => page.lines.map((line) => line.text);

function expectVerbatim(document, page) {
  const squash = (text) => normalise(text).replace(/\s/g, "");
  const body = squash(document.body.textContent);
  page.lines.forEach((line) => (line.label ? [line.label, line.value] : [line.text]).forEach((part) => expect(body).toContain(squash(part))));
}

describe("Amazon reader", () => {
  const document = loadPage("amazon", "https://www.amazon.in/dp/B000000000");
  const page = readAmazon(document);
  it("reads title, current price, bullets, specs and description", () => {
    expect(page.title).toBe("Acme Stride Men's Sports Shoes");
    expect(page.lines.find((line) => line.source === "price").text).toBe("₹2,799");
    expect(texts(page)).toEqual(expect.arrayContaining(["Premium upper", "Not suitable for rain", "Sole Material: Rubber", "Country of Origin: India", "A light everyday shoe with a cushioned insole."]));
  });
  it("skips reviews and catalogue ids", () => expect(texts(page).join(" ")).not.toMatch(/waterproof|B000/));
  it("only returns text found on the page", () => expectVerbatim(document, page));
});

describe("Flipkart reader", () => {
  it("reads specs without relying on class names", () => {
    const document = loadPage("flipkart", "https://www.flipkart.com/x/p/itm1");
    const page = readFlipkart(document);
    expect(page.lines.find((line) => line.source === "price").text).toBe("₹1,439");
    expect(texts(page)).toEqual(expect.arrayContaining(["Outer material: Mesh", "Closure: Lace-Ups", "7-Day Return"]));
    expect(texts(page).join(" ")).not.toMatch(/waterproof|999/);
    expectVerbatim(document, page);
  });
  it("opens the description tab before reading", async () => {
    const document = loadPage("flipkart", "https://www.flipkart.com/x/p/itm1");
    document.querySelector("#descriptionTab").addEventListener("click", () => {
      document.querySelector("#panels").insertAdjacentHTML("beforeend", "<div><div>This shoe has a breathable upper for warm days.</div></div>");
    });
    document.defaultView.Element.prototype.getClientRects = () => [{}];
    Object.defineProperty(document.defaultView.Element.prototype, "clientHeight", { get: () => 20 });
    await prepareFlipkart(document);
    expect(texts(readFlipkart(document))).toContain("This shoe has a breathable upper for warm days.");
  });
});

describe("Generic reader", () => {
  it("reads a normal shop page", () => {
    const document = loadPage("generic", "https://shop.example/bottle");
    const page = readGeneric(document);
    expect(page.lines.find((line) => line.source === "price").text).toBe("₹899.00");
    expect(texts(page)).toEqual(expect.arrayContaining(["Leak proof lid", "Material: Stainless Steel", "Capacity: 750 ml", "Hand wash only."]));
    expect(texts(page).join(" ")).not.toMatch(/Dishwasher|Copyright|Kitchen/);
    expectVerbatim(document, page);
  });
  it("reads split prices and custom spec layouts", () => {
    const document = loadPage("croma", "https://www.croma.com/laptop/p/1");
    const page = readGeneric(document);
    expect(page.lines.find((line) => line.source === "price").text).toBe("₹92,990.00");
    expect(texts(page)).toEqual(expect.arrayContaining(["RAM: 24GB", "Touch Screen: No", "Processor: Acme M5", "All models feature a backlit keyboard with quiet keys"]));
    expect(texts(page).join(" ")).not.toMatch(/stylus|Exclusive|decoration|16GB|512GB|Starlight/);
    expectVerbatim(document, page);
  });
  it("returns no lines when the page is not a product", () => {
    const document = loadPage("generic", "https://shop.example/");
    document.querySelector("script").remove();
    document.querySelectorAll("del,span").forEach((element) => element.remove());
    expect(readGeneric(document).lines).toEqual([]);
  });
});
