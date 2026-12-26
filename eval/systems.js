import { combine, readableLines, scoreCandidates } from "../src/lib/judge.js";
import { parseNeed } from "../src/lib/needs.js";
import { checkColour, checkMeasure, checkNumber, checkPrice, checkSpecAnswer } from "../src/lib/rules.js";
import { pickCandidates, rankLines } from "../src/lib/search.js";
import { keywords } from "../src/lib/text.js";

const RULES = { price: checkPrice, measure: checkMeasure, number: checkNumber, colour: checkColour };
const NEGATIVE = /\b(no|not|non|without|never|avoid)\b/i;

export function answerByKeyword(needText, lines) {
  const wanted = keywords(needText);
  const line = lines.find((item) => wanted.length && wanted.every((word) => keywords(item.text).includes(word)));
  if (!line) return "not_stated";
  return NEGATIVE.test(line.text) ? "no" : "yes";
}

export async function prepare(pair, page, engine) {
  const need = parseNeed(pair.need);
  const lines = readableLines(page.lines);
  const ruled = RULES[need.kind] ? RULES[need.kind](need, page.lines) : checkSpecAnswer(need, page.lines);
  if (ruled) return { gold: pair.answer, ruled: ruled.answer, keyword: ruled.answer };
  const [needVector] = await engine.embed([need.text]);
  const ranked = rankLines(needVector, await engine.embed(lines.map((line) => line.text)));
  const scoredAll = await scoreCandidates(need, lines, ranked, engine);
  const picked = new Set(pickCandidates(need.text, lines, ranked).map((item) => lines[item.index]));
  return {
    gold: pair.answer,
    keyword: answerByKeyword(need.text, lines),
    all: scoredAll,
    picked: scoredAll.filter((item) => picked.has(item.line)),
    inTopFive: pair.line ? ranked.slice(0, 5).some((item) => lines[item.index].text === pair.line) : null
  };
}

export function answerWithSearch(item, thresholds) {
  return item.ruled || combine(item.picked, thresholds).answer;
}

export function answerEveryLine(item, thresholds) {
  return item.ruled || combine(item.all, { ...thresholds, supportSim: -1, contradictSim: -1, opposite: -1 }).answer;
}
