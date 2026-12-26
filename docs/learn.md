# How to explain this project

## In simple words

**Embedding model.** Turns a sentence into 384 numbers. Sentences with similar meanings get similar numbers, so "keeps feet dry in rain" lands near "waterproof". It is fast, so it picks which lines are worth a closer look.

**NLI model.** Reads two sentences together and says whether the first supports the second, contradicts it, or neither. It is slower and more careful.

**Rules.** Models are poor at arithmetic, so prices and measurements use plain code.

**Tokens.** Models read pieces of words, not words. "Waterproof" may become "water" and "proof". Each piece has a number in the model's vocabulary.

**Fine-tuning.** Take a model that already understands language and train it a little more on product lines. A small learning rate keeps what it already knows.

**Overfitting.** The model memorises the training examples and does worse on new ones. You see it when training loss keeps falling while validation loss rises. We keep the epoch with the best validation score, and split by product so the same product is never in both sets.

**Quantisation.** Store weights in 8 bits instead of 32. The NLI file drops from 284 MB to 87 MB, with a small loss of precision.

## Interview questions

**Why two models instead of one?**
The NLI model reads each line with each need, so cost grows with page length. The embedding model reads each line once and cuts the list to a few candidates.

**Why not use a hosted LLM?**
Privacy, cost and trust. Page text stays on the device, there is no key or bill, and the answer is always a line from the page, so it cannot be invented.

**What was the hardest model problem?**
The NLI model called "Premium upper" a contradiction of "vegan leather" with 0.98 confidence, because NLI training data assumes both sentences describe the same scene. I added two checks before any "No": the line must be on topic by embedding similarity, and it must support the opposite statement.

**What did you learn about quantised models?**
Scores changed with whichever lines shared a batch, because dynamic quantisation picks its number range from the whole batch. Scoring one line at a time made results repeatable.

**What went wrong when you shrank your own model?**
In a small trial run, plain 8-bit conversion agreed with the original on only 157 of 200 validation rows. Per-channel scaling and a reduced number range, which avoids overflow on older processors, raised that to 193 of 200 at the same file size.

**Why an offscreen document?**
Chrome stops an idle service worker after about 30 seconds, which would unload the model. An offscreen document can stay alive and use WASM threads. It closes itself after 5 idle minutes to free memory.

**How do you know "Not stated" is right?**
Only through labelled data. I report precision and recall for each answer, because a wrong "Yes" costs a buyer more than a "Not stated".

**Why does Flipkart need a different reader?**
Its class names are generated and change. The reader uses structure instead: a box holding exactly two pieces of text is a label and its value.

**Why macro F1?**
It averages the F1 of the three answers equally, so a model cannot look good by doing well on only one of them.
