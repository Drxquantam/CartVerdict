# Chrome Web Store submission

The registration fee is a one-time payment, reported as US$5. Google's own page does not state the amount, so check it on the payment screen: https://developer.chrome.com/docs/webstore/register

## Listing

**Name:** CartVerdict

**Summary:** Checks a product page against what you need and shows the exact line. Runs on your device.

**Category:** Shopping

**Language:** English

**Description:**

Type what you need once, such as: waterproof, vegan leather, for running, under ₹3,000.

Open a product page and click CartVerdict. For each need you see:

- Yes, with the line on the page that supports it
- No, with the line that goes against it
- Not stated, when the page never says, so you know to check before buying

Click a line to see it highlighted on the page. Save lists for things you shop for often.

CartVerdict runs on your device. There is no account, and page text never leaves your computer. The first check downloads a language model of about 120 MB.

It has readers for Amazon.in and Flipkart and tries to read other shops too. It can make mistakes, and it cannot tell when a seller's page is wrong, so read the highlighted line before you buy.

CartVerdict is not affiliated with Amazon or Flipkart.

## Images

- Screenshots, 1280 x 800: `store/images/1-results.png`, `2-highlight.png`, `3-saved-lists.png`
- Small promo tile, 440 x 280: `store/images/promo-440x280.png`
- Icon, 128 x 128: `public/icons/128.png`

## Privacy tab

**Single purpose:** Check the open product page against needs the user typed, and show the matching lines.

| Permission | Why |
|---|---|
| activeTab | Read the product page only when the user clicks |
| https sites (optional) | Asked for only when the user clicks Allow. Lets the Check button read a newly opened product tab without clicking the toolbar icon. A page is still read only on a click |
| scripting | Run the page reader and highlight the chosen line |
| storage | Keep the user's needs and saved lists on the device |
| offscreen | Run the language model, which needs more time and memory than a service worker allows |
| sidePanel | Show the results next to the page |

**Remote code:** No. All JavaScript and WASM is inside the package. The model files downloaded on first use are data, not code.

**Data use:** The extension handles website content on the device only. Nothing is collected or sent. Tick the three certification boxes after reading them.

**Privacy policy:** Needs a public link. The GitHub page for `store/privacy-policy.md` works once the repository is public.

## Steps

1. Run `npm run zip`. It creates `cartverdict.zip`.
2. Open https://chrome.google.com/webstore/devconsole and pay the fee.
3. Choose **New item** and upload the zip.
4. Fill in the listing and privacy tabs from this file.
5. Choose **Submit for review**.
