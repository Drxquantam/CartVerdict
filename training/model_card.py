import json
from pathlib import Path

ROOT = Path(__file__).parent.parent
own = json.loads((ROOT / "eval/results-own.json").read_text(encoding="utf-8"))
ready = json.loads((ROOT / "eval/results-ready.json").read_text(encoding="utf-8"))
card = f"""---
license: apache-2.0
language: en
base_model: cross-encoder/nli-deberta-v3-xsmall
datasets:
- alisawuffles/WANLI
library_name: transformers.js
pipeline_tag: text-classification
tags:
- nli
- onnx
- e-commerce
---

# CartVerdict NLI

Reads one line from a product page and one shopper need, and says whether the line supports the need, contradicts it, or neither. It is `cross-encoder/nli-deberta-v3-xsmall` fine-tuned for CartVerdict, a Chrome extension that runs on the user's device.

This repository holds only the 8-bit ONNX version, for Transformers.js.

## Input

A pair of texts: the product line, then the need as a sentence, such as `This product is waterproof.`

Labels: 0 contradiction, 1 entailment, 2 neutral.

## Results

Macro F1 of the whole CartVerdict pipeline (rules, search and this model), tested once on {own['pairs']} labelled needs from {own['products']} products not used for tuning:

| Model | Macro F1 |
|---|---|
| cross-encoder/nli-deberta-v3-xsmall (8-bit) | {ready['searchThenNli']['macroF1']} |
| This model | {own['searchThenNli']['macroF1']} |

The test is small, so the gap is uncertain. Claude drafted most of the labels and the author reviewed them.

## Training data

- [Amazon Berkeley Objects](https://amazon-berkeley-objects.s3.amazonaws.com/index.html), CC BY 4.0, turned into line and need pairs by a script.
- [WANLI](https://huggingface.co/datasets/alisawuffles/WANLI), CC BY 4.0, written by GPT-3 and revised by people.
- Reworded product lines written by Claude for this project.

None of the labelled test pairs were used for training.

## Limits

- English only.
- It often answers neutral when a line contradicts a need without using the same words.
- It can be wrong. Show the product line next to the answer.
"""
(ROOT / ".models/upload/cartverdict-nli/README.md").write_text(card, encoding="utf-8", newline="\n")
