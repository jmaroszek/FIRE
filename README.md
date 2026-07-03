# FIRE — a retirement-planning engine you can argue with

*When can I actually afford to stop working — and how confident should I be in that answer?*

That question is deceptively hard. A spreadsheet can tell you that 25 times your
expenses "should" last forever at a 4% withdrawal rate, but it can't tell you what
happens if the market drops the year you retire, how you'll pay the bills for the
fifteen years before you can touch a 401(k) without penalty, or how much of your
Social Security check the IRS will quietly claw back three decades from now. Those
interactions are where early-retirement plans actually succeed or fail.

**FIRE** is a desktop app that models all of it. You describe your financial life —
income, spending, accounts, taxes, a house, healthcare — and it runs a thousand
simulated futures against a century and a half of real market history, then tells
you the *range* of outcomes: not "you'll have $2.1M," but "you succeed in 90% of
futures, and here's what the other 10% look like."

![The Freedom tab — the retirement verdict](docs/img/freedom-00-overview.png)

It is deliberately **not** a budgeting app. Your budget is an *input*, not the
product. The product is a decision: retire at 50 with a comfortable margin, or work
two more years and spend more freely, or retire now and accept a thinner cushion —
each with a probability attached.

---

## Who this is for

I built FIRE to answer my own early-retirement question with the rigor I'd want from
a financial model at work rather than the false precision of a compound-interest
calculator. This documentation is written for two audiences at once: **family and
friends** who want to understand what the tool does and why it's trustworthy, and
**recruiters and engineers** who want to see how it's built. It stays high-level
where it can and gets technical where that's the interesting part.

Everything you'll see is a single built-in **Demo** profile — a 32-year-old earning
about $125k a year, saving 56% of their take-home pay, and aiming to retire at 50.
Every chart in these pages is live Monte Carlo output, captured straight from the
running app.

---

## How the app is organized

The interface follows the shape of the decision itself — a left-to-right journey
from *what you assume* to *what you decide*:

| Stage | Tabs | The question it answers |
|-------|------|-------------------------|
| **Setup** | Assumptions | What must I take as given — markets, inflation, my own profile? |
| **Plan** | Cash Flow · Accounts · Housing · Healthcare · Taxes | Where does the money come from, where does it live, and what does it cost? |
| **Decide** | Freedom · Compare | Can I retire, when, and how does this plan stack up against the alternatives? |

A defining design choice: **inputs live next to the charts they drive.** Your salary
sits on the same tab as your savings-rate readout; the Roth-conversion ladder sits
next to the liquidity chart it feeds. There's no giant settings form — every tab is a
self-contained workbench for one question.

---

## Read in this order

These pages are a guided tour. We start at the finish line — the payoff — because
once you've seen what the app concludes, the careful bookkeeping that produces it is
far more interesting.

1. **[The Payoff — Freedom & Compare](docs/01-the-payoff.md)** — the retirement
   verdict: success probability, the earliest safe age, and weighing plans side by side.
2. **[Building the Plan — Assumptions, Cash Flow & Accounts](docs/02-building-the-plan.md)** —
   the inputs and structure behind the numbers.
3. **[The Specialist Tabs — Housing, Healthcare & Taxes](docs/03-specialist-tabs.md)** —
   three domains detailed enough to earn their own modeling.
4. **[The Financial Modeling](docs/04-financial-modeling.md)** — the concepts: Monte
   Carlo, index-investing philosophy, the 4% rule, sequence risk, and the tax machinery.
5. **[Under the Hood](docs/05-under-the-hood.md)** — the engineering: a Python
   simulation engine, a local sidecar, and a React desktop shell.
6. **[Assumptions & Limitations](docs/06-assumptions-and-limitations.md)** — the full
   register of every simplifying assumption, and what to keep in mind acting on it.

*If you only read one page, read [The Payoff](docs/01-the-payoff.md).*

---

## For developers

The stack is a clean three-layer split — a pure Python simulation engine, a FastAPI
sidecar, and a React + TypeScript + Plotly frontend in a Tauri 2 desktop shell.
[Under the Hood](docs/05-under-the-hood.md) walks through the architecture and the
design decisions behind it.

```
engine/     pure Python simulation library (NumPy, fully vectorized)
server/     FastAPI sidecar wrapping the engine
src/        React + TypeScript + Plotly frontend (Zustand store)
src-tauri/  Tauri 2 desktop shell
```

**Setup (once)**

```powershell
conda create -n fire python=3.13 numpy pandas
conda activate fire
pip install fastapi "uvicorn[standard]" pydantic pytest httpx
pip install -e engine
npm install
```

**Run (dev)**

```powershell
# terminal 1 — engine sidecar
conda activate fire
python server/main.py

# terminal 2 — app (Tauri window)
npm run tauri dev
#   or browser-only: npm run dev  ->  http://localhost:1420
```

**Tests**

```powershell
python -m pytest engine/tests server   # 200+ Python tests
npm test                               # TypeScript tests (vitest)
```

**Annual maintenance.** Each November, refresh `engine/fire_engine/data/tax_data.json`
and `limits.json` with the IRS's new-year figures; occasionally run
`python engine/scripts/build_historical.py` to rebuild the Shiller dataset.

---

## License

Source-available under the [PolyForm Noncommercial License 1.0.0](LICENSE.md): use,
modify, and share it freely for any **noncommercial** purpose — personal use, study,
hobby projects. **Commercial use requires a separate license.**
