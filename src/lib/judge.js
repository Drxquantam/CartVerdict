import { parseNeed } from "./needs.js";
import { checkColour, checkMeasure, checkNumber, checkPrice, checkSpecAnswer, isAboutAnotherPart, isWeakerClaim } from "./rules.js";
import { pickCandidates, rankLines } from "./search.js";
import defaults from "./thresholds.json" with { type: "json" };

const RULES = { price: checkPrice, measure: checkMeasure, number: checkNumber, colour: checkColour };

function strongest(items, key) {
  return items.reduce((best, item) => (!best || item[key] > best[key] ? item : best), null);
}

export function combine(scored, thresholds) {
  const supporting = scored.filter((item) => !item.weaker && !item.otherPart && item.sim >= thresholds.supportSim && item.support >= thresholds.support);
  const opposing = scored.filter((item) => !item.otherPart && item.sim >= thresholds.contradictSim && item.contradict >= thresholds.contradict && item.opposite >= thresholds.opposite);
  const yes = strongest(supporting, "support");
  const no = strongest(opposing, "contradict");
  const lead = yes && no ? yes.sim - no.sim : 0;
  if (lead >= thresholds.margin) return { answer: "yes", line: yes.line };
  if (lead <= -thresholds.margin) return { answer: "no", line: no.line };
  if (yes && no) return { answer: "unclear", line: yes.line, against: no.line };
  if (yes) return { answer: "yes", line: yes.line };
  if (no) return { answer: "no", line: no.line };
  const related = strongest(scored.filter((item) => item.sim >= thresholds.related), "sim");
  return { answer: "not_stated", line: related?.line || null, reason: related?.weaker ? "Water-resistant is weaker than waterproof" : undefined };
}

export async function scoreCandidates(need, lines, candidates, engine) {
  if (!candidates.length) return [];
  const forward = await engine.classify(candidates.map(({ index }) => [lines[index].text, need.sentence]));
  const scored = candidates.map(({ index, sim }, position) => ({
    line: lines[index], sim, ...forward[position], opposite: 0, weaker: isWeakerClaim(need.text, lines[index].text), otherPart: isAboutAnotherPart(need.text, lines[index])
  }));
  const doubtful = scored.filter((item) => item.contradict >= 0.4);
  if (doubtful.length) {
    const backward = await engine.classify(doubtful.map((item) => [item.line.text, need.opposite]));
    doubtful.forEach((item, position) => { item.opposite = backward[position].support; });
  }
  return scored;
}

export function readableLines(lines) {
  return lines.filter((line) => line.source !== "price" && !line.text.trim().endsWith("?"));
}

export async function judgePage({ lines, needs, engine, thresholds = defaults, onResult = () => {} }) {
  const parsed = needs.map(parseNeed);
  const results = new Array(parsed.length);
  const finish = (index, result) => {
    results[index] = { need: parsed[index].text, ...result };
    onResult(index, results[index]);
  };
  const waiting = [];
  parsed.forEach((need, index) => {
    const ruled = RULES[need.kind] ? RULES[need.kind](need, lines) : checkSpecAnswer(need, lines);
    if (ruled) finish(index, ruled);
    else waiting.push(index);
  });
  if (!waiting.length) return results;
  const readable = readableLines(lines);
  const lineVectors = await engine.embed(readable.map((line) => line.text));
  const needVectors = await engine.embed(waiting.map((index) => parsed[index].text));
  for (const [position, index] of waiting.entries()) {
    const candidates = pickCandidates(parsed[index].text, readable, rankLines(needVectors[position], lineVectors));
    finish(index, combine(await scoreCandidates(parsed[index], readable, candidates, engine), thresholds));
  }
  return results;
}
