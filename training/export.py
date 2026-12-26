import argparse
import json
import shutil
from pathlib import Path

import numpy as np
import onnxruntime
import torch
from onnxruntime.quantization import QuantType, quantize_dynamic
from transformers import AutoModelForSequenceClassification, AutoTokenizer

EXAMPLES = [("Not suitable for rain", "This product is waterproof."), ("Built for daily jogs", "This product is for running."), ("Premium upper", "This product is vegan leather.")]


class Scorer(torch.nn.Module):
    def __init__(self, model):
        super().__init__()
        self.model = model

    def forward(self, input_ids, attention_mask):
        return self.model(input_ids=input_ids, attention_mask=attention_mask).logits


def run(path, batch):
    session = onnxruntime.InferenceSession(str(path), providers=["CPUExecutionProvider"])
    return session.run(None, {"input_ids": batch["input_ids"].numpy(), "attention_mask": batch["attention_mask"].numpy()})[0]


def compare_answers(model, tokenizer, path, data):
    rows = [json.loads(line) for line in open(data, encoding="utf-8")][:200]
    session = onnxruntime.InferenceSession(str(path), providers=["CPUExecutionProvider"])
    same = 0
    for row in rows:
        batch = tokenizer([row["line"]], [row["need"]], truncation=True, max_length=192, return_tensors="pt")
        with torch.no_grad():
            wanted = int(model(batch["input_ids"], batch["attention_mask"]).argmax())
        found = session.run(None, {"input_ids": batch["input_ids"].numpy(), "attention_mask": batch["attention_mask"].numpy()})[0]
        same += int(found.argmax()) == wanted
    return same, len(rows)


def export(source, target, data):
    tokenizer = AutoTokenizer.from_pretrained(source)
    model = AutoModelForSequenceClassification.from_pretrained(source, dtype=torch.float32, attn_implementation="eager")
    scorer = Scorer(model).eval()
    folder = Path(target)
    (folder / "onnx").mkdir(parents=True, exist_ok=True)
    batch = tokenizer([line for line, need in EXAMPLES], [need for line, need in EXAMPLES], padding=True, return_tensors="pt")
    with torch.no_grad():
        expected = scorer(batch["input_ids"], batch["attention_mask"]).numpy()
    full = folder / "onnx" / "model.onnx"
    small = folder / "onnx" / "model_quantized.onnx"
    axes = {0: "batch", 1: "tokens"}
    torch.onnx.export(scorer, (batch["input_ids"], batch["attention_mask"]), str(full), input_names=["input_ids", "attention_mask"], output_names=["logits"], dynamic_axes={"input_ids": axes, "attention_mask": axes, "logits": {0: "batch"}}, opset_version=17, dynamo=False)
    quantize_dynamic(str(full), str(small), per_channel=True, reduce_range=True, weight_type=QuantType.QInt8)
    scorer.eval()
    longer = tokenizer(["A much longer line about a cotton shirt that is soft and easy to wear every single day"], ["This product is cotton."], return_tensors="pt")
    run(full, longer)
    gap = float(np.abs(run(full, batch) - expected).max())
    if gap > 0.01:
        raise SystemExit(f"The converted model does not match the original, gap {gap:.3f}")
    same, total = compare_answers(scorer, tokenizer, small, data)
    print(f"largest gap before quantising: {gap:.5f}")
    print(f"same answer after quantising: {same} of {total} validation rows")
    print("size in MB:", round(small.stat().st_size / 1e6, 1))
    full.unlink()
    tokenizer.save_pretrained(folder)
    config = json.loads((Path(source) / "config.json").read_text())
    (folder / "config.json").write_text(json.dumps(config, indent=2))
    if (Path(source) / "history.json").exists():
        shutil.copy(Path(source) / "history.json", folder / "history.json")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--model", default="model")
    parser.add_argument("--out", default="cartverdict-nli")
    parser.add_argument("--data", default="data/valid-phrases.jsonl")
    options = parser.parse_args()
    export(options.model, options.out, options.data)
