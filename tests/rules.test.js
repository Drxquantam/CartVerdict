import { describe, expect, it } from "vitest";
import { parseNeed, splitNeeds, toSentence } from "../src/lib/needs.js";
import { checkColour, checkMeasure, checkNumber, checkPrice, checkSpecAnswer, isAboutAnotherPart, isWeakerClaim } from "../src/lib/rules.js";
import { makeLines } from "./helpers.js";

const price = (need, text) => checkPrice(parseNeed(need), makeLines(["price", text])).answer;
const measure = (need, ...lines) => checkMeasure(parseNeed(need), makeLines(...lines)).answer;

describe("reading needs", () => {
  it("splits on commas but keeps prices whole", () => expect(splitNeeds("waterproof, vegan leather, under ₹3,000, Waterproof")).toEqual(["waterproof", "vegan leather", "under ₹3,000"]));
  it.each([
    ["waterproof", "This product is waterproof."], ["for running", "This product is for running."], ["no logo", "This product does not have logo."],
    ["vegan leather", "This product is vegan leather."], ["keeps feet dry", "This product keeps feet dry."], ["adjustable strap", "This product has adjustable strap."]
  ])("turns %s into a sentence", (need, sentence) => expect(toSentence(need)).toBe(sentence));
});

describe("price rule", () => {
  it.each([
    ["under ₹3,000", "₹2,799", "yes"], ["under ₹3,000", "₹3,000", "no"], ["under ₹3,000", "₹3,499", "no"], ["max 3k", "₹3,000", "yes"], ["below 3000", "₹2,999.00", "yes"],
    ["₹1000-₹2000", "₹1,500", "yes"], ["₹1000 to ₹2000", "₹2,500", "no"], ["above ₹500", "₹400", "no"], ["under 1.5 lakh", "₹1,20,000", "yes"]
  ])("%s with %s is %s", (need, text, answer) => expect(price(need, text)).toBe(answer));
  it("is not stated without a price", () => expect(checkPrice(parseNeed("under ₹500"), makeLines("Blue")).answer).toBe("not_stated"));
});

describe("measurement rule", () => {
  it.each([
    ["8 GB RAM", [["RAM", "8 GB"]], "yes"], ["8 GB RAM", ["8 GB RAM | 128 GB storage"], "yes"], ["at least 8 GB RAM", ["6 GB RAM | 128 GB storage"], "no"],
    ["under 2 kg", [["Item Weight", "650 Grams"]], "yes"], ["under 500 g", [["Item Weight", "0.65 kg"]], "no"], ["at least 5000 mAh battery", [["Battery", "5000 mAh"]], "yes"],
    ["2 year warranty", ["1 year warranty on manufacturing defects"], "no"], ["2 year warranty", ["Battery lasts 10 hours"], "not_stated"], ["under 2 kg", ["Holds 5 kg of rice"], "not_stated"],
    ["2yr warranty", [["Warranty", "36 Months' Warranty"]], "yes"], ["3 year warranty", [["Warranty", "36 Months' Warranty"]], "yes"], ["2 year warranty", [["Warranty", "18 months"]], "no"],
    ["100% cotton", [["Fabric Type", "100% polyester"]], "no"], ["100% cotton", [["Fabric Type", "100% Cotton"]], "yes"], ["100% cotton", [["Lining Material", "100% polyester"]], "not_stated"],
    ["can be returned within 30 days", ["Eligible under our 30-day return policy"], "yes"], ["2 year warranty", [["Warranty", "12 Months"]], "no"], ["lightweight about 150g", [["Item Weight", "50 g"]], "yes"], ["about 150 g", [["Item Weight", "160 g"]], "yes"],
    ["less than 40kg", [["Weight", "40 KG"]], "no"], ["1TB", [["SSD Capacity", "1TB"]], "yes"], ["1TB", [["SSD Capacity", "512GB"]], "not_stated"], ["32GB ram", [["RAM", "24GB"], ["Maximum RAM", "32 GB"]], "no"],
    ["15inch", ["All 15-inch models feature a fast chip"], "yes"], ["15 inch", [["Display Size", "15.3 Inches"]], "yes"], ["15 inch", [["Display Size", "13.6 Inches"]], "not_stated"],
    ["200 hour battery", ["1 year warranty"], "not_stated"],
    ["750 ml", [["Capacity", "0.75 litre"]], "yes"]
  ])("%s", (need, lines, answer) => expect(measure(need, ...lines)).toBe(answer));
  it.each([
    ["IPX5", ["App control and IPX5 water resistance"], "yes"], ["IPX5", ["IPX55 rated"], "not_stated"], ["M4", [["Processor", "Apple M5"]], "not_stated"], ["M4", [["Processor", "Apple M4"]], "yes"],
    ["H 119 x W 108 x D 39", [["Dimensions (In Centimeters)", "H 119 x W 108 x D 39"]], "yes"]
  ])("finds the code %s in %j", (need, lines, answer) => expect(checkNumber(parseNeed(need), makeLines(...lines)).answer).toBe(answer));
  it("matches plain numbers but never says no", () => {
    expect(checkNumber(parseNeed("size 9"), makeLines(["Size", "9 UK/India"])).answer).toBe("yes");
    expect(checkNumber(parseNeed("size 8"), makeLines(["Size", "9 UK/India"])).answer).toBe("not_stated");
  });
});

describe("colour rule", () => {
  const colour = (need, ...lines) => checkColour(parseNeed(need), makeLines(...lines)).answer;
  it.each([
    ["black", [["Language", "English"], ["Color", "Black"]], "yes"], ["black colour", [["Colour", "Black, White"]], "yes"], ["black", [["Color", "White"]], "no"],
    ["black", [["Language", "English"]], "not_stated"], ["black", [["Colour", "Midnight"]], "not_stated"], ["black", [["Strap Color", "White"]], "not_stated"], ["grey", [["Color", "Gray"]], "yes"]
  ])("%s with %j is %s", (need, lines, answer) => expect(colour(need, ...lines)).toBe(answer));
  it("reads a colour from the title only as support", () => {
    const title = { id: 0, source: "title", text: "Running Shoes (Black, 6)" };
    expect(checkColour(parseNeed("black"), [title]).answer).toBe("yes");
    expect(checkColour(parseNeed("white"), [title]).answer).toBe("not_stated");
  });
  it("leaves longer needs to the model", () => expect(parseNeed("black leather strap").kind).toBe("meaning"));
});

describe("direct answers", () => {
  it("reads yes and no fields", () => {
    expect(checkSpecAnswer(parseNeed("waterproof"), makeLines(["Waterproof", "Yes"])).answer).toBe("yes");
    expect(checkSpecAnswer(parseNeed("waterproof"), makeLines(["Waterproof", "No"])).answer).toBe("no");
    expect(checkSpecAnswer(parseNeed("waterproof"), makeLines(["Colour", "Black"]))).toBe(null);
  });
  it.each([
    ["waterproof", ["Water resistance level", "Not Water Resistant"], "no"], ["does not get feet wet", ["Water resistance level", "Not Water Resistant"], "no"],
    ["waterproof", ["Water resistance level", "Waterproof"], "yes"], ["waterproof", ["Water resistance level", "Water Resistant"], "not_stated"],
    ["water resistant", ["Water resistance level", "Water Resistant"], "yes"], ["flat", ["Heel type", "Flat"], "yes"], ["hiking", ["Recommended Uses", "Walking, Hiking"], "yes"]
  ])("%s with %j is %s", (need, line, answer) => expect(checkSpecAnswer(parseNeed(need), makeLines(line)).answer).toBe(answer));
  it("does not match part of a value", () => {
    expect(checkSpecAnswer(parseNeed("flat"), makeLines(["Heel type", "Not Flat"]))).toBe(null);
    expect(checkSpecAnswer(parseNeed("flat heel"), makeLines(["Heel type", "Flat"])).answer).toBe("yes");
    expect(checkSpecAnswer(parseNeed("flat heel"), makeLines(["Heel type", "Block"]))).toBe(null);
    expect(checkSpecAnswer(parseNeed("rubber"), makeLines(["Sole material", "Rubber"]))).toBe(null);
  });
  it("does not judge the whole product by one part", () => {
    const [sole, upper] = makeLines(["Sole Material", "Rubber"], ["Upper Material", "Leather"]);
    expect(isAboutAnotherPart("vegan leather", sole)).toBe(true);
    expect(isAboutAnotherPart("vegan leather", upper)).toBe(false);
    const [brand, plain] = makeLines(["Brand", "HP"], ["Outer Material", "Flyknit"]);
    expect(isAboutAnotherPart("cotton", brand)).toBe(true);
    expect(isAboutAnotherPart("cotton", plain)).toBe(false);
    expect(isAboutAnotherPart("waterproof", sole)).toBe(false);
  });
  it("treats water-resistant as weaker than waterproof", () => {
    expect(isWeakerClaim("waterproof", "Water-resistant upper")).toBe(true);
    expect(isWeakerClaim("water resistant", "Water-resistant upper")).toBe(false);
  });
});
