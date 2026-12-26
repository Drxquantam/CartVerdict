import { AutoModel, AutoModelForSequenceClassification, AutoTokenizer, mean_pooling } from "@huggingface/transformers";
import { MODELS } from "./models.js";

const BATCH_SIZE = 1;
const CACHE_LIMIT = 2000;

function findLabel(labels, pattern) {
  const entry = Object.entries(labels).find(([, name]) => pattern.test(name));
  if (!entry) throw new Error(`Model has no label matching ${pattern}`);
  return Number(entry[0]);
}

function softmax(values) {
  const top = Math.max(...values);
  const raised = values.map((value) => Math.exp(value - top));
  const total = raised.reduce((sum, value) => sum + value, 0);
  return raised.map((value) => value / total);
}

async function inBatches(items, size, run) {
  const order = items.map((item, index) => ({ item, index })).sort((a, b) => String(a.item).length - String(b.item).length);
  const output = new Array(items.length);
  for (let start = 0; start < order.length; start += size) {
    const batch = order.slice(start, start + size);
    const values = await run(batch.map(({ item }) => item));
    batch.forEach(({ index }, position) => { output[index] = values[position]; });
  }
  return output;
}

export async function createEngine({ onProgress, models = MODELS } = {}) {
  const options = ({ revision }) => ({ revision, dtype: "q8", progress_callback: onProgress });
  const [searchTokenizer, searchModel, nliTokenizer, nliModel] = await Promise.all([
    AutoTokenizer.from_pretrained(models.search.id, options(models.search)),
    AutoModel.from_pretrained(models.search.id, options(models.search)),
    AutoTokenizer.from_pretrained(models.nli.id, options(models.nli)),
    AutoModelForSequenceClassification.from_pretrained(models.nli.id, options(models.nli))
  ]);
  const support = findLabel(nliModel.config.id2label, /entail/i);
  const contradict = findLabel(nliModel.config.id2label, /contradict/i);
  const vectors = new Map();

  async function embedBatch(texts) {
    const inputs = searchTokenizer(texts, { padding: true, truncation: true, max_length: 128 });
    const { last_hidden_state } = await searchModel(inputs);
    return mean_pooling(last_hidden_state, inputs.attention_mask).normalize(2, -1).tolist();
  }

  async function embed(texts) {
    const missing = [...new Set(texts)].filter((text) => !vectors.has(text));
    if (vectors.size + missing.length > CACHE_LIMIT) vectors.clear();
    const fresh = [...new Set(texts)].filter((text) => !vectors.has(text));
    const values = await inBatches(fresh, BATCH_SIZE, embedBatch);
    fresh.forEach((text, index) => vectors.set(text, values[index]));
    return texts.map((text) => vectors.get(text));
  }

  async function classifyBatch(pairs) {
    const inputs = nliTokenizer(pairs.map(([line]) => line), { text_pair: pairs.map(([, sentence]) => sentence), padding: true, truncation: true, max_length: 192 });
    const { logits } = await nliModel(inputs);
    return logits.tolist().map(softmax).map((scores) => ({ support: scores[support], contradict: scores[contradict] }));
  }

  return { embed, classify: (pairs) => inBatches(pairs, BATCH_SIZE, classifyBatch) };
}
