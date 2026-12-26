import { normalise } from "./text.js";
import { findMeasurements } from "./units.js";

const MATERIAL_NAMES = "cotton|leather|wool|silk|linen|polyester|nylon|rubber|steel|wood|plastic|bamboo|glass|ceramic|copper|brass|aluminium|aluminum|denim|suede|mesh|foam|silicone|metal";
const MATERIAL_WORD = new RegExp(`\\b(${MATERIAL_NAMES})\\b`, "i");
const MATERIALS = new RegExp(`^((pure|real|genuine|faux|vegan|synthetic|organic|stainless|solid)\\s+)*(${MATERIAL_NAMES})$`, "i");
const DESCRIBING = /(proof|able|ible|resistant|repellent|free|less|weight|friendly|safe|vegan|vegetarian|organic|certified|compatible|portable|foldable|breathable|black|white|red|blue|green|grey|gray|brown|pink|yellow|beige|purple|orange|navy|small|large|wide|slim|unisex|mechanical|electric|automatic|manual|digital|magnetic|new|original|soft|quiet|silent)$/i;

const COLOURS = ["black", "white", "red", "blue", "green", "grey", "brown", "pink", "yellow", "beige", "purple", "orange", "navy", "silver", "gold", "maroon", "cream", "teal", "turquoise", "olive", "khaki", "burgundy", "lavender", "violet", "magenta", "charcoal", "tan", "peach", "multicolour"];

export function findColours(text) {
  const words = text.toLowerCase().replace(/gray/g, "grey").replace(/multi-?colou?r(ed)?/g, "multicolour").match(/[a-z]+/g) || [];
  return COLOURS.filter((colour) => words.includes(colour));
}

function parseColour(text) {
  const rest = text.toLowerCase().replace(/multi-?colou?r(ed)?/g, "multicolour").replace(/\b(in|colou?r(ed)?|is|a|the)\b|[:.]/g, " ").trim();
  const found = findColours(rest);
  return found.length === 1 && /^[a-z]+$/.test(rest) ? { kind: "colour", colour: found[0] } : null;
}

export function isMaterial(text) {
  return MATERIALS.test(text);
}

export function mentionsMaterial(text) {
  return MATERIAL_WORD.test(text);
}

export function splitNeeds(input) {
  const pieces = String(input).split(/[\n;]|(?<!\d),|,(?!\d{3}(?!\d))/);
  const seen = new Set();
  return pieces.map(normalise).filter((piece) => {
    const key = piece.toLowerCase();
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function readAmount(text) {
  const match = normalise(text).match(/(\d[\d,]*(?:\.\d+)?)\s*(k|lakh|lac)?\b/i);
  if (!match) return null;
  const scale = { k: 1000, lakh: 100000, lac: 100000 }[(match[2] || "").toLowerCase()] || 1;
  return Number(match[1].replace(/,/g, "")) * scale;
}

function readBounds(text) {
  const lower = text.toLowerCase();
  if (/\b(under|below|less than|max(imum)?|up ?to|within|at most|cheaper than|lighter than|not more than|no more than|budget)\b|<|or less/.test(lower)) return "max";
  if (/\b(over|above|more than|min(imum)?|at least|not less than)\b|>|\bor more\b|\d\s*\+|\d\s*\w+\+/.test(lower)) return "min";
  return "equal";
}

function isStrict(text) {
  return /\b(under|below|less than|cheaper than|lighter than|over|above|more than)\b|[<>](?!=)/i.test(text) && !/\b(not|no) (more|less) than\b/i.test(text);
}

function readRange(text) {
  const match = text.match(/(\d[\d,]*(?:\.\d+)?\s*(?:k\b)?)[^\d]*?(?:-|–|to|and)\s*(?:₹|rs\.?|inr)?\s*(\d[\d,]*(?:\.\d+)?\s*(?:k\b)?)/i);
  return match ? [readAmount(match[1]), readAmount(match[2])] : null;
}

function parsePrice(text) {
  const hasCurrency = /₹|\brs\.?\s*\d|\binr\b|\brupees?\b|\bprice\b|\bbudget\b/i.test(text);
  const bareLimit = /^(under|below|less than|max(imum)?|up ?to|within|at most|above|over)\s+\d[\d,.]*\s*(k|lakh|lac)?$/i.test(text);
  if (!hasCurrency && !bareLimit) return null;
  const range = readRange(text);
  if (range && range[0] < range[1]) return { kind: "price", low: range[0], high: range[1], strict: false };
  const amount = readAmount(text);
  if (amount === null) return null;
  const bound = readBounds(text);
  if (bound === "min") return { kind: "price", low: amount, high: Infinity, strict: isStrict(text) };
  return { kind: "price", low: 0, high: amount, strict: isStrict(text) };
}

function usualBound(family, context) {
  if (family === "time" && /warranty|guarantee|battery|backup|playtime|playback/i.test(context)) return "min";
  if (family === "weight" && /\blight/i.test(context)) return "max";
  return "equal";
}

function parseMeasure(text) {
  const [measure] = findMeasurements(text);
  if (!measure) return null;
  const context = text.replace(measure.raw, " ");
  const bound = readBounds(text);
  return {
    kind: "measure", family: measure.family, value: measure.value, bound: bound === "equal" ? usualBound(measure.family, context) : bound, strict: isStrict(text), context,
    about: /\b(about|around|approx\w*|roughly|nearly)\b/i.test(text), wholeInches: /^\d+\s*-?\s*(inch|inches|")/i.test(measure.raw)
  };
}

export function toSentence(text) {
  const lower = text.replace(/[.?!]+$/, "");
  const negative = lower.match(/^(?:no|without|not containing|does not have)\s+(.+)$/i);
  if (negative) return `This product does not have ${negative[1]}.`;
  if (/^(keeps|protects|lasts|gets|stays|charges|runs|holds|folds|connects|covers|is|has|comes|works|supports|includes|contains|fits|can|does)\b/i.test(lower)) return `This product ${lower}.`;
  if (/^with\s/i.test(lower)) return `This product has ${lower.slice(5)}.`;
  if (/^(for|not|made|suitable|compatible|free (of|from))\b/i.test(lower)) return `This product is ${lower}.`;
  if (MATERIALS.test(lower)) return `This product is ${lower}.`;
  if (DESCRIBING.test(lower) || /\w(ed|ing)$/i.test(lower)) return `This product is ${lower}.`;
  return `This product has ${lower}.`;
}

export function toOpposite(sentence) {
  if (/ does not have /.test(sentence)) return sentence.replace(" does not have ", " has ");
  if (/^This product does not /.test(sentence)) return sentence.replace(" does not ", " does ");
  if (/^This product is not /.test(sentence)) return sentence.replace(" is not ", " is ");
  if (/^This product is /.test(sentence)) return sentence.replace(" is ", " is not ");
  if (/^This product has /.test(sentence)) return sentence.replace(" has ", " does not have ");
  return sentence.replace(/^This product /, "It is false that this product ");
}

export function parseNeed(input) {
  const text = normalise(input);
  const parsed = parsePrice(text) || parseMeasure(text) || parseColour(text);
  if (parsed) return { text, ...parsed };
  if (/\d/.test(text)) return { text, kind: "number", context: text.replace(/\d[\d.,]*/g, " "), numbers: text.match(/\d+(?:\.\d+)?/g) };
  const sentence = toSentence(text);
  return { text, kind: "meaning", sentence, opposite: toOpposite(sentence) };
}
