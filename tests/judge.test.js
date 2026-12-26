import { describe, expect, it } from "vitest";
import { combine, judgePage } from "../src/lib/judge.js";
import { pickCandidates } from "../src/lib/search.js";
import { summarise } from "../src/lib/messages.js";
import thresholds from "../src/lib/thresholds.json" with { type: "json" };
import { makeLines } from "./helpers.js";

const item = (text, values) => ({ line: { text }, sim: 0.6, support: 0, contradict: 0, opposite: 0, weaker: false, ...values });
const answer = (...items) => combine(items, thresholds).answer;

describe("combining scores", () => {
  it("covers all four answers", () => {
    expect(answer(item("a", { support: 0.9 }))).toBe("yes");
    expect(answer(item("a", { contradict: 0.9, opposite: 0.9 }))).toBe("no");
    expect(answer(item("a", { support: 0.9 }), item("b", { contradict: 0.9, opposite: 0.9 }))).toBe("unclear");
    expect(answer(item("a", {}))).toBe("not_stated");
  });
  it("ignores contradictions from unrelated lines", () => {
    expect(answer(item("a", { contradict: 0.98, opposite: 0.9, sim: 0.09 }))).toBe("not_stated");
    expect(answer(item("a", { contradict: 0.98, opposite: 0.05 }))).toBe("not_stated");
  });
  it("trusts the clearly more relevant line when two disagree", () => {
    expect(answer(item("a", { support: 0.9, sim: 0.5 }), item("b", { contradict: 0.95, opposite: 0.9, sim: 0.24 }))).toBe("yes");
    expect(answer(item("a", { support: 0.9, sim: 0.24 }), item("b", { contradict: 0.95, opposite: 0.9, sim: 0.5 }))).toBe("no");
  });
  it("keeps the closest line when unsure", () => expect(combine([item("near", { sim: 0.5 }), item("far", { sim: 0.3 })], thresholds).line.text).toBe("near"));
});

describe("candidates", () => {
  it("adds keyword lines outside the top 5", () => {
    const lines = makeLines("a1", "a2", "a3", "a4", "a5", "waterproof coat");
    const ranked = lines.map((line, index) => ({ index, sim: 1 - index / 10 }));
    expect(pickCandidates("waterproof", lines, ranked).map((entry) => entry.index)).toEqual([0, 1, 2, 3, 4, 5]);
  });
});

describe("judging a page", () => {
  it("answers from rules without touching the model", async () => {
    const engine = { embed: () => { throw new Error("used"); }, classify: () => { throw new Error("used"); } };
    const lines = makeLines(["price", "₹2,799"], ["Waterproof", "No"]);
    const results = await judgePage({ lines, needs: ["under ₹3,000", "waterproof"], engine });
    expect(results.map((result) => result.answer)).toEqual(["yes", "no"]);
    results.forEach((result) => expect(lines).toContain(result.line));
  });
});

describe("summary", () => {
  it("leads with mismatches", () => {
    expect(summarise([{ answer: "yes" }, { answer: "no" }])).toBe("1 of 2 doesn't match");
    expect(summarise([{ answer: "yes" }, { answer: "not_stated" }])).toBe("Nothing against it, 1 to check before buying");
  });
});
