import argparse
import json
import random
from pathlib import Path

import numpy as np
import torch
from torch.utils.data import DataLoader
from transformers import AutoModelForSequenceClassification, AutoTokenizer, get_linear_schedule_with_warmup

BASE = "cross-encoder/nli-deberta-v3-xsmall"


def load(path, limit):
    rows = [json.loads(line) for line in open(path, encoding="utf-8")]
    return rows[:limit] if limit else rows


def make_collate(tokenizer, labels):
    def collate(rows):
        batch = tokenizer([row["line"] for row in rows], [row["need"] for row in rows], padding=True, truncation=True, max_length=192, return_tensors="pt")
        batch["labels"] = torch.tensor([labels[row["label"]] for row in rows])
        return batch
    return collate


def macro_f1(gold, predicted, size):
    scores = []
    for label in range(size):
        hits = np.sum((gold == label) & (predicted == label))
        total = np.sum(gold == label) + np.sum(predicted == label)
        scores.append(2 * hits / total if total else 0.0)
    return float(np.mean(scores))


def evaluate(model, loader, device):
    model.eval()
    gold, predicted, losses = [], [], []
    with torch.no_grad():
        for batch in loader:
            output = model(**batch.to(device))
            losses.append(output.loss.item())
            gold.extend(batch["labels"].tolist())
            predicted.extend(output.logits.argmax(-1).tolist())
    return {"macro_f1": round(macro_f1(np.array(gold), np.array(predicted), model.config.num_labels), 4), "loss": round(float(np.mean(losses)), 4)}


CHECKS = ["phrases", "general", "products"]


def freeze(model, layers):
    for parameter in model.deberta.embeddings.parameters():
        parameter.requires_grad = False
    for layer in model.deberta.encoder.layer[:layers]:
        for parameter in layer.parameters():
            parameter.requires_grad = False


def check(model, loaders, device):
    report = {name: evaluate(model, loader, device) for name, loader in loaders.items()}
    return {"score": round((report["phrases"]["macro_f1"] + report["general"]["macro_f1"]) / 2, 4), **report}


def blend(start, trained, share):
    return {name: value if not value.is_floating_point() else start[name] * (1 - share) + value * share for name, value in trained.items()}


def snapshot(model):
    return {name: value.detach().cpu().clone() for name, value in model.state_dict().items()}


def train(options):
    random.seed(7)
    torch.manual_seed(7)
    device = "cuda" if torch.cuda.is_available() else "cpu"
    tokenizer = AutoTokenizer.from_pretrained(BASE)
    model = AutoModelForSequenceClassification.from_pretrained(BASE, dtype=torch.float32).to(device)
    freeze(model, options.freeze)
    collate = make_collate(tokenizer, {name.lower(): int(index) for name, index in model.config.label2id.items()})
    data = Path(options.data)
    train_loader = DataLoader(load(data / "train.jsonl", options.rows), batch_size=options.batch, shuffle=True, collate_fn=collate)
    loaders = {name: DataLoader(load(data / f"valid-{name}.jsonl", options.rows), batch_size=options.batch * 2, collate_fn=collate) for name in CHECKS}
    start = snapshot(model)
    history = [{"epoch": 0, "share": 0.0, **check(model, loaders, device)}]
    print(json.dumps(history[-1]), flush=True)
    best, best_state = history[0], start
    steps = len(train_loader) * options.epochs
    optimiser = torch.optim.AdamW([parameter for parameter in model.parameters() if parameter.requires_grad], lr=options.rate, weight_decay=0.01)
    schedule = get_linear_schedule_with_warmup(optimiser, steps // 10, steps)
    for epoch in range(1, options.epochs + 1):
        model.train()
        total = 0.0
        for batch in train_loader:
            loss = model(**batch.to(device)).loss
            loss.backward()
            torch.nn.utils.clip_grad_norm_(model.parameters(), 1.0)
            optimiser.step()
            schedule.step()
            optimiser.zero_grad()
            total += loss.item()
        trained = snapshot(model)
        for share in (0.4, 0.7, 1.0):
            mixed = blend(start, trained, share)
            model.load_state_dict(mixed)
            history.append({"epoch": epoch, "share": share, "train_loss": round(total / len(train_loader), 4), **check(model, loaders, device)})
            print(json.dumps(history[-1]), flush=True)
            if history[-1]["score"] > best["score"]:
                best, best_state = history[-1], mixed
        model.load_state_dict(trained)
    model.load_state_dict(best_state)
    folder = Path(options.out)
    model.save_pretrained(folder)
    tokenizer.save_pretrained(folder)
    (folder / "history.json").write_text(json.dumps({"chosen": best, "steps": history}, indent=1))
    print("Chosen:", json.dumps(best))
    if best["epoch"] == 0:
        print("Training did not beat the ready-made model on these checks.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--data", default="data")
    parser.add_argument("--out", default="model")
    parser.add_argument("--epochs", type=int, default=2)
    parser.add_argument("--batch", type=int, default=32)
    parser.add_argument("--rate", type=float, default=1e-5)
    parser.add_argument("--freeze", type=int, default=6)
    parser.add_argument("--rows", type=int, default=0)
    train(parser.parse_args())
