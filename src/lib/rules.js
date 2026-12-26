import { keywords, sharesKeyword, normalise } from "./text.js";
import { findMeasurements } from "./units.js";
import { findColours, isMaterial, mentionsMaterial, readAmount } from "./needs.js";

const LIMIT_WORDS = new Set(keywords("under below less than max maximum up upto within most over above more min minimum least exactly about around or"));
const DEFAULT_CONTEXT = { weight: "weight weigh", battery: "battery", camera: "camera", frequency: "refresh", voltage: "voltage", power: "power wattage", volume: "capacity volume" };

function verdict(answer, line, reason) {
  return { answer, line, reason };
}

function contextWords(text) {
  return keywords(text).filter((word) => !LIMIT_WORDS.has(word));
}

export function checkPrice(need, lines) {
  const line = lines.find((item) => item.source === "price");
  if (!line) return verdict("not_stated", null, "No price found on this page");
  const amount = readAmount(line.text);
  if (amount === null) return verdict("not_stated", line, "The price could not be read");
  const lowOk = need.strict && need.low > 0 ? amount > need.low : amount >= need.low;
  const highOk = need.strict && need.high !== Infinity ? amount < need.high : amount <= need.high;
  return verdict(lowOk && highOk ? "yes" : "no", line);
}

function closestTo(words, text, measurements) {
  if (!words.length || measurements.length < 2) return measurements;
  const lower = text.toLowerCase();
  const spots = words.map((word) => lower.indexOf(word)).filter((spot) => spot >= 0);
  if (!spots.length) return measurements;
  const distance = (item) => Math.min(...spots.map((spot) => (spot >= item.index ? spot - (item.index + item.raw.length) : item.index - spot)));
  const best = Math.min(...measurements.map(distance));
  return measurements.filter((item) => distance(item) === best);
}

function satisfies(need, value) {
  if (need.wholeInches && need.bound === "equal" && Math.floor(value / 25.4 + 1e-6) === Math.round(need.value / 25.4)) return true;
  const tolerance = Math.max(need.value * (need.about ? 0.15 : 0.001), 1e-9);
  if (need.bound === "max") return need.strict ? value < need.value - tolerance : value <= need.value + tolerance;
  if (need.bound === "min") return need.strict ? value > need.value + tolerance : value >= need.value - tolerance;
  return Math.abs(value - need.value) <= tolerance;
}

const POSSIBLE_ONLY = /\b(max(imum)?|expandable|upgrad\w*|configurable|up ?to)\b/i;

function checkPureMaterial(need, lines) {
  if (need.family !== "percent" || need.value !== 100 || !isMaterial(need.context.trim())) return null;
  const rows = lines.filter((line) => line.label && MATERIAL_LABEL.test(line.label) && !PART_LABEL.test(line.label) && /\b100\s?%/.test(line.value) && mentionsMaterial(line.value));
  const material = need.context.trim().toLowerCase().split(" ").at(-1);
  return rows.length && rows.every((line) => !line.value.toLowerCase().includes(material)) ? verdict("no", rows[0]) : null;
}

export function checkMeasure(need, lines) {
  const pure = checkPureMaterial(need, lines);
  if (pure) return pure;
  const stated = contextWords(need.context);
  const usual = keywords(DEFAULT_CONTEXT[need.family] || "");
  const related = lines
    .filter((line) => line.source !== "price" && !(need.family === "storage" && need.bound !== "max" && POSSIBLE_ONLY.test(line.text)))
    .map((line) => ({ line, found: findMeasurements(line.text).filter((item) => item.family === need.family) }))
    .filter(({ found }) => found.length);
  const statedFound = related.some(({ line }) => sharesKeyword(stated, keywords(line.text)));
  const words = statedFound ? stated : usual;
  if (!stated.length && !usual.length && need.bound === "equal") {
    const same = related.find(({ found }) => found.some((item) => satisfies(need, item.value)));
    return verdict(same ? "yes" : "not_stated", (same || related[0])?.line || null);
  }
  const matching = related.filter(({ line }) => words.length && words.every((word) => keywords(line.text).includes(word)));
  const loose = matching.length ? matching : related.filter(({ line }) => sharesKeyword(words, keywords(line.text)));
  const judged = loose.map(({ line, found }) => ({ line, met: closestTo(words, line.text, found).some((item) => satisfies(need, item.value)) }));
  const yes = judged.find((item) => item.met);
  const no = judged.find((item) => !item.met);
  if (yes && no && judged[0] === no && need.bound !== "equal") return { answer: "unclear", line: yes.line, against: no.line };
  if (yes) return verdict("yes", yes.line);
  if (no) return verdict("no", no.line);
  return verdict("not_stated", null);
}

function squash(text) {
  return normalise(text).toLowerCase().replace(/\s+/g, "").replace(/×/g, "x");
}

function findCode(need, lines) {
  const codes = need.text.toLowerCase().match(/\b[a-z]+-?\d+[a-z0-9]*\b/g) || [];
  if (!codes.length) return null;
  const others = contextWords(need.text).filter((word) => !codes.includes(word));
  return lines.find((line) => codes.every((code) => new RegExp(`(?<![a-z0-9])${code}(?![a-z0-9])`, "i").test(line.text)) && others.every((word) => keywords(line.text).includes(word)));
}

export function checkNumber(need, lines) {
  const written = need.numbers.length >= 2 && lines.find((line) => line.source !== "price" && squash(line.text).includes(squash(need.text)));
  const direct = written || findCode(need, lines);
  if (direct) return verdict("yes", direct);
  const words = contextWords(need.context);
  const related = lines.filter((line) => line.source !== "price" && sharesKeyword(words, keywords(line.text)));
  const hasAll = (line) => need.numbers.every((number) => new RegExp(`(?<![\\d.])${number.replace(".", "\\.")}(?![\\d.]*\\d)`).test(line.text));
  const exact = related.find((line) => hasAll(line) && words.every((word) => keywords(line.text).includes(word)));
  return exact ? verdict("yes", exact) : verdict("not_stated", related[0] || null);
}

const COLOUR_LABEL = /^(brand |product |item |body |frame |primary |main )?colou?r( name)?$/i;

export function checkColour(need, lines) {
  const stated = lines.filter((line) => line.label && COLOUR_LABEL.test(line.label)).map((line) => ({ line, colours: findColours(line.value) }));
  const match = stated.find((item) => item.colours.includes(need.colour));
  if (match) return verdict("yes", match.line);
  const other = stated.find((item) => item.colours.length);
  if (other && stated.every((item) => item.colours.length)) return verdict("no", other.line);
  if (stated.length) return verdict("not_stated", stated[0].line);
  const title = lines.find((line) => line.source === "title" && findColours(line.text).includes(need.colour));
  if (title) return verdict("yes", title);
  return verdict("not_stated", lines.find((line) => findColours(line.text).includes(need.colour)) || null);
}

const WATER_NEED = /\b(water|rain)[\s-]?(proof|resist\w*|repel\w*)|\b(feet|foot|socks?|contents?)\b.*\b(wet|dry)\b|\b(in|for|from) (the )?(rain|monsoon)\b/i;
const FULL_WATER_NEED = /\b(water|rain)[\s-]?proof/i;
const WATER_LABEL = /^(is )?water[\s-]?(proof|resist\w*)( level| rating)?$/i;

function checkWater(needText, lines) {
  if (!WATER_NEED.test(needText)) return null;
  const line = lines.find((item) => item.label && WATER_LABEL.test(item.label));
  if (!line) return null;
  const value = line.value.toLowerCase();
  if (/^(no|not|none|non)\b/.test(value)) return verdict("no", line);
  if (/water\s?-?proof/.test(value)) return verdict("yes", line);
  if (/resist|repel/.test(value)) return FULL_WATER_NEED.test(needText) ? verdict("not_stated", line, "Water-resistant is weaker than waterproof") : verdict("yes", line);
  return null;
}

function checkExactValue(need, wanted, lines) {
  const sameWords = (piece) => {
    const words = keywords(piece);
    return words.length === wanted.length && wanted.every((word) => words.includes(word));
  };
  const splitAcross = (item, piece) => {
    const value = keywords(piece);
    const label = keywords(item.label);
    return value.length > 0 && value.every((word) => wanted.includes(word)) && wanted.every((word) => value.includes(word) || label.includes(word));
  };
  const line = lines.find((item) => item.label && !isAboutAnotherPart(need.text, item) && !/\b(no|not|non|without)\b/i.test(item.value) && item.value.split(/[,&/;]|\band\b/i).some((piece) => sameWords(piece) || splitAcross(item, piece)));
  return line ? verdict("yes", line) : null;
}

export function checkSpecAnswer(need, lines) {
  const wanted = keywords(need.text);
  if (!wanted.length || /^(no|not|without)\b/i.test(need.text)) return null;
  const water = checkWater(need.text, lines);
  if (water) return water;
  for (const line of lines) {
    if (!line.label) continue;
    const label = keywords(line.label);
    const sameTopic = label.length === wanted.length && wanted.every((word) => label.includes(word));
    if (!sameTopic) continue;
    const value = normalise(line.value).toLowerCase();
    if (/^(yes|true|included|available)\b/.test(value)) return verdict("yes", line);
    if (/^(no|false|none|not included|not available)\b/.test(value)) return verdict("no", line);
  }
  return checkExactValue(need, wanted, lines);
}

const WEAKER_CLAIMS = [{ need: /water\s?-?proof/i, weaker: /water[\s-]?(resist|repel)|splash/i, full: /water\s?-?proof/i }];

export function isWeakerClaim(needText, lineText) {
  return WEAKER_CLAIMS.some(({ need, weaker, full }) => need.test(needText) && weaker.test(lineText) && !full.test(lineText));
}

const MATERIAL_LABEL = /\b(material|fabric|upper|composition|made of)\b/i;
const PART_LABEL = /\b(sole|insole|outsole|midsole|lining|inner|strap|handle|lid|closure|buckle|zip|zipper|filling|packaging|lace|laces|blade|cap)\b/i;

export function isAboutAnotherPart(needText, line) {
  if (!line.label || !isMaterial(needText)) return false;
  return PART_LABEL.test(line.label) || !(MATERIAL_LABEL.test(line.label) || mentionsMaterial(line.value));
}
