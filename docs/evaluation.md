# Measuring CartVerdict

About 2 hours of labelling, then three commands.

## 1. Save about 30 product pages

Build the version that has a **Save page for labelling** button:

```powershell
npm run build:eval
```

Reload the extension at `chrome://extensions`. On each product page, open the panel and click the button. Move the downloaded files into `eval/private/pages`. Git ignores that folder, so full descriptions are never committed.

Mix Amazon.in and Flipkart, and several kinds of product.

## 2. Label 120 pairs

Most pairs were drafted by Claude from the saved page text, without seeing CartVerdict's answers. Claude also helped write CartVerdict, so a person must check every draft. Open `eval/label.html` and press **C** for correct or **W** for wrong. Drafts marked wrong are dropped. Accepted drafts carry `"drafted": true` in `pairs.json`. You can also add your own pairs by hand:

Open `eval/label.html` in Chrome and add the saved files. For each product, write about 4 needs. Aim for 40 Yes, 40 No and 40 Not stated.

- Decide from the page text alone, before looking at what the extension says.
- For Yes and No, click the line that proves it.
- Use needs a real buyer would type, not words copied from the page.

Export `pairs.json` into the `eval` folder.

## 3. Tune, test and time

```powershell
npm run tune
```

```powershell
npm run final-test
```

```powershell
npm run time
```

- Pairs are split by product, one third for tuning and two thirds for the test. No product is in both.
- Tuning picks the cut-offs from the tuning pairs only and saves them into the extension.
- The final test refuses to run twice.
- Price and number needs use the same rules in all three versions, so differences come from the text needs.
- "Unclear" always counts as a miss.

Rebuild after tuning so the extension uses the new cut-offs.

## 4. Compare your own model

After training with `training/finetune.ipynb`, unzip the model to `.models/own/cartverdict-nli`. Then run:

```powershell
node eval/evaluate.js tune --own
```

```powershell
node eval/evaluate.js test --own
```

Ship it only if its macro F1 beats the ready-made model in `eval/results-ready.json`.

## How the model is chosen

Written on 26 December 2026, before the final test was run. Each model is tested once, on the same 85 test pairs, with cut-offs chosen from the 42 tuning pairs. The fine-tuned model ships only if its search + NLI macro F1 on the test pairs is higher than the ready-made model's. On a tie, the ready-made model stays. Both scores are reported either way.
