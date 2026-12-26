import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import sharp from "sharp";
import { openChrome, root, servePages } from "./browser.js";

const WIDTH = 1280;
const HEIGHT = 800;
const PANEL = 380;
const folder = resolve(root, "store/images");
await mkdir(folder, { recursive: true });
const site = await servePages(resolve(root, "store"));
const { browser, extensionId, worker } = await openChrome();
const needs = ["waterproof", "vegan leather", "for running", "under ₹3,000"];
const wait = (milliseconds) => new Promise((ready) => setTimeout(ready, milliseconds));

try {
  const background = await worker.worker();
  await background.evaluate(() => chrome.storage.local.set({ needs: [], lists: [{ name: "Running shoes", needs: ["waterproof", "for running", "under ₹3,000"] }, { name: "Office bag", needs: ["vegan leather", "laptop sleeve", "under 1 kg"] }] }));
  const page = await browser.newPage();
  await page.setViewport({ width: WIDTH - PANEL, height: HEIGHT });
  await page.goto(`${site.address}/demo.html`);
  await page.bringToFront();
  await page.triggerExtensionAction((await browser.extensions()).get(extensionId));
  const panel = await (await browser.waitForTarget((target) => target.url().endsWith("/panel.html"))).asPage();
  await panel.setViewport({ width: PANEL, height: HEIGHT });

  const capture = async (scheme = "light") => {
    await panel.emulateMediaFeatures([{ name: "prefers-color-scheme", value: scheme }]);
    await wait(150);
    const [left, right] = [await page.screenshot(), await panel.screenshot()];
    return sharp({ create: { width: WIDTH, height: HEIGHT, channels: 3, background: "#dce1e9" } })
      .composite([{ input: Buffer.from(left), left: 0, top: 0 }, { input: await sharp(right).resize(PANEL - 1, HEIGHT, { fit: "cover", position: "left top" }).toBuffer(), left: WIDTH - PANEL + 1, top: 0 }]).png().toBuffer();
  };
  const frames = [[await capture(), 1400]];
  for (const need of needs) {
    await panel.type("#entry", need);
    await panel.keyboard.press("Enter");
    frames.push([await capture(), 550]);
  }
  await page.bringToFront();
  await page.triggerExtensionAction((await browser.extensions()).get(extensionId));
  await wait(120);
  frames.push([await capture(), 500]);
  await panel.waitForFunction(() => document.querySelector("#report-note").textContent.startsWith("Checked"), { timeout: 60000, polling: 100 });
  const report = await capture();
  frames.push([report, 2600]);
  await sharp(report).toFile(resolve(folder, "1-results.png"));
  await panel.evaluate(() => [...document.querySelectorAll("mark")].find((mark) => mark.textContent === "Not suitable for rain").closest("button").click());
  await wait(900);
  const marked = await capture();
  frames.push([marked, 3000]);
  await sharp(marked).toFile(resolve(folder, "2-highlight.png"));
  await panel.evaluate(() => document.querySelector("#lists-toggle").click());
  await sharp(await capture("dark")).toFile(resolve(folder, "3-saved-lists.png"));
  const small = await Promise.all(frames.map(([image]) => sharp(image).resize(960).png().toBuffer()));
  await sharp(small, { join: { animated: true } }).gif({ delay: frames.map(([, delay]) => delay), loop: 0 }).toFile(resolve(folder, "demo.gif"));
  await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="440" height="280"><rect width="440" height="280" fill="#14171f"/><rect x="42" y="150" width="292" height="44" rx="5" fill="#ffe45c"/><text x="42" y="112" font-family="Segoe UI" font-size="44" font-weight="700" fill="#fff">CartVerdict</text><text x="54" y="181" font-family="Segoe UI" font-size="25" font-weight="600" fill="#14171f">Not suitable for rain</text></svg>`)).png().toFile(resolve(folder, "promo-440x280.png"));
  console.log(`Saved images in ${folder}`);
} finally {
  await browser.close();
  site.close();
}
