// Drive the installed desktop app through its debugging port: open every tab and view, wait
// for the slow Freedom charts, turn the plan into one for a couple, and fail on any page error.
//   node scripts/smoke-app.mjs <output folder> [debugging address]
import { execSync } from "node:child_process";
import puppeteer from "puppeteer-core";

const [out, browserURL = "http://127.0.0.1:9222"] = process.argv.slice(2);
const TABS = ["Overview", "Cash flow", "Accounts", "Housing", "Healthcare", "Taxes", "Assumptions", "Compare", "Freedom"];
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
page.on("console", (m) => { if (/Content Security Policy/.test(m.text())) errors.push(m.text()); });
try {
  // A new install asks a few questions first; the example has something on every tab.
  await page.waitForSelector(".setup-card", { timeout: 90_000 });
  await page.screenshot({ path: `${out}/setup.png` });
  await page.evaluate(() => [...document.querySelectorAll(".setup-card button")]
    .find((b) => /example/i.test(b.textContent)).click());
  await page.waitForFunction(() => /\d%/.test(document.querySelector(".plan-status-rate").textContent),
    { timeout: 60_000 });
  const open = async (tab, view) => {
    await page.evaluate((name) => {
      [...document.querySelectorAll(".navitem")].find((b) => b.textContent.includes(name)).click();
    }, tab);
    if (view) await page.evaluate((name) => {
      [...document.querySelectorAll(".view-link")].find((b) => b.textContent.toLowerCase() === name.toLowerCase()).click();
    }, view);
    await pause(1000);
    const text = await page.$eval("main", (m) => m.innerText);
    if (/NaN|undefined|Something went wrong/.test(text)) errors.push(`${tab} ${view ?? ""} shows a broken value`);
  };
  for (const tab of TABS) {
    await open(tab);
    const views = await page.$$eval(".view-link", (links) => links.map((l) => l.textContent));
    for (const view of views.slice(1)) await open(tab, view);
  }
  const started = Date.now();
  await open("Freedom", "When Can I Retire?");
  await page.waitForFunction(() => !document.querySelector("main .spinner")
    && !document.querySelector(".verdict-advice")?.innerText.includes("Working"),
    { timeout: 240_000 });
  console.log(`Freedom finished in ${Math.round((Date.now() - started) / 1000)} s`);
  console.log(await page.$eval(".verdict", (v) => v.innerText));
  await page.screenshot({ path: `${out}/freedom.png` });

  await open("Assumptions", "You");
  await page.evaluate(() => [...document.querySelectorAll("label")]
    .find((f) => /plan with a spouse/i.test(f.textContent)).querySelector("input").click());
  // turning it on brings the partner's own view in
  await page.waitForFunction(() => [...document.querySelectorAll(".view-link")].some((b) => b.textContent === "Partner"));
  await open("Assumptions", "Partner");
  await open("Overview");
  // This milestone needs the partner; the headline needs the engine to have run with one.
  await page.waitForFunction(() => /your medicare starts/i.test(document.querySelector(".milestones")?.innerText)
    && document.querySelector(".answer-headline").getAttribute("aria-busy") !== "true", { timeout: 60_000 });
  console.log(`As a couple: ${await page.$eval(".answer", (a) => a.innerText)}`);

  // Stop the engine under the app. It should say so, start it again, and catch up.
  if (process.platform === "win32") {
    execSync("taskkill /IM fire-server.exe /T /F");
    await page.click('[aria-label="Retire a year later"]');
    await page.waitForSelector(".problem-banner", { timeout: 20_000 });
    await page.waitForFunction(() => !document.querySelector(".problem-banner")
      && /\d%/.test(document.querySelector(".plan-status-rate").textContent), { timeout: 60_000 });
    console.log("The app restarted a stopped engine");
  }
} finally {
  // the couple's Overview, or wherever it stopped
  await page.screenshot({ path: `${out}/last.png` }).catch(() => {});
}
await browser.disconnect();
if (errors.length) {
  console.error(errors.join("\n"));
  process.exit(1);
}
