import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "vite";
import { drawIcons } from "./icons.js";

const root = resolve(fileURLToPath(import.meta.url), "../..");
const outDir = resolve(root, "dist");
const runtime = resolve(root, "node_modules/onnxruntime-web/dist");
const forLabelling = process.argv.includes("--eval");
const define = { __EVAL__: JSON.stringify(forLabelling) };

const removeCdnLinks = {
  name: "remove-cdn-links",
  renderChunk: (code) => code.replace(/https:\/\/cdn\.jsdelivr\.net\/npm\//g, "/unused/")
};

await rm(outDir, { recursive: true, force: true });
await mkdir(resolve(root, "public/icons"), { recursive: true });
await drawIcons(resolve(root, "public/icons"));
await build({
  root,
  configFile: false,
  define,
  logLevel: "warn",
  plugins: [removeCdnLinks],
  resolve: { alias: [{ find: /^onnxruntime-web(\/webgpu)?$/, replacement: resolve(runtime, "ort.wasm.min.mjs") }] },
  build: {
    outDir,
    emptyOutDir: false,
    target: "chrome116",
    modulePreload: false,
    chunkSizeWarningLimit: 4000,
    rollupOptions: {
      input: { panel: resolve(root, "panel.html"), offscreen: resolve(root, "offscreen.html"), background: resolve(root, "src/background.js") },
      output: { entryFileNames: "[name].js", chunkFileNames: "chunks/[name].js", assetFileNames: "assets/[name][extname]" }
    }
  }
});
await build({
  root,
  configFile: false,
  logLevel: "warn",
  publicDir: false,
  build: { outDir, emptyOutDir: false, target: "chrome116", lib: { entry: resolve(root, "src/page.js"), formats: ["iife"], name: "cartVerdictPage", fileName: () => "page.js" } }
});
await mkdir(resolve(outDir, "ort"), { recursive: true });
await Promise.all(["ort-wasm-simd-threaded.mjs", "ort-wasm-simd-threaded.wasm"].map((file) => cp(resolve(runtime, file), resolve(outDir, "ort", file))));
if (forLabelling) {
  const manifest = JSON.parse(await readFile(resolve(outDir, "manifest.json"), "utf8"));
  manifest.name = "CartVerdict (labelling)";
  delete manifest.optional_host_permissions;
  manifest.host_permissions = ["https://*/*"];
  await writeFile(resolve(outDir, "manifest.json"), JSON.stringify(manifest, null, 2));
}
console.log(`Built ${outDir}`);
