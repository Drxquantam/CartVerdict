import { writeFile, mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { openChrome, root } from "./browser.js";

const [needs, ...addresses] = process.argv.slice(2);
if (!addresses.length) throw new Error('Usage: node scripts/try-live.js "waterproof, under 3000" <product url>');
const { browser, extensionId, worker } = await openChrome({ headless: false });
const folder = resolve(root, ".shots");
await mkdir(folder, { recursive: true });
try {
  const background = await worker.worker();
  await background.evaluate((list) => chrome.storage.local.set({ needs: list }), needs.split(/,\s+/));
  for (const [index, address] of addresses.entries()) {
    const page = await browser.newPage();
    await page.goto(address, { waitUntil: "domcontentloaded", timeout: 40000 });
    await new Promise((ready) => setTimeout(ready, 4000));
    await page.triggerExtensionAction((await browser.extensions()).get(extensionId));
    const panel = await (await browser.waitForTarget((target) => target.url().endsWith("/panel.html"))).asPage();
    await panel.waitForFunction((title) => (document.querySelector("#report-note").textContent.startsWith("Checked") && document.querySelector("#product").textContent !== title) || !document.querySelector("#problem").hidden, { timeout: 25000, polling: 200 }, globalThis.lastTitle || "").catch(async (error) => {
      console.log(await panel.$eval("main", (element) => element.innerText), await page.evaluate(() => [document.readyState, document.title, Boolean(document.querySelector("h1"))]));
      await page.screenshot({ path: resolve(folder, "live-failed.png") });
      throw error;
    });
    globalThis.lastTitle = await panel.$eval("#product", (element) => element.textContent);
    console.log(await panel.$eval("main", (element) => element.innerText));
    const lines = await page.evaluate(() => 0).then(() => background.evaluate(async () => {
      const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
      const [answer] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: () => globalThis.__cartVerdict.read() });
      return answer.result.lines;
    }));
    console.log(lines.map((line) => `${line.source}: ${line.text}`).join("\n"));
    await panel.screenshot({ path: resolve(folder, `live-${index}.png`) });
    const quote = await panel.$(".quote:not(.faint)");
    await quote?.evaluate((element) => element.click());
    await new Promise((ready) => setTimeout(ready, 1500));
    await page.screenshot({ path: resolve(folder, `live-page-${index}.png`) });
  }
} finally {
  await browser.close();
}
