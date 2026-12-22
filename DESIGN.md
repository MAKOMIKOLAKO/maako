# DESIGN.md — maako.dev Design System

Reference guide for all UI and visual changes on `maako.dev`. Every new page, section, or component should adhere to these tokens, typography conventions, and interaction patterns.

---

## 1. Visual Direction

- **Aesthetic**: Warm technical notebook / robotics lab logbook. Quiet, editorial, and structured — like an engineering spec sheet printed on archival paper.
- **Voice & Casing**: Lowercase UI chrome, section headers, kickers, status indicators, and links (`maako fangajei`, `// publications`, `system: online`, `log_005`). Proper casing is preserved for entity names, paper titles, and prose body copy.
- **No visual noise**: No drop shadows, gradients, decorative emojis, or saturated neon colors. Hierarchy comes from spacing, hairlines (`0.5px` / `1px`), typography scale, and subtle surface shifts.

---

## 2. Color Palette

Defined as CSS custom properties in `app/globals.css` and exposed to Tailwind v4 via `@theme inline`:

| Token | Hex / Value | Tailwind Class | Usage |
|---|---|---|---|
| `--color-paper` | `#f6f4ee` | `bg-paper` | Page canvas, modal backdrop (`bg-paper/75`), light logo wells |
| `--color-card` | `#efece2` | `bg-card` | Card fill (`.log-card`), inline code & surface wells |
| `--color-card-hover` | `#e9e6da` | `bg-card-hover` | Card hover/focus surface |
| `--color-graphite` | `#1b1a17` | `text-graphite` | Primary text, headings, dark logo wells |
| `--color-secondary` | `#6b6960` | `text-secondary` | Secondary descriptions, org names, author lists, body paragraphs |
| `--color-muted` | `#9a978c` | `text-muted` | Metadata, timestamps, kickers (`// log_xxx`), breadcrumbs, section counter |
| `--color-accent` | `#3e6e96` | `text-accent`, `bg-accent` | Links, corner registration marks, section header rule, `[A.1]` labels |
| `--color-accent-soft` | `#3e6e961a` | `bg-accent-soft` | Text selection highlight (`::selection`) |
| `--color-line` | `#1b1a1726` | `border-line` | Card borders (`0.5px`), dividers, tag borders, footer top rule |
| `--color-line-hover` | `#3e6e9666` | `border-line-hover` | Card hover/focus border |
| `--color-status-live` | `#5c8a63` | `bg-status-live` | Live / active / current / accepted status dot |
| `--color-status-idle` | `#a08f6c` | `bg-status-idle` | Previous / completed / in-dev / in-preparation status dot |

---

## 3. Typography

Loaded in `app/layout.tsx` via `next/font/google`:

- **Sans (`--font-sans`)**: `Inter` — headings, titles, body copy, prose. Base line-height `1.55`.
- **Mono (`--font-mono`)**: `IBM Plex Mono` (`400`) — kickers, telemetry, dates, tags, navigation links, status indicators, code.

### Scale & Conventions
- **Page title (`h1`)**: `text-[26px] sm:text-[32px] font-medium tracking-tight text-graphite`.
- **Section header**: `SectionHeader` renders `// {index}` in `font-mono text-sm text-secondary`, followed by a `40px` (`w-10`) `1px` `bg-accent` rule (`mt-3`).
- **Card title (`h2`/`h3`)**: `text-base font-medium text-graphite` (expanded modal: `text-2xl`).
- **Body / summary copy**: `text-sm` or `text-[15px]` in `text-secondary` (`leading-relaxed`).
- **Kickers & metadata**: `font-mono text-xs text-muted`. Format dates as `YYYY.MM` or `YYYY.MM.DD` (e.g., `2026.09 —> present`).
- **Tabular numbers**: Use `tabular-nums` for dynamic telemetry or numeric counters.

---

## 4. Layout & Spacing

- **Container**: Single centered column `mx-auto w-full max-w-3xl px-6 sm:px-8` across all routes.
- **Page shell**: `min-h-full flex flex-col bg-paper text-graphite` with `<main className="... flex-1">` and `<Footer />` pinned at the bottom inside the same `max-w-3xl` container.
- **Section rhythm**: Vertical padding `py-12` for home sections (`pt-24` on `#about`, `pb-24` on `#projects`); standalone pages use `py-14 sm:py-20`.
- **Grids**:
  - About: `grid-cols-1 md:grid-cols-[minmax(0,240px)_1fr] gap-10` with a vertical `md:border-l md:border-line` divider.
  - Projects: `grid-cols-1 sm:grid-cols-2 gap-5`.
  - Experience / Education lists: vertical stack `space-y-4`.

---

## 5. Core Components & Patterns

### `CornerCard` (`components/CornerCard.tsx`)
Signature container built on `.log-card` + `.corner-marks`:
- `background: var(--color-card)`, `0.5px solid var(--color-line)`, `border-radius: 4px`, `p-5`.
- Four `10px × 10px` `1.5px` `var(--color-accent)` corner registration marks at `opacity: 0.75`.
- Interactive cards transition border to `--color-line-hover` and background to `--color-card-hover` on `:hover` and `:focus-visible` (`0.25s ease`). Pass `interactive={false}` (adds `.log-card-static`) for static containers like expanded modal cards or photo frames.
- Optional top-right `.card-hint` (`font-mono text-[10px]`) shifts to `--color-accent` and nudges `translateX(2px)` on hover (e.g., `details` on modal cards).

### `SectionHeader` (`components/SectionHeader.tsx`)
`// {name}` mono header + `mt-3 h-px w-10 bg-accent` divider, `mb-8`.

### `LogKicker` (`components/LogKicker.tsx`)
Mono entry prefix (`// log_005`) in `font-mono text-xs text-muted mb-1.5`.

### `StatusLine` (`components/StatusLine.tsx`)
`6px` (`h-1.5 w-1.5`) rounded status dot (`bg-status-live` or `bg-status-idle`) paired with `font-mono text-xs text-secondary` text separated by ` · `.

### Tags / Stack Pills
Monospace pill chips: `font-mono text-[10px] text-secondary border border-line rounded-full px-2 py-0.5`.

### Links & Navigation
- Accent mono links: `font-mono text-xs text-accent underline decoration-accent/40 underline-offset-4 hover:decoration-accent focus-visible:decoration-accent outline-none`.
- Internal routes use `next/link` and open in the same tab. External links (`https://...`) open in a new tab with `rel="noopener noreferrer"`.

### `Modal` (`components/Modal.tsx`)
- Rendered into `document.body` via `createPortal` so `position: fixed` is never trapped or clipped by `content-visibility: auto` sections.
- Backdrop: `bg-paper/75 backdrop-blur-sm` (`animate-backdrop-in`).
- Dialog: `max-w-3xl max-h-[88vh]`, wraps a static `CornerCard` (`interactive={false}`, `p-6 sm:p-10`), locks body scroll with scrollbar-width padding compensation (no horizontal jump), traps `Tab`/`Shift+Tab` focus, restores focus with `preventScroll: true` on close, closes on `Escape` or backdrop click, uses `[ close ]` mono trigger top-right, and animates in with `.animate-modal-in` (disabled under `prefers-reduced-motion`).

---

## 6. Motion & Accessibility

- Respect `@media (prefers-reduced-motion: reduce)` (disables smooth scrolling and modal entrance animations; avoid gratuitous animations).
- Keep transitions crisp and functional (`0.15s–0.25s ease`).
- Interactive cards must expose clear focus states (`focus-visible:ring-1 focus-visible:ring-accent` or `focus-visible:decoration-accent`).
- Decorative registration marks, status dots, and hover hints use `aria-hidden="true"`.
