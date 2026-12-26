import { splitNeeds } from "./lib/needs.js";
import { MODELS } from "./lib/models.js";
import { describeProblem, ANSWERS, summarise } from "./lib/messages.js";

const EXAMPLE = ["waterproof", "vegan leather", "for running", "under ₹3,000"];
const MAX_NEEDS = 12;
const ICONS = {
  yes: "M5 10.5l3.4 3.4L15 7",
  no: "M6 6l8 8M14 6l-8 8",
  not_stated: "M7.6 7.8a2.4 2.4 0 1 1 3.5 2.1c-.8.4-1.1.8-1.1 1.6M10 14.2v.1",
  unclear: "M6 8h8M6 12h8",
  waiting: "M6.5 10h.1M10 10h.1M13.5 10h.1"
};

const byId = (id) => document.getElementById(id);
const state = { needs: [], lists: [], modelReady: false, page: null, tabId: null, runId: null, results: [], busy: false };

function make(tag, properties = {}, ...children) {
  const element = Object.assign(document.createElement(tag), properties);
  element.append(...children);
  return element;
}

function makeIcon(name) {
  const space = "http://www.w3.org/2000/svg";
  const icon = document.createElementNS(space, "svg");
  icon.setAttribute("viewBox", "0 0 20 20");
  icon.setAttribute("aria-hidden", "true");
  const circle = document.createElementNS(space, "circle");
  Object.entries({ cx: 10, cy: 10, r: 9, fill: "none", stroke: "currentColor", "stroke-width": 1.5 }).forEach(([key, value]) => circle.setAttribute(key, value));
  if (name === "not_stated" || name === "waiting") circle.setAttribute("stroke-dasharray", "3 2.6");
  const path = document.createElementNS(space, "path");
  Object.entries({ d: ICONS[name], fill: "none", stroke: "currentColor", "stroke-width": 1.9, "stroke-linecap": "round", "stroke-linejoin": "round" }).forEach(([key, value]) => path.setAttribute(key, value));
  icon.append(circle, path);
  return icon;
}

function saveNeeds() {
  return chrome.storage.local.set({ needs: state.needs });
}

function renderNeeds() {
  byId("chips").replaceChildren(...state.needs.map((need, index) => {
    const remove = make("button", { type: "button", textContent: "×", ariaLabel: `Remove ${need}` });
    remove.addEventListener("click", () => {
      state.needs.splice(index, 1);
      needsChanged();
      byId("entry").focus({ preventScroll: true });
    });
    return make("li", {}, make("span", { textContent: need }), remove);
  }));
  byId("entry").placeholder = state.needs.length ? "Add another" : "waterproof, under ₹3,000";
  byId("check").disabled = state.busy || !state.needs.length;
  byId("welcome").hidden = Boolean(state.needs.length);
}

function needsChanged() {
  saveNeeds();
  renderNeeds();
  if (!byId("report").hidden) byId("report-note").textContent = "Your needs changed. Check again to update.";
}

function addEntry() {
  const entry = byId("entry");
  const known = new Set(state.needs.map((need) => need.toLowerCase()));
  const added = splitNeeds(entry.value).filter((need) => !known.has(need.toLowerCase()));
  entry.value = "";
  if (!added.length) return;
  state.needs = [...state.needs, ...added.map((need) => need.slice(0, 80))].slice(0, MAX_NEEDS);
  needsChanged();
}

function renderLists() {
  byId("lists-items").replaceChildren(...state.lists.map((list, index) => {
    const use = make("button", { type: "button" }, list.name, make("small", { textContent: list.needs.join(", ") }));
    use.addEventListener("click", () => {
      state.needs = [...list.needs];
      needsChanged();
      toggleLists(false);
    });
    const remove = make("button", { type: "button", className: "quiet", textContent: "Delete", ariaLabel: `Delete ${list.name}` });
    remove.addEventListener("click", () => {
      state.lists.splice(index, 1);
      chrome.storage.local.set({ lists: state.lists });
      renderLists();
    });
    return make("li", {}, use, remove);
  }));
}

function toggleLists(open) {
  byId("lists").hidden = !open;
  byId("lists-toggle").setAttribute("aria-expanded", String(open));
}

function saveList(event) {
  event.preventDefault();
  addEntry();
  const name = byId("lists-name").value.trim();
  if (!name || !state.needs.length) return;
  state.lists = [...state.lists.filter((list) => list.name !== name), { name, needs: [...state.needs] }];
  chrome.storage.local.set({ lists: state.lists });
  byId("lists-name").value = "";
  renderLists();
}

function setBusy(busy) {
  state.busy = busy;
  byId("check").disabled = busy || !state.needs.length;
  byId("check").textContent = busy ? "Checking…" : "Check this page";
}

function showStatus(text, note = "") {
  byId("status").hidden = !text;
  byId("status-text").textContent = text;
  byId("status-note").textContent = note;
  byId("meter").hidden = true;
}

function showProblem(kind) {
  setBusy(false);
  showStatus("");
  const { title, text } = describeProblem(kind);
  byId("problem-title").textContent = title;
  byId("problem-text").textContent = text;
  byId("allow").hidden = kind !== "access";
  byId("problem").hidden = false;
}

async function allowSites() {
  const allowed = await chrome.permissions.request({ origins: ["https://*/*"] }).catch(() => false);
  if (allowed) checkCurrentTab();
}

async function showForTab(tabId) {
  if (state.busy || !state.page || !state.checked) return;
  const current = await chrome.windows.getCurrent();
  const [tab] = await chrome.tabs.query({ active: true, windowId: current.id });
  if (tab?.id !== tabId) return;
  byId("report").hidden = tabId !== state.tabId;
  byId("problem").hidden = true;
}

function makeQuote(line, className) {
  const mark = make("mark", { textContent: line.label ? `${line.label}: ${line.value}` : line.text });
  const button = make("button", { type: "button", className, title: "Show this line on the page" }, mark);
  button.addEventListener("click", () => showOnPage(line.id));
  return button;
}

function renderResult(need, result) {
  const answer = result?.answer || "waiting";
  const item = make("li", {}, make("div", { className: "head" }, makeIcon(answer), make("strong", { textContent: need }), make("em", { textContent: ANSWERS[answer] })));
  item.dataset.answer = answer;
  if (!result) return item;
  const certain = answer !== "not_stated";
  if (!certain) item.append(make("p", { className: "hint", textContent: result.reason || (result.line ? "Closest line on the page:" : "Nothing on the page mentions this.") }));
  if (result.line) item.append(makeQuote(result.line, certain ? "quote" : "quote faint"));
  if (result.against) item.append(make("p", { className: "hint", textContent: "But the page also says:" }), makeQuote(result.against, "quote"));
  return item;
}

function renderReport() {
  byId("report").hidden = false;
  byId("product").textContent = state.page.title;
  byId("product").title = state.page.title;
  byId("results").replaceChildren(...state.checked.map((need, index) => renderResult(need, state.results[index])));
  const complete = state.results.filter(Boolean).length === state.checked.length;
  byId("summary").textContent = complete ? summarise(state.results) : "Checking your needs";
}

async function runInPage(tabId, action, argument = null) {
  const [answer] = await chrome.scripting.executeScript({
    target: { tabId },
    func: (name, value) => globalThis.__cartVerdict?.[name](value),
    args: [action, argument]
  });
  return answer.result;
}

async function showOnPage(id) {
  try {
    const shown = await runInPage(state.tabId, "highlight", id);
    if (!shown?.ok) byId("report-note").textContent = "That line has moved. Check the page again to find it.";
  } catch {
    showProblem("access");
  }
}

async function ensureOffscreen() {
  if (await chrome.offscreen.hasDocument()) return;
  await chrome.offscreen.createDocument({ url: "offscreen.html", reasons: ["WORKERS"], justification: "Runs the language model on this device" });
}

async function sendToModel(message) {
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const reply = await chrome.runtime.sendMessage({ target: "offscreen", ...message }).catch(() => null);
    if (reply?.ok) return;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error("The model page did not start");
}

async function readTab(tabId) {
  await chrome.scripting.executeScript({ target: { tabId }, files: ["page.js"], injectImmediately: true });
  return runInPage(tabId, "read");
}

async function check(tabId) {
  addEntry();
  if (state.busy || !state.needs.length) return;
  setBusy(true);
  byId("problem").hidden = true;
  byId("report").hidden = true;
  byId("report-note").textContent = "";
  showStatus("Reading the page");
  state.tabId = tabId;
  try {
    state.page = await readTab(tabId);
  } catch {
    return showProblem("access");
  }
  if (!state.page?.lines.length) return showProblem("empty");
  state.checked = [...state.needs];
  state.results = [];
  state.runId = crypto.randomUUID();
  showStatus(state.modelReady ? "Starting the model" : "Downloading the model", state.modelReady ? "" : "This happens once, about 120 MB. Later checks work offline.");
  renderReport();
  try {
    await ensureOffscreen();
    await sendToModel({ type: "judge", runId: state.runId, lines: state.page.lines, needs: state.checked });
  } catch {
    showProblem("model");
  }
}

async function checkCurrentTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab) check(tab.id);
}

const HANDLERS = {
  progress({ loaded, total }) {
    if (state.modelReady || !state.busy) return;
    byId("meter").hidden = false;
    byId("meter-fill").style.width = `${Math.round((loaded / total) * 100)}%`;
    byId("status-text").textContent = `Downloading the model, ${Math.round(loaded / 1e6)} of ${Math.round(total / 1e6)} MB`;
  },
  ready() {
    state.modelReady = true;
    chrome.storage.local.set({ readyModel: MODELS.nli.revision });
    showStatus("");
  },
  result({ index, result }) {
    state.results[index] = result;
    renderReport();
  },
  done({ milliseconds }) {
    setBusy(false);
    showStatus("");
    renderReport();
    byId("report-note").textContent = `Checked ${state.page.lines.length} lines in ${(milliseconds / 1000).toFixed(1)} s. ${state.page.partial ? "Some details didn't load. Open All details on the page, then check again." : "Click a line to see it on the page."}`;
  },
  failed({ stage }) {
    if (!state.results.filter(Boolean).length) byId("report").hidden = true;
    if (stage === "load") {
      state.modelReady = false;
      chrome.storage.local.set({ readyModel: "" });
    }
    showProblem(stage === "load" ? "download" : "model");
  }
};

chrome.runtime.onMessage.addListener((message) => {
  if (message.target !== "panel" || !HANDLERS[message.type]) return;
  if (message.runId && message.runId !== state.runId) return;
  HANDLERS[message.type](message);
});

chrome.tabs.onUpdated.addListener((tabId, change) => {
  if (tabId === state.tabId && (change.status === "loading" || change.url) && !byId("report").hidden) byId("report-note").textContent = "The page changed. Check again to update.";
});

chrome.tabs.onActivated.addListener(({ tabId }) => showForTab(tabId));

async function handleClick(clicked) {
  if (!clicked || Date.now() - clicked.at > 5000) return;
  const current = await chrome.windows.getCurrent();
  if (current.id !== clicked.windowId) return;
  chrome.storage.session.remove("clicked");
  check(clicked.tabId);
}

chrome.storage.session.onChanged.addListener((changes) => handleClick(changes.clicked?.newValue));

function exportPage(page) {
  const link = make("a", { href: URL.createObjectURL(new Blob([JSON.stringify(page, null, 1)], { type: "application/json" })), download: `cartverdict-${Date.now()}.json` });
  link.click();
  URL.revokeObjectURL(link.href);
}

async function exportCurrentPage() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const button = byId("export");
  button.disabled = true;
  button.textContent = "Saving";
  try {
    const page = await readTab(tab.id);
    if (page.lines.length) exportPage(page);
    button.textContent = page.lines.length ? `Saved ${page.lines.length} lines` : "No product found here";
  } catch {
    button.textContent = "Can't read this tab";
  }
  setTimeout(() => {
    button.disabled = false;
    button.textContent = "Save page for labelling";
  }, 2500);
}

function connect() {
  byId("entry").addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !byId("entry").value.trim()) checkCurrentTab();
    else if (event.key === "Enter") addEntry();
    else if (event.key === "Backspace" && !byId("entry").value && state.needs.length) {
      state.needs.pop();
      needsChanged();
    }
  });
  byId("entry").addEventListener("input", () => {
    if (/,\s$|;$/.test(byId("entry").value)) addEntry();
  });
  byId("entry").addEventListener("blur", addEntry);
  byId("editor").addEventListener("click", (event) => {
    if (event.target === byId("editor")) byId("entry").focus();
  });
  byId("check").addEventListener("click", checkCurrentTab);
  byId("allow").addEventListener("click", allowSites);
  byId("example").addEventListener("click", () => {
    state.needs = [...EXAMPLE];
    needsChanged();
  });
  byId("lists-toggle").addEventListener("click", () => toggleLists(byId("lists").hidden));
  byId("lists-form").addEventListener("submit", saveList);
  byId("export").hidden = !__EVAL__;
  byId("export").addEventListener("click", exportCurrentPage);
}

async function start() {
  const saved = await chrome.storage.local.get({ needs: [], lists: [], readyModel: "" });
  Object.assign(state, { needs: saved.needs, lists: saved.lists, modelReady: saved.readyModel === MODELS.nli.revision });
  connect();
  renderNeeds();
  renderLists();
  const { clicked } = await chrome.storage.session.get("clicked");
  handleClick(clicked);
}

start();
