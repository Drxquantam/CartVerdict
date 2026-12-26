const UNITS = [
  ["weight", 1, "g|gm|gms|gram|grams"],
  ["weight", 1000, "kg|kgs|kilogram|kilograms|kilo"],
  ["storage", 1, "mb"],
  ["storage", 1024, "gb"],
  ["storage", 1048576, "tb"],
  ["battery", 1, "mah"],
  ["length", 1, "mm|millimeter|millimeters|millimetre|millimetres"],
  ["length", 10, "cm|cms|centimeter|centimeters|centimetre|centimetres"],
  ["length", 25.4, "inch|inches|\""],
  ["length", 1000, "m|meter|meters|metre|metres"],
  ["power", 1, "w|watt|watts"],
  ["power", 1000, "kw"],
  ["volume", 1, "ml|millilitre|millilitres|milliliter|milliliters"],
  ["volume", 1000, "l|ltr|litre|litres|liter|liters"],
  ["frequency", 1, "hz"],
  ["camera", 1, "mp|megapixel|megapixels"],
  ["voltage", 1, "v|volt|volts"],
  ["percent", 1, "%|percent"],
  ["time", 1, "hour|hours|hr|hrs"],
  ["time", 24, "day|days"],
  ["time", 730, "month|months"],
  ["time", 8760, "year|years|yr|yrs"]
];

const LOOKUP = UNITS.map(([family, scale, names]) => ({ family, scale, pattern: new RegExp(`^(?:${names})$`, "i") }));
const ALL_NAMES = UNITS.map(([, , names]) => names).join("|").split("|").sort((a, b) => b.length - a.length).join("|");
const MEASURE = new RegExp(`(\\d[\\d,]*(?:\\.\\d+)?)\\s*-?\\s*(${ALL_NAMES})(?![\\p{L}\\d])`, "giu");

export function findMeasurements(text) {
  const found = [];
  for (const match of String(text).matchAll(MEASURE)) {
    const unit = LOOKUP.find(({ pattern }) => pattern.test(match[2]));
    if (!unit) continue;
    found.push({ raw: match[0], index: match.index, family: unit.family, value: Number(match[1].replace(/,/g, "")) * unit.scale });
  }
  return found;
}
