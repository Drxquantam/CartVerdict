import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { openChrome, root } from "./browser.js";

const code = await readFile(resolve(root, "dist/page.js"), "utf8");
const { browser } = await openChrome({ headless: false });
try {
  for (const address of process.argv.slice(2)) {
    const page = await browser.newPage();
    await page.setBypassCSP(true);
    await page.goto(address, { waitUntil: "domcontentloaded", timeout: 30000 });
    await new Promise((ready) => setTimeout(ready, 3000));
    await page.evaluate(code);
    for (let round = 1; round <= 2; round += 1) {
      const started = Date.now();
      const result = await page.evaluate(() => globalThis.__cartVerdict.read());
      console.log(`${result.title} | read ${round}: ${result.lines.length} lines in ${Date.now() - started} ms`);
      if (round === 2 && result.lines.length) {
        const last = result.lines.filter((line) => line.source === "description").at(-1) || result.lines.at(-1);
        const shown = await page.evaluate((id) => globalThis.__cartVerdict.highlight(id), last.id);
        console.log(JSON.stringify(shown), last.text);
        console.log(result.lines.map((line) => line.text.slice(0, 60)).join(" / "));
      }
    }
    await page.close();
  }
} finally {
  await browser.close();
}
