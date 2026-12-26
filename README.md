# CartVerdict

A Chrome extension that checks the product page you have open against what you need, and shows the exact line behind every answer. It runs on your device, with no server and no API key.

![CartVerdict checking a demo product page](store/images/demo.gif)

| I need | The page says | Result |
|---|---|---|
| waterproof | "Not suitable for rain" | No |
| vegan leather | nothing about it | Not stated |
| for running | "Built for daily jogs" | Yes |
| under ₹3,000 | ₹2,799 | Yes |

## Why

- A LocalCircles survey found that 48% of Indian online shoppers got stuck with a wrong product at least once in a year ([Moneylife](https://moneylife.in/article/48-percentage-of-online-shoppers-got-stuck-with-a-wrong-product-localcircles/76116.html)).
- An Akeneo report found that 43% of consumers returned a product in the past year because the information before purchase was incorrect ([Just Style](https://www.just-style.com/newsletters/returns-surge-driven-by-poor-product-information)).

These surveys describe the wider problem. They do not show how much this tool reduces it.

## How it works

1. You click the icon. A script reads the title, price, bullets, spec table and description of the open page.
2. Fixed rules check prices, sizes, weights and other numbers.
3. A small embedding model finds the 5 lines closest in meaning to each need. Lines that share a keyword are added too.
4. A natural language inference (NLI) model compares each of those lines with the need: does the line support it, contradict it, or neither?
5. A "No" must pass two extra checks: the line has to be on topic, and it has to support the opposite statement.
6. The side panel shows Yes, No, Unclear or Not stated. Click a line to see it highlighted on the page.

| Part | Choice |
|---|---|
| Search model | `Xenova/all-MiniLM-L6-v2`, 8-bit |
| NLI model | [`Ace0005/cartverdict-nli`](https://huggingface.co/Ace0005/cartverdict-nli), fine-tuned for this project, 8-bit |
| Runtime | Transformers.js and ONNX Runtime (WASM) in an offscreen document |
| Permissions | `activeTab`, `scripting`, `storage`, `offscreen`, `sidePanel`. Optional, asked for only when the user clicks Allow: access to `https` sites, so the Check button works in a new tab without clicking the toolbar icon |

The models download once from Hugging Face, about 120 MB, and are cached by Chrome. No page text is sent anywhere.

## Run it

You need Node.js 22 or newer and Chrome.

```powershell
npm install
```

```powershell
npm run build
```

Open `chrome://extensions`, turn on **Developer mode**, choose **Load unpacked** and pick the `dist` folder. Open a product page and click the CartVerdict icon.

## Tests

| Command | What it checks |
|---|---|
| `npm test` | Page readers, rules and score logic |
| `npm run test:model` | The real models on short example lines written during development. Downloads them on first run |
| `npm run test:browser` | The full extension in a separate Chrome profile |

## Results

Tested once per model on 85 labelled needs from 17 products that were not used for tuning. The score is macro F1, where 1 is perfect.

| Method | Ready-made model | Fine-tuned model |
|---|---|---|
| Keyword match | 0.554 | 0.554 |
| NLI on every line | 0.673 | 0.792 |
| Search + NLI | 0.773 | 0.818 |

All three rows use the same rules for prices, sizes and specification rows, which answered 15 of the 85 needs. The search step put the labelled line in its top 5 for 37 of 42 needs that had one and were not answered by rules.

Search + NLI with the fine-tuned model, by answer:

| Answer | Precision | Recall | F1 | Labels |
|---|---|---|---|---|
| Yes | 0.84 | 0.84 | 0.84 | 25 |
| No | 0.957 | 0.688 | 0.8 | 32 |
| Not stated | 0.722 | 0.929 | 0.813 | 28 |

A check took a median of 1.76 s and at most 3.28 s on 12 saved pages, on a laptop with an Intel(R) Core(TM) i7-8565U CPU @ 1.80GHz. That excludes the first download and start-up.

This is a small test, so the gap between the two models is uncertain. Claude drafted most of the labels from the saved page text, without seeing CartVerdict's answers, and the author reviewed the drafts and accepted all of them. Claude also helped write CartVerdict. The method is in [docs/evaluation.md](docs/evaluation.md).

## Limits

- It cannot catch a seller who lies on the page or ships the wrong item.
- It reads text only. Claims that appear only inside images are missed.
- It ignores customer reviews on purpose, because they are not the seller's statement.
- "Water-resistant" does not count as proof of "waterproof".
- Needs are read as short English phrases. Other languages are untested.
- Store layouts change, which can break a page reader. Flipkart was checked on live pages. The Amazon reader was tried by hand on real Amazon.in pages; two of them gave fewer than 10 lines. Other shops use a general reader, which can miss details.
- The fine-tuned model often says Not stated where the page does contradict a need. For example, it does not yet count "Genuine Leather" against "vegan leather". `npm run test:model` lists the development cases it misses.
- The models make mistakes. Read the highlighted line before you buy.

## Related work

[ProveCart](https://github.com/provecart/provecart), [AsAsked](https://github.com/ginjikurata/asasked) and [BuyRightAgents](https://github.com/BHAVIKA44/buyrightagents) check an AI agent's cart before payment. [SynthAVE](https://arxiv.org/pdf/2607.07469v1) labels product details as correct, incorrect or unknown using large LLM judges. CartVerdict is for people, works on the page they are viewing, and runs locally.

## Credits

- [all-MiniLM-L6-v2](https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2) and [nli-deberta-v3-xsmall](https://huggingface.co/cross-encoder/nli-deberta-v3-xsmall), Apache 2.0. The search model uses the ONNX version by Xenova. The NLI model is fine-tuned from the second one.
- Training data for the fine-tuning step: [Amazon Berkeley Objects](https://amazon-berkeley-objects.s3.amazonaws.com/index.html), CC BY 4.0.
- General language pairs for the same step: [WANLI](https://huggingface.co/datasets/alisawuffles/WANLI), CC BY 4.0. Its examples were written by GPT-3 and revised by people.
- `training/phrases.json`, the reworded product lines, was written by Claude for this project.
