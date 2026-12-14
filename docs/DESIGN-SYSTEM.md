# Design System — “Taller iluminado”

Visual and interaction specification for Inventory Desktop. The system comes
from the legacy GestiónStock UI. This document owns the desktop adaptation,
including the Colombian locale.

## Intent

- **Ambient working ground:** the shell uses a navy gradient with warm,
  steel, and blue glows plus a static grain tile.
- **Floating smoked navy rail:** the sidebar is translucent navy chrome,
  inset from the window edges.
- **Light glass panels:** content rides on light glass surfaces with a soft
  rim and shadow.
- **One accent:** yellow marks the brand and at most one marker per screen.
  Primary actions are near-black.
- **Restraint:** hierarchy comes from type scale, 1px rules, and translucent
  panels, not heavy shadows.

## Tokens

Token definitions live in [`frontend/src/index.css`](../frontend/src/index.css).
Keep the token names used by the legacy app and do not add parallel systems.
Styling is CSS Modules plus those tokens; Tailwind is not used.

Legacy aliases (`--bg`, `--radius`, semantic colors) stay until every page is
migrated. Do not add a second token for a value that already exists.

## Typography

- UI: **Satoshi**.
- Data/code: **DM Mono**.
- No 700 weight in app UI.
- Sentence case. No uppercase tracked labels.
- Numeric values use `font-variant-numeric: tabular-nums`.

| Role | Size | Weight |
|---|---|---|
| Meta, labels, table headers | 12px | 400–500 |
| Body, table cells, nav | 14px | 400–500 |
| Section/card titles | 16px | 600 |
| Secondary KPI | 22px | 500 |
| Page title | 24px | 600 |
| Lead KPI / receipt total | 30px | 500 |

## Surfaces

| Surface | Exposure | Border | Radius | Shadow |
|---|---|---|---|---|
| Card/panel, filter bar | Lit | 1px steel hairline | 12px | rim + soft glass shadow |
| Table card | Lit dense | 1px steel hairline | 12px | rim + soft glass shadow |
| KPI strip | Lit, one smoked lead cell | 1px steel hairline | 12px | rim + soft glass shadow |
| Control | Solid light | 1px `--control-border` | 8px | none |
| Badge/chip | Solid light | none | 4px | none |
| Dropdown/popover, calendar | Overlay | 1px steel hairline | 8px | `--glass-overlay-shadow` |
| Modal | Overlay | 1px steel hairline + top light | 16px | `--glass-overlay-shadow` |
| Item card | Solid light, never glass-on-glass | 1px `--glass-panel-border` | 8px | none |
| Receipt / total band | Smoked | 1px smoked hairline | 12px | glass rim |
| Sidebar rail / mobile top bar | Smoked chrome | 1px smoked hairline | 20 / 0 | soft shadow |
| Mobile navigation sheet | Lit overlay | 1px right steel hairline | 0 | `--glass-overlay-shadow` |

Glass panels share one soft shadow; only overlays float.

Text directly on the shell uses `--dark-ink-1`/`--dark-ink-2`. `--ink-*` is
valid only on a light glass panel, a control, or a table header. No section
heading, control, or message sits on the shell in `--ink-*`.

### Glass material

The rail and the content cards are one material at three exposures:
**smoked** for chrome and inlays, **lit** for content, **overlay** for
floating surfaces. Values live in the `--glass-*` tokens
(`--glass-panel-*`, `--glass-chrome-*`, `--glass-overlay-*`,
`--glass-dark-*`, `--glass-popover-*`, `--glass-sheen`); do not add a
parallel set.

- One edge and one top light: the same steel hairline on every exposure
  (`--glass-panel-border`, `--glass-chrome-border`) plus a 1px top-only
  highlight (`--glass-panel-highlight`, `--glass-rim`), never a full inner
  outline.
- One sheen direction, one sheen per surface (`--glass-sheen`).
- Exposure is a legibility budget, not a style choice: lit content stays in
  the 90–97% opacity band at 125% saturation, never 150%, so the glows do not
  stain the cards; smoked chrome and overlays reuse the material darker
  (`--glass-chrome-*`, `--glass-dark-*`, `--glass-overlay-*`,
  `--glass-popover-*`).

Radius ladder: `4 / 8 / 12 / 16 / 20` — 4 chips, 8 controls and item cards,
12 cards and tables, 16 modals, 20 the rail. No other values.

Fallbacks make each fill opaque and drop blur and sheen while edge, top
light, radius, and ink stay; the table header and pinned column remain
opaque, and the pinned column never samples what scrolls under it.

Contrast stays AA: `--ink-*` on lit glass, `--dark-ink-*` on smoked. The
tertiary ink is below AA and stays decorative only.

## Accent

Yellow is limited to:

- the sidebar brand mark;
- at most one marker per screen (today’s point, selected day);
- the sale/order receipt total.

It is not used for active nav pills, page-header underlines, selected
options, KPI values, or filled page buttons.

## Status colors

| Surface | Pending | Attention | Complete |
|---|---|---|---|
| Sale payment | neutral | amber | green |
| Sale delivery | neutral text | amber text | green text |
| Purchase order | neutral | sent = blue | received = green |
| Order payment | neutral text | — | green text |
| Stock | — | “Bajo mínimo” amber | blank |
| Zero stock | — | “Sin stock” red | — |

Pending is never red. Debt money is red only when greater than zero.

Amber text uses `--warning-ink` (`#A34708`), which is AA on `--warning-bg` and
on the translucent table card. Do not use it for bare text on the shell; that
surface takes the dark ink scale.

## Layout

### Desktop

- Ambient navy shell.
- Floating rail: 232px expanded, 80px collapsed, inset 12px, 20px radius.
- Nav groups: **Operación** and **Directorio**.
- 40px nav rows; neutral white active pill.
- User well at the bottom.
- Collapse state persists in `localStorage.sidebarCollapsed`.
- Main content sits above the ambient layers and never causes page-level
  horizontal scroll.

### Titled, filtered table section

A page-level section heading sits on the shell in `--dark-ink-1` (16px / 600),
above the glass filter bar, above an untitled table card. Do not move the
heading into the card while the filter bar stays outside: the filters would
then sit above the title of the thing they filter. The heading → filter bar →
table order is the documented anatomy.

### Mobile / narrow window

- 56px top bar with a 44px menu button.
- Sidebar becomes a sheet with a scrim and body scroll lock.
- Closes on route change, Escape, scrim click, or close button.
- Focus returns to the menu button.
- 16px gutters; 44px touch targets.
- Tables become two-line rows or scroll inside their card.

## Forms

- Grid: one column below 1024px; `3fr 2fr` above (content left, sticky rail).
- The sale page is the exception: it uses a fixed rail — 320px between
  1024 and 1279px, 360px from 1280px — because the receipt total has a hard
  minimum width. The rail width is a fixed value, never a ratio.
- Section cards: light glass, 12px radius, rim + shadow.
- Labels: 14px / 500.
- Controls: 36–44px tall, opaque white, 1px `--control-border` border, 8px radius.
- Focus: 2px neutral ink ring, no halo. Yellow is a brand and data color
  only and is never used as a focus signal.
- One filled near-black primary action per view.
- One anchor per view: the primary action appears once in the DOM, next to
  the content it commits. On the sale page `Guardar Venta` is the last
  element of the sticky rail and `Cancelar` stays in the page header.
- Section saves/cancels are ghost.
- Destructive actions live in a bottom **Zona de riesgo** card, never beside
  Save.
- Item cards: solid white, 1px border, 8px radius, no shadow, no accent edge.
- Pending item: dashed neutral. Error item: red border and red text.
- Receipt: navy glass on desktop; light glass with a navy total band below
  1024px. Total is 30px yellow and stacks over its label — label above,
  value below, right-aligned — so it cannot overflow a narrow rail.

## Data tables

- Header: solid `--table-head-bg`, 12px / 500, sticky, 1px bottom rule.
- Rows: transparent, 14px, 44px comfortable / 40px compact, 1px dividers.
- Hover: `--table-row-hover`.
- Numbers: right-aligned, tabular.
- Two-line cells: 14px ink + 12px meta.
- Identity column: a dedicated id column, not a stacked id + date cell. When
  the column header already names the entity, the cell shows `#<id>` (`Venta`
  header + `#123`); the header carries the noun, so the cell does not repeat
  it. A composed cell with no entity header keeps the noun. The line is 14px /
  500 `--ink-1`, tabular, no underline at rest, `--ink-3` underline on
  hover/`focus-visible` with `text-underline-offset: 2px`. The number is a
  real `button`, never text with a click handler. When the row also navigates,
  the control stops propagation so one activation produces one route.
- Date column: its own cell. `DD/MM/YYYY HH:mm` at 12px DM Mono `--ink-meta`,
  `white-space: nowrap`, 152px. Date-only `DD/MM/YYYY` uses the same type at
  104px. Never stack the date under the id.
- Column sizing: a column is as wide as its longest line plus 32px padding.
  The id column is 84px; the timestamp column is 152px; the date-only column
  is 104px.
- Pinned first column: solid `--table-pinned-bg`, right rule. The pinned
  column is the id column, never the date column.
- Stock: 3px `StockMeter` above the minimum line.
- Loading: static `--skeleton-bg` bars, no pulse. The bar must stay visible on
  the card, not merge with it.
- Empty/error: keep the frame; show a message and a retry action. When the
  table already sits inside a card, the state renders bare inside that frame —
  never a second panel with its own border, radius, and background.
- A timestamp (`DD/MM/YYYY HH:mm`) is one line at 12px DM Mono and needs a
  152px column; a table with free-text columns keeps a 1040px minimum so they
  are not squeezed. Timestamps never wrap or split into a date line and a
  time line.

## Identifiers

One noun per entity, number after `#`, no zero padding. The noun lives in the
column header when there is one; composed and non-table contexts carry it in
the string.

| Context | Visible string |
|---|---|
| Table with an entity header | header `Venta` + cell `#123` |
| Table with an entity header | header `Pago` + cell `#7` |
| Table with an entity header | header `Pedido` + cell `#45` |
| Breadcrumb, receipt, modal subline, badge, confirmation, accessible name | `Venta #123`, `Pago de deuda #7`, `Pedido #45` |
| Client | name plus `CC <cédula>`; no record number |
| Sale payment ledger row | no number surfaced |

- A table cell shows `#<id>` only when its column header already names the
  entity; header + cell read as `Venta #123`. Tables use separate id and
  `Fecha` columns, never a stacked id + date cell.
- A composed/non-table context uses the noun: detail breadcrumb, receipt meta,
  modal subline, relation badge, delete confirmation, and accessible name.
- A bare `#7` outside a labeled table, or a second synonym (`Pago #7`), is a
  defect. The payment is `Pago de deuda #7` wherever the noun is present.

## Card list rows

- A card body may be a vertical list of label + right-aligned money rows
  (recognized pattern; Dashboard «Cuentas por cobrar» is the first use).
  Reuse list-row spacing, 1px dividers, `tabular-nums`, and
  `--destructive-ink` for debt amounts; do not invent per-card variants.
- Rows are read-only text (not links) unless the spec says otherwise; the card
  link in the header is the navigation affordance.
- No card-level total when the aggregate already lives in a KPI on the same
  page: the amount appears exactly once.

### Card header with a value rail

Use when a card's primary action acts on a single value (the client balance).

- Two columns at ≥1024px: fluid identity left (min 0), `max-content` right
  rail; 24px gap; top-aligned.
- The rail stacks label (12px / 500 `--ink-meta`), value (30px / 500 DM Mono,
  tabular, `clamp(22px, 4vw, 30px)`), then actions 12px below the value.
  Actions sit in one row with an 8px gap, right-aligned. The action row's
  right edge and the value's right edge share one line at the card padding.
- Action order is secondary first, primary last: ghost + icon (`Pencil` +
  `Editar cliente`) then the filled near-black primary (`Pagar deuda`). The
  icon + label pairing is allowed for in-card ghost actions.
- Below 1024px the card is one column in the order identity, value, actions;
  actions stay left-aligned in a row and become full-width 44px buttons below
  768px.
- When the value settles and the primary action no longer applies, remove it
  from the interaction and accessibility tree (never disable it) but reserve
  its width, so the remaining action keeps its horizontal and vertical
  position and nothing jumps.
- Loading mirrors the shape: identity lines left, one value-shaped bar
  (96 × 28) right, no button placeholders.

## KPI strip

- Columns are shape-driven: every card declares its unit (`money` or `count`),
  and the strip maps the unit sequence to a weighted template.
- Templates use `minmax(0, …)`: a px minimum could push the grid past its
  container and cause page-level horizontal scroll.
- `money-money-count-count` (Dashboard): `1.45fr 1.3fr 0.65fr 0.65fr`.
- `money-money-money-count` (Sales): `1.25fr 1.25fr 1.25fr 0.75fr`.
- `count-count-count-money` (Inventory): `0.75fr 0.75fr 0.75fr 1.25fr`.
- Money cells need about 190–210px of text width for a 15-character amount;
  count cells do not. Money always gets the wider track.
- Values never wrap: `white-space: nowrap`, and an overflow is clipped with an
  ellipsis inside the cell instead of widening the grid.
- The full formatted amount stays in the DOM (screen readers announce it) and
  the value carries a `title` with the same amount for pointer users. There is
  no `aria-label` and no compact money format.
- Value sizes are fluid: secondary `clamp(18px, …, 22px)`, lead
  `clamp(22px, …, 30px)`, always `tabular-nums` with `-0.01em` tracking.
- Cards are `justify-content: space-between`, so the four values share one
  baseline even when a label wraps to two lines. Labels are never shortened
  to avoid wrapping.
- Debt money is red (`--destructive-ink`) only while it is greater than zero,
  never for a count.
- One label line per card is the default. A qualifier rides in the label text
  itself, separated by `·` (Dashboard: «Valor del inventario · a precio de
  venta») and wraps within the existing anatomy; no second label line and no
  new anatomy until a ruling extends the KPI pattern.
- Below 1024px the strip drops to two columns; a lead card spans the first
  row and the other three sit in a three-column row.
- The loading skeleton uses the same shape and the same template, so the
  layout does not jump when the data lands.

## Components

Keep the legacy component names and behavior:

- `PageHeader`, `CommandBar`, `KpiStrip`, `DataCard`, `DataTable`,
  `Pagination`.
- `SearchSelect`, `FilterSelect`, `DateFilterInput`, `Dropdown`.
- `CreateFormModal`, `ConfirmDeleteModal`, `StockMeter`, `ErrorState`,
  `ErrorBoundary`.
- `ProductDropdown`, `AttributeTab`, `CardGridSkeleton`.
- Layout: `AppLayout`, sidebar, mobile sheet.

Dialogs:

- Portal, `role="dialog"`, `aria-modal`, `aria-labelledby`.
- Focus trap, Escape, initial focus, focus restore.
- Scrim uses `--scrim`; no app-wide backdrop blur.
- Close button has `aria-label="Cerrar"`.
- Header: title block top-aligned with the close button (`align-items:
  flex-start`); `padding-bottom: 12px`, `margin-bottom: 20px`, 1px
  `--glass-panel-border-soft` divider. Subline: `margin-top: 4px`,
  `line-height: 18px`. The 20px margin is the only space between the divider
  and the first content block; never add `padding-top` to the body.
- Height: `max-height: calc(100vh - 32px)` with `overflow-y: auto` so the
  dialog never exceeds the 16px scrim padding; the header scrolls with the
  content.

## Pages

The route table lives in [`frontend/src/App.tsx`](../frontend/src/App.tsx) and
is documented in [FRONTEND.md](FRONTEND.md#routing).

Preserve the existing breadcrumbs, page titles, KPI placement, filters, table
columns, empty copy, and button names. UI copy stays Spanish.

## Density

| Band | Gutter | Section | Card pad | Control | Row |
|---|---|---|---|---|---|
| Comfortable (≥900px height) | 24 | 24 | 20 | 36 | 44 |
| Compact (700–899) | 20 | 20 | 16 | 32 | 40 |
| Short (<700) | 16 | 16 | 14 | 32 | 36 |
| Mobile (<768) | 16 | 16 | 16 | 44 | 44 |

## Motion

- Every motion has a cause: a state change the user initiated or observed
  (open/close, add/remove, hover intent). No ambient or decorative loops.
- Motion never encodes information on its own; with `prefers-reduced-motion`
  and for non-visual users, nothing is lost — status, state, and content are
  carried by text and color, never by animation alone.
- Screenshots and diagrams in docs are cropped from the real UI; never shrink
  the whole app into a card.
- Transitions use the token scale only: hover/fast `--motion-fast`, overlays
  and dropdowns `--motion-base`, modals `--motion-slow`, sidebar `240ms` stays
  a named exception. Always `--ease-standard` or `--ease-out`; never
  `transition: all` or hardcoded durations/easings.
- Real words only where the story is: no decorative filler text in the KPI
  strip or tables; if a cell has no value, show `—`.
- No page entrance animations, no skeleton pulse, static ambient shell.
- `prefers-reduced-motion` removes transitions.
- `prefers-reduced-transparency` makes panels opaque and drops blur.
- `forced-colors` maps surfaces to Canvas/CanvasText.

## Locale and formatting

- Locale `es-CO`.
- Currency COP: `$ 1.234,56`.
- Dates: `DD/MM/YYYY`.
- Times: 24-hour, `HH:mm`.
- Timestamps display in `America/Bogota` on every machine. Sales and payments
  show `DD/MM/YYYY HH:mm`; orders and clients show `DD/MM/YYYY`. Formatting
  lives in `frontend/src/lib/utils.ts`.
- Numbers: `.` thousands, `,` decimals.
- Empty values: `—`.
- UI labels stay Spanish: Guardar, Cancelar, Editar, Eliminar, Cerrar.

## Accessibility

- Every control has a visible or programmatic label.
- Focus is always visible.
- Keyboard reaches every action.
- Tables have headers.
- Errors use `role="alert"`.
- Color is never the only status signal.
- Contrast meets WCAG AA.
- Skip link: “Saltar al contenido” → `#main-content`.
