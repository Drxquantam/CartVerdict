import { keywords, sharesKeyword } from "./text.js";

export function similarity(left, right) {
  let total = 0;
  for (let index = 0; index < left.length; index += 1) total += left[index] * right[index];
  return total;
}

export function rankLines(needVector, lineVectors) {
  return lineVectors.map((vector, index) => ({ index, sim: similarity(needVector, vector) })).sort((a, b) => b.sim - a.sim);
}

export function pickCandidates(needText, lines, ranked, limit = 5, keywordLimit = 5) {
  const needWords = keywords(needText);
  const closest = ranked.slice(0, limit);
  const chosen = new Set(closest.map((item) => item.index));
  const exact = ranked.filter((item) => !chosen.has(item.index) && sharesKeyword(needWords, keywords(lines[item.index].text)));
  return [...closest, ...exact.slice(0, keywordLimit)];
}
