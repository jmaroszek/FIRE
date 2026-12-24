// Retake every screenshot in docs/img from the three plans in docs/demo-plans.
//
// Start the engine on an EMPTY data folder, so your own plans stay out of the pictures,
// and the dev server next to it:
//   FIRE_DATA_DIR=<empty folder> python server/main.py
//   npm run dev
//   CHROME_PATH=<chrome> node scripts/capture_screenshots.mjs [name filter]
import fs from "node:fs";
import path from "node:path";
import puppeteer from "puppeteer-core";

const CHROME = process.env.CHROME_PATH || "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const APP = "http://localhost:1420";
const ENGINE = "http://127.0.0.1:8765";
const OUT = path.resolve("docs/img");
const only = process.argv[2] ?? "";
const pause = (ms) => new Promise((done) => setTimeout(done, ms));
const plan = (file) => JSON.parse(fs.readFileSync(`docs/demo-plans/${file}.json`, "utf8"));

const PLANS = [
  { ...plan("demo"), note: "Baseline: retire at 50 on a $45k lifestyle, with a 12% Roth conversion ladder." },
  { ...plan("barista-fire"), note: "Leave the main career at 45 and work part-time until 59, on a slightly leaner budget." },
  { ...plan("fat-fire"), note: "A larger retirement budget, paid for with six more working years." },
];
const rmdBomb = {
  ...plan("demo"), name: "RMD Bomb",
  conversion_rule: { ...plan("demo").conversion_rule, bracket_top: "std_deduction" },
};

// Each shot is [name, view, ...cards]. It frames the cards with those titles, the whole view
// when none are listed, or the app window for "window".
const SHOTS = {
  Overview: [["overview-00", null, "window"]],
  Freedom: [
    ["freedom-01-when", "When Can I Retire?", "window"],
    ["freedom-02-matters", "What Matters Most"],
    ["freedom-03-shortfall", "What Could Go Wrong", "figures", "Share Of Futures Still Funded", "When The Money Runs Out"],
    ["freedom-04-history", "What Could Go Wrong", "If You Had Started In"],
    ["freedom-05-flexible-spending", "What Could Go Wrong", "How Far Flexible Spending Moves"],
    ["freedom-06-bridge", "Before 59½", "figures", "Money You Can Reach Without A Penalty"],
    ["freedom-07-crash", "Before 59½", "If Markets Crash As You Retire"],
    ["freedom-08-another-year", "Working Too Long?", "figures", "What Another Year Of Work Buys"],
    ["freedom-09-left-over", "Working Too Long?", "What Is Left At 90"],
    ["freedom-10-enjoyment", "Working Too Long?", "Spending While You Can Enjoy It"],
  ],
  Assumptions: [
    ["assumptions-01-you", "You"],
    ["assumptions-02-markets", "Markets"],
    ["assumptions-03-summary", "Summary"],
  ],
  "Cash Flow": [
    ["cashflow-01-timeline", "Timeline", "window"],
    ["cashflow-02-social-security", "Social Security"],
    ["cashflow-03-retirement-spending", "Retirement Spending"],
    ["cashflow-04-pay-stops", "If Pay Stops"],
  ],
  Accounts: [
    ["accounts-01-balances", "Balances"],
    ["accounts-02-saving", "Saving"],
    ["accounts-03-investments", "Investments"],
    ["accounts-04-withdrawals", "Withdrawals"],
    ["accounts-05-conversions", "Roth Conversions"],
  ],
  Housing: [
    ["housing-01-home", "Your Home"],
    ["housing-02-equity", "Equity"],
    ["housing-03-loans", "Compare Loans"],
    ["housing-04-rent-or-buy", "Rent Or Buy"],
  ],
  Healthcare: [["healthcare-01-overview", null]],
  Taxes: [
    ["taxes-01-overview", "Overview"],
    ["taxes-05-without", "Overview", "Tax Each Year"],
    ["taxes-02-required", "Required Withdrawals", "figures", "Required Withdrawals And Your Spending"],
    ["taxes-04-law", "If Taxes Rise"],
  ],
  Compare: [
    ["compare-01-runs", "Side By Side", "Saved Runs"],
    ["compare-02-side-by-side", "Side By Side", "What Is Different"],
    ["compare-03-charts", "Charts", "Success At Each Retirement Age", "Share Of Futures Still Funded", "Net Worth", "What Is Left At The End"],
    ["compare-04-before-59", "Charts", "Before 59½"],
    ["compare-05-enjoyment", "Charts", "Spending While You Can Enjoy It"],
  ],
};

const put = async (scenario) => {
  const { note: _note, ...body } = scenario;
  const r = await fetch(`${ENGINE}/scenarios/${encodeURIComponent(body.name)}`, {
    method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
  if (!r.ok) throw new Error(`could not save ${body.name}: ${r.status}`);
};

const settle = async (page) => {
  await pause(700);
  await page.waitForFunction(() => !document.querySelector("main .spinner")
    && !/Working/.test(document.querySelector(".verdict-advice, .answer-headline")?.innerText ?? "")
    && ![...document.querySelectorAll("main .figures dd")].some((d) => d.textContent === "…"), { timeout: 120_000 });
  await pause(1200);
};

const open = async (page, name) => {
  await page.evaluateOnNewDocument((n) => localStorage.setItem("fire:lastProfile", n), name);
  await page.goto(APP, { waitUntil: "networkidle2" });
  await page.waitForFunction(() => /\d%/.test(document.querySelector(".plan-status-rate")?.textContent ?? ""),
    { timeout: 60_000 });
};

const press = (page, selector, text) => page.evaluate((sel, t) => {
  const button = [...document.querySelectorAll(sel)].find((b) => b.textContent.trim().includes(t));
  if (!button) throw new Error(`no ${sel} says ${t}`);
  button.click();
}, selector, text);

const frame = (page, parts) => page.evaluate((wanted) => {
  const find = (part) => (part === "figures" ? document.querySelector("main .figures")
    : [...document.querySelectorAll("main .card")].find((card) => {
      const title = card.querySelector("h3")?.cloneNode(true);
      title?.querySelectorAll("*").forEach((n) => n.remove());
      return title?.textContent.trim() === part;
    }));
  const boxes = (wanted.length ? wanted.map((part) => {
    const element = find(part);
    if (!element) throw new Error(`no card called ${part}`);
    return element;
  }) : [...document.querySelectorAll("main .stack > *")].slice(1)).map((e) => e.getBoundingClientRect());
  // a little room around it, so that figures without a card do not touch the edge
  const room = 16;
  const x = Math.min(...boxes.map((b) => b.left)) - room, y = Math.min(...boxes.map((b) => b.top)) - room;
  return { x: x + scrollX, y: y + scrollY,
    width: Math.max(...boxes.map((b) => b.right)) + room - x, height: Math.max(...boxes.map((b) => b.bottom)) + room - y };
}, parts);

const VIEW = { width: 1440, height: 1000, deviceScaleFactor: 2 };

async function shoot(page, [name, , ...parts]) {
  const file = path.join(OUT, `${name}.png`);
  if (parts[0] === "window") {
    await page.setViewport(VIEW);
    await page.evaluate(() => scrollTo(0, 0));
    await pause(800);
    await page.screenshot({ path: file });
  } else {
    await page.screenshot({ path: file, clip: await frame(page, parts), captureBeyondViewport: true });
  }
  console.log(name);
}

async function tab(page, label, shots) {
  let open;
  for (const shot of shots.filter(([name]) => name.includes(only))) {
    const [name, view, first] = shot;
    if (open !== view) {
      open = view;
      await page.setViewport(VIEW);
      await press(page, ".navitem", label);
      if (view && await page.$(".view-link")) await press(page, ".view-link", view);
      await settle(page);
    }
    if (name.includes("crash")) {
      await press(page, "main button", "Run The Test");
      await settle(page);
    }
    if (name.includes("without")) {
      await press(page, ".seg button", "Without Conversions");
      await settle(page);
    }
    if (first !== "window") {
      // Lay the whole page out at once, so cropping never scrolls under the top bar.
      const height = await page.evaluate(() => document.documentElement.scrollHeight);
      await page.setViewport({ ...VIEW, height: Math.min(height + 20, 8000) });
      await settle(page);
    }
    await shoot(page, shot);
  }
}

fs.mkdirSync(OUT, { recursive: true });
const browser = await puppeteer.launch({
  executablePath: CHROME, headless: true, args: ["--no-sandbox", "--force-color-profile=srgb"], defaultViewport: VIEW,
});
try {
  if ("setup-00".includes(only)) {
    const fresh = await browser.newPage();
    await fresh.goto(APP, { waitUntil: "networkidle2" });
    if (await fresh.$(".setup-card")) {
      await pause(500);
      await (await fresh.$(".setup-card")).screenshot({ path: path.join(OUT, "setup-00.png") });
      console.log("setup-00");
    } else console.warn("setup-00 skipped: the data folder is not empty");
    await fresh.close();
  }
  for (const p of [...PLANS, rmdBomb]) await put(p);

  const demo = await browser.newPage();
  await open(demo, "Demo");
  for (const [label, shots] of Object.entries(SHOTS)) {
    if (label !== "Compare") await tab(demo, label, shots);
  }
  await demo.close();

  if ("taxes-03-rmd-bomb".includes(only)) {
    const bomb = await browser.newPage();
    await open(bomb, "RMD Bomb");
    await tab(bomb, "Taxes", [["taxes-03-rmd-bomb", "Required Withdrawals", "figures", "Required Withdrawals And Your Spending"]]);
    await bomb.close();
  }

  if ([...SHOTS.Compare.map(([name]) => name), "compare-save-run-prompt"].some((name) => name.includes(only))) {
    const page = await browser.newPage();
    const saved = await (await fetch(`${ENGINE}/compare-runs`)).json();
    for (const p of PLANS) {
      if (saved.some((run) => run.name === p.name)) continue;
      await open(page, p.name);
      await press(page, ".overflow button", "⋯");
      await press(page, ".overflow-menu button", "Save Run");
      await page.waitForSelector(".save-run-modal");
      await page.$eval(".save-run-modal input", (input) => input.select());
      await page.type(".save-run-modal input", p.name);
      await page.type(".save-run-modal textarea", p.note);
      if (p === PLANS[0]) {
        await (await page.$(".save-run-modal")).screenshot({ path: path.join(OUT, "compare-save-run-prompt.png") });
        console.log("compare-save-run-prompt");
      }
      await press(page, ".modal-actions button", "Save Run");
      await page.waitForFunction(() => !document.querySelector(".save-run-modal"), { timeout: 120_000 });
    }
    // Oldest first, so the Demo gets the first color.
    const runs = await (await fetch(`${ENGINE}/compare-runs`)).json();
    await open(page, "Demo");
    await press(page, ".navitem", "Compare");
    for (const run of runs.filter((r) => !r.active)) {
      await page.waitForSelector(".saved-run");
      await page.evaluate((name) => {
        const row = [...document.querySelectorAll(".saved-run")]
          .find((r) => r.querySelector(".saved-run-title").textContent.includes(name));
        row.querySelector(".run-check").click();
      }, run.name);
      await pause(1500);
    }
    for (let runs = [{}]; runs.some((r) => !r.sweep || r.mcNumber == null); await pause(1000))
      runs = await (await fetch(`${ENGINE}/compare-runs`)).json();
    await tab(page, "Compare", SHOTS.Compare);
    await page.close();
  }
} finally {
  await browser.close();
}
