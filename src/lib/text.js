const STOP_WORDS = new Set("a an the is are be of in on to and or with for this that it its no not without have has must should i need want product made from by at as very good".split(" "));

export function normalise(text) {
  return String(text).replace(/[\u200b-\u200f\u202a-\u202e\u2060\ufeff]/g, "").replace(/\s+/g, " ").trim();
}

export function stem(word) {
  if (word.length > 5 && word.endsWith("ing")) return word.slice(0, -3).replace(/(.)\1$/, "$1");
  if (word.length > 5 && word.endsWith("ed") && !word.endsWith("eed")) return word.slice(0, -2).replace(/(.)\1$/, "$1");
  if (word.length > 4 && word.endsWith("ies")) return `${word.slice(0, -3)}y`;
  if (word.length > 3 && word.endsWith("s") && !word.endsWith("ss")) return word.slice(0, -1);
  return word;
}

export function keywords(text) {
  const words = normalise(text).toLowerCase().match(/[\p{L}\p{N}]+/gu) || [];
  return [...new Set(words.filter((word) => !STOP_WORDS.has(word)).map(stem))];
}

export function sharesKeyword(needWords, lineWords) {
  return needWords.some((word) => word.length > 1 && lineWords.includes(word));
}

export function splitSentences(text) {
  const clean = normalise(text);
  if (clean.length <= 160) return clean ? [clean] : [];
  const pieces = clean.split(/(?<=[.!?;।])\s+(?=[^a-z])|\s+[•|]\s+/).map((piece) => piece.trim()).filter(Boolean);
  return pieces.flatMap(splitLongPiece);
}

function splitLongPiece(piece) {
  if (piece.length <= 320) return [piece];
  const words = piece.split(" ");
  const chunks = [""];
  for (const word of words) {
    const last = chunks.length - 1;
    if (chunks[last].length + word.length > 240) chunks.push(word);
    else chunks[last] = `${chunks[last]} ${word}`.trim();
  }
  return chunks;
}
