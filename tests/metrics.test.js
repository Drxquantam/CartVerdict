import { describe, expect, it } from "vitest";
import { measure, splitByProduct } from "../eval/metrics.js";

it("computes precision, recall and macro F1", () => {
  const result = measure(["yes", "yes", "no", "not_stated"], ["yes", "no", "no", "unclear"]);
  expect(result.perClass.yes).toEqual({ precision: 1, recall: 0.5, f1: 0.667, count: 2 });
  expect(result.perClass.no).toEqual({ precision: 0.5, recall: 1, f1: 0.667, count: 1 });
  expect(result.macroF1).toBe(0.445);
  expect(result.unclear).toBe(1);
});

it("splits by product without sharing any product", () => {
  const pairs = Array.from({ length: 120 }, (unused, index) => ({ product: `p${index % 30}`, need: String(index) }));
  const { tuning, test } = splitByProduct(pairs);
  expect([tuning.length, test.length]).toEqual([40, 80]);
  const seen = new Set(tuning.map((pair) => pair.product));
  expect(test.some((pair) => seen.has(pair.product))).toBe(false);
});

describe("products used while building", () => {
  it("never reach the test part", () => {
    const pairs = Array.from({ length: 60 }, (_, index) => ({ product: `p${index % 15}` }));
    const { tuning, test } = splitByProduct(pairs, 20, ["p3", "p8"]);
    expect(tuning).toHaveLength(20);
    expect(test.some((pair) => ["p3", "p8"].includes(pair.product))).toBe(false);
    expect(tuning.filter((pair) => pair.product === "p3")).toHaveLength(4);
  });
});
