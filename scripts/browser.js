import { mkdir, mkdtemp, readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import puppeteer from "puppeteer-core";

export const root = resolve(fileURLToPath(import.meta.url), "../..");
const CHROME = process.env.CHROME_PATH || "C:/Program Files/Google/Chrome/Application/chrome.exe";

export async function servePages(folder) {
  const server = createServer(async (request, response) => {
    try {
      const name = new URL(request.url, "http://localhost").pathname.replace(/[^\w.-]/g, "");
      response.setHeader("content-type", "text/html; charset=utf-8");
      response.end(await readFile(join(folder, name)));
    } catch {
      response.statusCode = 404;
      response.end();
    }
  });
  await new Promise((ready) => server.listen(0, "127.0.0.1", ready));
  return { address: `http://127.0.0.1:${server.address().port}`, close: () => server.close() };
}

export async function openChrome({ headless = true, extension = resolve(root, "dist"), fresh = false } = {}) {
  const userDataDir = fresh ? await mkdtemp(join(tmpdir(), "cartverdict-")) : resolve(root, ".models/chrome-profile");
  await mkdir(userDataDir, { recursive: true });
  const browser = await puppeteer.launch({ executablePath: CHROME, headless, pipe: true, enableExtensions: [extension], userDataDir, protocolTimeout: 240000 });
  const worker = await browser.waitForTarget((target) => target.type() === "service_worker" && target.url().endsWith("background.js"), { timeout: 20000 });
  return { browser, extensionId: new URL(worker.url()).host, worker };
}
