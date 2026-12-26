import json
from pathlib import Path

HERE = Path(__file__).parent
FILES = ["phrases.json", "make_pairs.py", "train.py", "export.py"]
WANLI = "https://huggingface.co/datasets/alisawuffles/WANLI/resolve/main"


def text(source):
    return {"cell_type": "markdown", "metadata": {}, "source": source.splitlines(True)}


def code(source):
    return {"cell_type": "code", "execution_count": None, "metadata": {}, "outputs": [], "source": source.splitlines(True)}


def build():
    cells = [text("# Fine-tune the CartVerdict model\n\nIn the right panel, set **Accelerator** to **GPU T4 x2** and turn **Internet** on. Then choose **Run All**.\n\nNone of the labelled CartVerdict pairs are used here.\n\nData: [Amazon Berkeley Objects](https://amazon-berkeley-objects.s3.amazonaws.com/index.html) (CC BY 4.0), [WANLI](https://huggingface.co/datasets/alisawuffles/WANLI) (CC BY 4.0, written by GPT-3 and revised by people), and `phrases.json`, written by Claude for this project.")]
    cells.append(code("%cd /kaggle/working\nimport os\nos.environ['CUDA_VISIBLE_DEVICES'] = '0'\nimport torch\nassert torch.cuda.is_available(), 'Turn on the GPU in the right panel, then run again.'\nprint(torch.cuda.get_device_name(0))"))
    cells.append(code("!pip install -q onnx onnxruntime sentencepiece tiktoken"))
    cells.append(text("## 1. Project files"))
    cells.extend(code(f"%%writefile {name}\n{(HERE / name).read_text(encoding='utf-8')}") for name in FILES)
    cells.append(text("## 2. Build the training pairs\n\nThree sources: product lines, general language pairs, and the same meaning written in many ways. Some phrasings and four whole features are kept out of training to check that the model learned meaning."))
    cells.append(code(f"!wget -q -O abo.tar https://amazon-berkeley-objects.s3.amazonaws.com/archives/abo-listings.tar\n!wget -q -O wanli-train.jsonl {WANLI}/train.jsonl\n!wget -q -O wanli-test.jsonl {WANLI}/test.jsonl\n!ls -lh abo.tar wanli-*.jsonl\n!python make_pairs.py abo.tar --out data"))
    cells.append(text("## 3. Train\n\nEpoch 0 is the ready-made model. `share` is how much of the new training is mixed into it. The best `score` wins, and the ready-made model wins if training did not help."))
    cells.append(code("!python train.py --data data --out model"))
    cells.append(text("## 4. Convert and shrink"))
    cells.append(code("!python export.py --model model --out cartverdict-nli\n!zip -qr cartverdict-nli-v2.zip cartverdict-nli\n!ls -lh cartverdict-nli-v2.zip"))
    cells.append(text("## 5. Download\n\nIn the right panel, open **Output**, find `cartverdict-nli-v2.zip` and download it."))
    metadata = {"kernelspec": {"display_name": "Python 3", "language": "python", "name": "python3"}, "language_info": {"name": "python"}}
    notebook = {"cells": cells, "metadata": metadata, "nbformat": 4, "nbformat_minor": 5}
    for number, cell in enumerate(cells):
        cell["id"] = f"cell-{number}"
    (HERE / "finetune.ipynb").write_text(json.dumps(notebook, ensure_ascii=False, indent=1) + "\n", encoding="utf-8", newline="\n")


if __name__ == "__main__":
    build()
