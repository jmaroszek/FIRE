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

// Each shot frames the listed cards: a title, "heroes" for the first row of headline
// numbers, or "heroes 2" for the second. "window" is the whole app.
const SHOTS = {
  Overview: [["overview-00", "window"]],
  Freedom: [
    ["freedom-00-overview", "window"],
    ["freedom-01-coast-fire", "Coast FIRE", "FIRE Number", "Plan Success"],
    ["freedom-02-when-can-i-retire", "When Can I Retire?"],
    ["freedom-03-sensitivity-analysis", "Sensitivity Analysis", "Success Surface"],
    ["freedom-04-paths-that-run-short", "Paths That Run Short", "Median Shortfall", "Bridge Draw Rate"],
    ["freedom-05-survival-curve", "Survival Curve", "When Plans Fail"],
    ["freedom-06-realized-spending", "Realized Spending"],
    ["freedom-07-retirement-bridge-tiles", "heroes"],
    ["freedom-08-bridge-confidence-can-you-reach-59", "Bridge Confidence: Can You Reach 59½?"],
    ["freedom-09-history", "Tested Against Actual History"],
    ["freedom-10-estate-above-your-legacy", "Estate Above Your Legacy", "Years Of Spending Unspent", "Portfolio Growth In Retirement"],
    ["freedom-11-over-saving-frontier", "Over-Saving Frontier"],
    ["freedom-12-spending-and-satisfaction", "Spending and Satisfaction"],
    ["freedom-13-ending-net-worth-distribution", "Ending Net Worth Distribution"],
    ["freedom-crash-test-populated", "Retire Into A Crash"],
  ],
  Assumptions: [
    ["assumptions-00-overview", "window"],
    ["assumptions-01-profile", "Profile", "Market Model"],
    ["assumptions-02-advanced", "Advanced Settings"],
    ["assumptions-03-assumptions-summary", "Assumptions Summary"],
  ],
  "Cash Flow": [
    ["cashflow-01-section-1", "heroes"],
    ["cashflow-02-income", "Income"],
    ["cashflow-03-expenses", "Expenses"],
    ["cashflow-04-life-events", "Life Events"],
    ["cashflow-05-income-shock-stress-test", "Income Shock Stress Test", "Max Sustainable Spending"],
    ["cashflow-06-section-6", "heroes 2"],
    ["cashflow-07-social-security", "Social Security"],
    ["cashflow-08-spending-strategy", "Spending Strategy"],
  ],
  Accounts: [
    ["accounts-01-net-worth", "Net Worth", "Accounts"],
    ["accounts-02-debt-liabilities", "Debt & Liabilities"],
    ["accounts-03-contribution-waterfall", "Contribution Waterfall", "Withdrawal Policy"],
    ["accounts-04-projected-account-flows", "Projected Account Flows"],
    ["accounts-06-allocation-glidepath", "Allocation & Glidepath"],
    ["accounts-07-account-balances-by-pool", "Account Balances By Pool"],
    ["accounts-08-maximum-drawdown", "Maximum Drawdown"],
    ["accounts-09-liquidity-penalty-free-assets-by-source", "Liquidity: Penalty-Free Assets By Source"],
    ["accounts-10-roth-conversion-ladder", "Roth Conversion Ladder"],
  ],
  Housing: [
    ["housing-01-your-home", "Your Home"],
    ["housing-02-home-value-mortgage-equity", "Home Value, Mortgage & Equity", "Net Worth With Home Equity"],
    ["housing-03-rent-vs-buy", "Rent vs Buy"],
  ],
  Healthcare: [
    ["healthcare-00-overview", "window"],
    ["healthcare-01-net-cost", "Net Healthcare Cost"],
  ],
  Taxes: [
    ["taxes-01-lifetime-tax", "Lifetime Tax", "Effective Lifetime Tax Rate", "Tax Saved By The Ladder"],
    ["taxes-02-taxes-over-time", "Taxes Over Time"],
    ["taxes-03-projected-rmds", "Projected RMDs", "Traditional Over-Funding"],
    ["taxes-04-tax-law-stress-tcja-sunset", "Tax-Law Stress (TCJA Sunset)"],
  ],
  Compare: [
    ["compare-01-saved-runs", "Saved Runs"],
    ["compare-02-scenario-details", "Scenario Details"],
    ["compare-03-success-probability-vs-retirement-age", "Success Probability vs Retirement Age", "Share Of Paths Still Funded"],
    ["compare-04-bridge-confidence-side-by-side", "Bridge Confidence Side By Side"],
    ["compare-05-median-net-worth", "Median Net Worth", "Ending Net Worth Distribution"],
    ["compare-06-enjoyment-weighted-spending", "Enjoyment-Weighted Spending"],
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
    && !/Computing…|Simulation pending/.test(document.querySelector("main").innerText), { timeout: 120_000 });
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
  const find = (part) => {
    const hero = part.match(/^heroes ?(\d*)$/);
    if (hero) return document.querySelectorAll("main .hero-row")[Number(hero[1] || 1) - 1];
    return [...document.querySelectorAll("main .card")].find((card) => {
      const title = card.querySelector("h3")?.cloneNode(true);
      title?.querySelectorAll("*").forEach((n) => n.remove());
      return title?.textContent.trim() === part;
    });
  };
  const boxes = wanted.map((part) => {
    const element = find(part);
    if (!element) throw new Error(`no card called ${part}`);
    return element.getBoundingClientRect();
  });
  const x = Math.min(...boxes.map((b) => b.left)), y = Math.min(...boxes.map((b) => b.top));
  return { x: x + scrollX, y: y + scrollY,
    width: Math.max(...boxes.map((b) => b.right)) - x, height: Math.max(...boxes.map((b) => b.bottom)) - y };
}, parts);

const VIEW = { width: 1440, height: 1000, deviceScaleFactor: 2 };

async function shoot(page, [name, ...parts]) {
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
  const wanted = shots.filter(([name]) => name.includes(only));
  if (!wanted.length) return;
  await page.setViewport(VIEW);
  await press(page, ".navitem", label);
  if (wanted.some(([name]) => name.includes("crash"))) {
    await settle(page);
    await press(page, "main button", "Run Crash Test");
  }
  await settle(page);
  for (const shot of wanted.filter((s) => s[1] === "window")) await shoot(page, shot);
  await page.evaluate(() => document.querySelectorAll("main > * > details.card").forEach((d) => { d.open = true; }));
  // Lay the whole page out at once, so cropping never scrolls under the top bar.
  const height = await page.evaluate(() => document.documentElement.scrollHeight);
  await page.setViewport({ ...VIEW, height: Math.min(height + 20, 8000) });
  await settle(page);
  for (const shot of wanted.filter((s) => s[1] !== "window")) await shoot(page, shot);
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

  if ("taxes-rmd-bomb".includes(only)) {
    const bomb = await browser.newPage();
    await open(bomb, "RMD Bomb");
    await tab(bomb, "Taxes", [["taxes-rmd-bomb", "Projected RMDs", "Traditional Over-Funding"]]);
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
        [...row.querySelectorAll("button")].find((b) => b.textContent === "Add To Compare").click();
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
