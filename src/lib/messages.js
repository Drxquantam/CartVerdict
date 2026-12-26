export const ANSWERS = { yes: "Yes", no: "No", not_stated: "Not stated", unclear: "Unclear", waiting: "Checking" };

const PROBLEMS = {
  access: { title: "CartVerdict can't read this tab yet", text: "Click the CartVerdict icon in the toolbar while this tab is open. Or allow it once below and use the Check button on any shop. It still reads a page only when you click." },
  empty: { title: "No product found here", text: "Open a single product's page rather than a search or home page, let it finish loading, then check again." },
  download: { title: "The model didn't download", text: "Check your internet connection and try again. You only need it for the first check." },
  model: { title: "The check stopped early", text: "Close a few tabs to free some memory, then check again." }
};

export function describeProblem(kind) {
  return PROBLEMS[kind] || PROBLEMS.model;
}

export function summarise(results) {
  const count = (answer) => results.filter((result) => result.answer === answer).length;
  const total = results.length;
  if (count("yes") === total) return total === 1 ? "The page confirms your need" : `The page confirms all ${total} needs`;
  if (count("no")) return `${count("no")} of ${total} ${count("no") === 1 ? "doesn't" : "don't"} match`;
  const open = count("not_stated") + count("unclear");
  return `Nothing against it, ${open} to check before buying`;
}
