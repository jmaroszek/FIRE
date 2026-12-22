// Drive the installed desktop app through its debugging port: open every tab, wait
// for the slow Freedom charts, and fail on any page error.
//   node scripts/smoke-app.mjs <output folder> [debugging address]
import puppeteer from "puppeteer-core";

const [out, browserURL = "http://127.0.0.1:9222"] = process.argv.slice(2);
const TABS = ["Overview", "Cash Flow", "Accounts", "Housing", "Healthcare", "Taxes", "Assumptions", "Compare", "Freedom"];
const pause = (ms) => new Promise((done) => setTimeout(done, ms));

async function connect() {
  let last;
  for (let i = 0; i < 60; i++) {
    try { return await puppeteer.connect({ browserURL, defaultViewport: null }); }
    catch (error) { last = error; await pause(1000); }
  }
  throw new Error("could not reach the app window", { cause: last });
}

const browser = await connect();
// The window is blank for a moment before the app loads into it.
const target = await browser.waitForTarget(
  (t) => t.type() === "page" && t.url().startsWith("http"), { timeout: 60_000 });
const page = await target.page();
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
try {
  // A new install asks a few questions first; the example has something on every tab.
  await page.waitForSelector(".setup-card", { timeout: 90_000 });
  await page.screenshot({ path: `${out}/setup.png` });
  await page.evaluate(() => [...document.querySelectorAll(".setup-card button")]
    .find((b) => b.textContent.includes("Example")).click());
  await page.waitForFunction(() => /\d%/.test(document.querySelector(".plan-status-rate").textContent),
    { timeout: 60_000 });
  for (const tab of TABS) {
    await page.evaluate((name) => {
      [...document.querySelectorAll(".navitem")].find((b) => b.textContent.includes(name)).click();
    }, tab);
    await pause(1000);
    const text = await page.$eval("main", (m) => m.innerText);
    if (/NaN|undefined|Something went wrong/.test(text)) errors.push(`${tab} shows a broken value`);
  }
  const started = Date.now();
  await page.waitForFunction(() => !document.querySelector("main").innerText.includes("Computing"),
    { timeout: 240_000 });
  console.log(`Freedom finished in ${Math.round((Date.now() - started) / 1000)} s`);
  console.log(await page.$eval(".verdict", (v) => v.innerText));
} finally {
  await page.screenshot({ path: `${out}/freedom.png` }).catch(() => {});
}
await browser.disconnect();
if (errors.length) {
  console.error(errors.join("\n"));
  process.exit(1);
}
