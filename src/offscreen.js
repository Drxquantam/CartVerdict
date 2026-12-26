import { env } from "@huggingface/transformers";
import { createEngine } from "./lib/engine.js";
import { judgePage } from "./lib/judge.js";

const IDLE_LIMIT = 5 * 60 * 1000;

env.allowLocalModels = false;
env.useWasmCache = false;
env.backends.onnx.wasm.wasmPaths = chrome.runtime.getURL("ort/");
env.backends.onnx.wasm.numThreads = self.crossOriginIsolated ? Math.min(4, Math.max(1, Math.floor(navigator.hardwareConcurrency / 2))) : 1;

let engine = null;
let idleTimer = null;
let queue = Promise.resolve();
const downloads = new Map();

function tell(message) {
  chrome.runtime.sendMessage({ target: "panel", ...message }).catch(() => {});
}

function reportProgress(event) {
  if (event.status !== "progress" || !event.file.endsWith(".onnx")) return;
  downloads.set(`${event.name}/${event.file}`, { loaded: event.loaded, total: event.total });
  const files = [...downloads.values()];
  if (files.length < 2) return;
  tell({ type: "progress", loaded: files.reduce((sum, file) => sum + file.loaded, 0), total: files.reduce((sum, file) => sum + file.total, 0) });
}

function getEngine() {
  engine ??= createEngine({ onProgress: reportProgress }).catch((error) => {
    engine = null;
    downloads.clear();
    throw Object.assign(error, { stage: "load" });
  });
  return engine;
}

function restIdle() {
  clearTimeout(idleTimer);
  idleTimer = setTimeout(() => window.close(), IDLE_LIMIT);
}

async function run({ runId, lines, needs }) {
  clearTimeout(idleTimer);
  try {
    const ready = await getEngine();
    tell({ type: "ready", runId });
    const started = performance.now();
    await judgePage({ lines, needs, engine: ready, onResult: (index, result) => tell({ type: "result", runId, index, result }) });
    tell({ type: "done", runId, milliseconds: Math.round(performance.now() - started) });
  } catch (error) {
    tell({ type: "failed", runId, stage: error.stage || "judge", detail: String(error.message || error) });
  } finally {
    restIdle();
  }
}

chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (message.target !== "offscreen") return;
  if (message.type === "judge") queue = queue.then(() => run(message));
  reply({ ok: true });
});
