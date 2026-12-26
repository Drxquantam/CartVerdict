import { writeFileSync } from "node:fs";
import { cpus } from "node:os";
import { resolve } from "node:path";
import { openChrome } from "../scripts/browser.js";
import { folder, loadPages, loadPairs } from "./data.js";

const LIMIT = 12;
const pairs = Object.groupBy(loadPairs(), (pair) => pair.product);
const pages = [...loadPages()].filter(([key]) => pairs[key]).slice(0, LIMIT);
if (!pages.length) throw new Error("No labelled pages to time");
const { browser, extensionId } = await openChrome();
try {
  const tab = await browser.newPage();
  await tab.goto(`chrome-extension://${extensionId}/panel.html`);
  const judge = (lines, needs) => tab.evaluate(async (pageLines, pageNeeds) => {
    if (!(await chrome.offscreen.hasDocument())) await chrome.offscreen.createDocument({ url: "offscreen.html", reasons: ["WORKERS"], justification: "Timing" });
    const runId = crypto.randomUUID();
    const finished = new Promise((ready, stop) => chrome.runtime.onMessage.addListener(function listen(message) {
      if (message.runId !== runId || !["done", "failed"].includes(message.type)) return;
      chrome.runtime.onMessage.removeListener(listen);
      if (message.type === "done") ready(message.milliseconds);
      else stop(new Error(message.detail));
    }));
    let reply = null;
    while (!reply?.ok) {
      reply = await chrome.runtime.sendMessage({ target: "offscreen", type: "judge", runId, lines: pageLines, needs: pageNeeds }).catch(() => null);
      if (!reply?.ok) await new Promise((ready) => setTimeout(ready, 100));
    }
    return finished;
  }, lines, needs);
  await judge([{ id: 0, source: "bullet", text: "Warm up line" }], ["waterproof"]);
  const times = [];
  for (const [key, page] of pages) times.push(await judge(page.lines, pairs[key].map((pair) => pair.need)));
  const sorted = [...times].sort((a, b) => a - b);
  const middle = (sorted[Math.floor((sorted.length - 1) / 2)] + sorted[Math.ceil((sorted.length - 1) / 2)]) / 2;
  const result = { pages: times.length, medianSeconds: Math.round(middle / 10) / 100, slowestSeconds: Math.round(sorted.at(-1) / 10) / 100, processor: cpus()[0].model };
  writeFileSync(resolve(folder, "timing.json"), `${JSON.stringify(result, null, 2)}\n`);
  console.log(result);
} finally {
  await browser.close();
}
