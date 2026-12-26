import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { openChrome, root, servePages } from "./browser.js";

const shots = resolve(root, ".shots");
const headless = !process.argv.includes("--show");
await mkdir(shots, { recursive: true });
const pages = await servePages(resolve(root, "tests/pages"));
const { browser, extensionId, worker } = await openChrome({ headless, fresh: process.argv.includes("--fresh") });
const problems = [];

async function openPanel(page) {
  const extension = (await browser.extensions()).get(extensionId);
  await page.bringToFront();
  await page.triggerExtensionAction(extension);
  const target = await browser.waitForTarget((item) => item.url().endsWith("/panel.html"), { timeout: 15000 });
  return target.asPage();
}

async function readResults(panel, timeout = 180000) {
  await panel.waitForFunction(() => document.querySelector("#report-note").textContent.startsWith("Checked") || !document.querySelector("#problem").hidden, { timeout, polling: 200 });
  return panel.evaluate(() => ({
    problem: document.querySelector("#problem").hidden ? "" : document.querySelector("#problem-title").textContent,
    summary: document.querySelector("#summary").textContent,
    note: document.querySelector("#report-note").textContent,
    rows: [...document.querySelectorAll("#results li")].map((row) => [row.querySelector("strong").textContent, row.dataset.answer, row.querySelector("mark")?.textContent || ""])
  }));
}

try {
  const background = await worker.worker();
  await background.evaluate(() => chrome.storage.local.set({ lists: [], needs: ["waterproof", "vegan leather", "for running", "under ₹3,000"] }));
  const page = await browser.newPage();
  await page.goto(`${pages.address}/amazon.html`);
  const started = Date.now();
  const panel = await openPanel(page);
  panel.on("pageerror", (error) => problems.push(String(error)));
  panel.on("console", (message) => message.type() === "error" && problems.push(message.text()));
  const first = await readResults(panel);
  console.log(`first check: ${((Date.now() - started) / 1000).toFixed(1)} s`, JSON.stringify(first));
  await panel.screenshot({ path: resolve(shots, "panel.png") });
  assert.deepEqual(first.rows.map((row) => row[1]), ["no", "not_stated", "yes", "yes"]);
  assert.equal(first.rows[0][2], "Not suitable for rain");

  await panel.evaluate(() => [...document.querySelectorAll("mark")].find((mark) => mark.textContent === "Not suitable for rain").closest("button").click());
  await page.waitForSelector(".cartverdict-focus", { timeout: 5000 });
  assert.match(await page.$eval(".cartverdict-focus", (element) => element.textContent), /Not suitable for rain/);
  assert.equal(await page.evaluate(() => CSS.highlights.has("cartverdict")), true);

  await panel.setViewport({ width: 340, height: 420 });
  const sideways = await panel.evaluate(() => {
    document.querySelector("#product").textContent = "A very long product title that keeps going ".repeat(8);
    return document.documentElement.scrollWidth - document.documentElement.clientWidth;
  });
  assert.equal(sideways, 0);
  const jump = await panel.evaluate(async () => {
    const wait = () => new Promise((resolve) => setTimeout(resolve, 100));
    const entry = document.querySelector("#entry");
    for (const need of ["cotton", "leather strap", "two pockets", "made in India", "blue", "washable"]) {
      entry.value = need;
      entry.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
    }
    await wait();
    const places = [document.scrollingElement, ...document.querySelectorAll("*")].filter((item) => item.scrollHeight > item.clientHeight + 5 && /auto|scroll/.test(getComputedStyle(item).overflowY + (item === document.scrollingElement ? "auto" : "")));
    places.forEach((item) => { item.scrollTop = 200; });
    await wait();
    const before = places.map((item) => item.scrollTop);
    const buttons = document.querySelectorAll("#chips button");
    buttons[1].focus({ preventScroll: true });
    buttons[1].click();
    await wait();
    return { before, after: places.map((item) => item.scrollTop), furthest: places.map((item) => item.scrollHeight - item.clientHeight) };
  });
  console.log("scroll before and after removing a need:", JSON.stringify(jump));
  assert.ok(jump.before.some((top) => top > 0));
  jump.after.forEach((top, index) => assert.ok(Math.abs(top - Math.min(jump.before[index], jump.furthest[index])) <= 1));
  await panel.setViewport(null);

  const offscreen = browser.targets().find((target) => target.url().endsWith("/offscreen.html"));
  console.log("threads allowed:", await (await offscreen.asPage()).evaluate(() => self.crossOriginIsolated));

  await panel.evaluate(() => {
    document.querySelectorAll("#chips button").forEach(() => document.querySelector("#chips button").click());
    const entry = document.querySelector("#entry");
    for (const need of ["waterproof", "vegan leather", "for running", "under ₹3,000"]) {
      entry.value = need;
      entry.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
    }
  });
  await page.goto(`${pages.address}/generic.html`);
  await panel.evaluate(() => { document.querySelector("#report-note").textContent = ""; });
  await openPanel(page);
  const second = await readResults(panel, 60000);
  console.log("second page:", JSON.stringify(second));
  assert.equal(second.problem, "");
  assert.equal(second.rows[3][1], "yes");
  assert.deepEqual(problems, []);
  console.log("Browser test passed");
} finally {
  await browser.close();
  pages.close();
}
