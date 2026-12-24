# How FIRE looks

One quiet surface, one muted blue-grey, and space in place of lines. Every tab uses the same parts.

## Rules

- **Words.** Sentence case everywhere: "Cash flow", "Success at each retirement age". Keep capitals for names such as Roth IRA, Medicare and Social Security. Say it once, briefly. Anything longer goes behind an info mark.
- **Color.** Never write a color in a component or a tab's CSS. Name a role from `src/styles/tokens.css`, such as `var(--muted)`. For a lighter version use `tint("var(--series-1)", 20)` from `src/theme.ts`.
- **Meaning.** Green, amber and red (`--good`, `--close`, `--bad`) are only for how well the plan does. An account keeps its color on every tab (`--brokerage`, `--traditional`, `--roth`, `--hsa`, `--cash`).
- **Buttons.** At most one `primary` button on a screen. Others are plain or `ghost`. Symbols come from `<Icon>`, never from text characters.
- **Shape.** A card holds one subject and never sits inside another card. A list of settings is a `Group` of `Row`s, with the name on the left and the control on the right.
- **Size.** Use the five sizes in the tokens file: small, body, heading, figure and title.
- **Motion.** Short and small: `--quick` for a hover, `--settle` for something that opens.

## Charts

- One question for each chart, answered by its title or by a figure above it.
- One scale for each chart. Two measures of different kinds are two charts.
- A single series is `--series-1`. More series take `--series-2` to `--series-7` in order, and keep them when others are hidden.
- Leave out axis titles when the title and the units already say it.
- `SeriesChart` names its lines at their right ends when they fit. Otherwise `Plot` draws a key above the chart, and pressing a name hides that series.
- Mark an age with `ageMark` and a target with `levelMark`, so that every mark looks the same.

## Where things are

| What | File |
| --- | --- |
| Colors, sizes, corners and shadows, dark and light | `src/styles/tokens.css` |
| Shared controls and layout | `src/styles.css` |
| One tab's own layout | `src/styles/<tab>.css`, or beside the tab |
| Cards, fields, rows and switches | `src/components/ui.tsx` |
| Chart base, key and marks | `src/components/chartShared.tsx` |
