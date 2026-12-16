# Interface system

A monthly budget people check often and edit quickly. It should read like a ledger: plain, dense where it helps, and calm until money needs attention. References: YNAB, EveryDollar and Rocket Money.

## Color

- **Blue (`--primary`) is the only accent.** Primary buttons, links, the current place in the nav, focus rings and money spent (bars, the chart's spent series).
- **Green, amber and red mean money status and nothing else:** `--good` money left, `--warning` nearly spent, `--destructive` over or failing. Status always has words or a minus sign with it, never color alone.
- **Orange (`--chart-budget`) appears only in the chart.** Chart colors were checked for color-blind separation; recheck them if they change.
- Surfaces are neutral: `background`, `card`, `muted`. No pastel tints, no colored icon tiles, no gradients.

## Hierarchy

- **One figure leads each page** (`Headline`): left to assign on Overview and Budget, cash on hand on Cash. The rest are a quiet line of labeled figures under it.
- Page titles are just the title. The nav already names the page, so no eyebrow label. Month pages put the month arrows beside the title, not a second month label.
- Section headings are plain `h2`s, optionally with a small muted icon (`CardHeading`).

## Money

- Lists of money are tables: name, Assigned, Spent, Available, right-aligned with `tabular-nums`. Headings appear from `sm` up; on phones, rows show "spent of assigned" under the name.
- **Available is the only colored thing in a row** (`AvailablePill`). Bars are 3px, blue, red only when over.

## Type and shape

- Inter for everything; Outfit (`font-display`) only for the page title and the lead figure.
- Radius 0.5rem: cards `rounded-xl`, buttons and inputs `rounded-lg`/`rounded-md`. Pills only for segmented toggles, choice chips and the floating Add cash button.
- Buttons transition exact properties and scale to 0.97 when pressed. Only the default variant is solid blue.
