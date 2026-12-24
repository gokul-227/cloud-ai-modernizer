# v4 design system — AI Software Modernizer

Source of truth: `apps/web/src/app/globals.css` (tokens) and `apps/web/src/components/` (components).
One icon set: lucide-react (20px in navigation, 16px inline).

## Tokens

Primitive → semantic → brand. Tailwind 4 `@theme` exposes them as utilities.

| Semantic token | Light | Dark | Utility |
|---|---|---|---|
| `--bg-app` | #F0F2F5 | #18191A | `bg-app` |
| `--bg-surface` | #FFFFFF | #242526 | `bg-surface`, `bg-panel` |
| `--bg-hover` | #F2F2F2 | #3A3B3C | `bg-hover` |
| `--bg-pressed` | #E4E6EB | #4E4F50 | `bg-pressed` |
| `--bg-input` | #F0F2F5 | #3A3B3C | `bg-field` |
| `--text-primary` | #080809 | #E4E6EB | `text-fg` |
| `--text-secondary` | #65686C | #B0B3B8 | `text-fg-muted` |
| `--text-disabled` | #BCC0C4 | #6B6E72 | `text-fg-disabled` |
| `--divider` | #CED0D4 | #3E4042 | `border-divider` |
| `--brand` / `--brand-hover` / `--brand-tint` | #0E7C74 / #0B6861 / #E3F3F1 | #2C9D92 / #5FB8AE / teal 22% | `bg-brand-600`, `bg-tint`, `text-link` |
| status | success #31A24C, warning #F7B928, danger #E41E3F, info = brand | same | `bg-success` … |

Primitive scales: `brand-50…900` is the teal scale; `slate-50…950` is remapped to the v4 neutral scale, so older
`slate-*` utilities follow the v4 palette and switch in dark mode.

Type: system stack, 15/20 base; scale 12/13/15/17/20/24/28 (`text-micro`, `xs`, `sm`/`base`, `lg`, `xl`, `2xl`, `3xl`);
weights 400/600/700; numbers tabular everywhere (`body { font-variant-numeric: tabular-nums }`).
Spacing: 4px grid. Radii: 6 buttons/inputs (`rounded-md`), 8 cards/menus (`rounded-lg`), 12 dialogs (`rounded-2xl`), full for avatars.
Elevation: `shadow-card` (0 1px 2px / .2), `shadow-menu` (popovers, dialogs).
Focus: 2px brand outline, 2px offset, never removed. Motion: 100–200ms on hover/menus only; disabled by `prefers-reduced-motion`.
Theme: `.dark` on `<html>`; in the app and staff console the initial value follows `prefers-color-scheme`; public pages start light. The user toggle (public top bar, account menu, staff bar) is stored in `localStorage["acf.theme"]`.

## Utilities
`panel` (surface card), `action` (button geometry, 44px on touch), `round-control` (40/44px round icon button),
`soft` (brand tint + brand text), `page-grid` (main column + 17–20rem right rail at ≥1280px), `admin-table`
(sticky header; below 560px container width each row becomes a labelled card using `data-label`).

## Components
| Need | Component |
|---|---|
| Shells | `app/app/layout.tsx` (signed-in AppShell: 56px top bar, pill search with results popover, 5 centre tabs, Create menu, account menu; contextual left rail ≥1100px; mobile 48px bar + 5-item bottom tabs), `components/public/PublicShell.tsx` (public nav + footer; `compact` footer on sign-in/setup), `components/public/Setup.tsx` (sign-in steps card), `app/staff/page.tsx` (staff console: grouped rail Overview / People / Operations / Security) |
| Buttons | `Button` (primary/secondary/tertiary/danger, sm/md/lg, loading), `IconButton`, `buttonClass()` |
| Form | `Field` (label, help, error), `Input`, `Textarea`, `Select`, `Switch`, `SearchInput` |
| Surfaces | `Card`, `PageHeader` (title, breadcrumb, actions), `Facts`, `Tabs`/`TabBar`/`useHashTab` |
| Overlays | `Dialog` (sheet on phones, side panel with `detail-panel`), `Menu`/`MenuItem`, `ConfirmDialog` pattern in `app/staff/actions.tsx` (reason field required) |
| Data | `Table`/`Td` (sticky header, phone card fallback), `ListFooter`/`PagesFooter` (load more, pagination), `Badge`, `SeverityBadge`, `StatTiles` (API numbers only) |
| States | `Loading`, `Skeleton`, `Empty`/`EmptyState`, `IllustratedEmpty` (one quiet icon, no artwork), `ErrorNotice` (problem+json detail + retry), `SuccessNotice`, `NoAccess` |
| People | `Avatar`, `RoleForm`, `PermissionList`, `InviteTeam` |
| Articles | `components/public/PublicArticle.tsx` (`PublicPageFrame`: breadcrumbs, 240px sticky left rail ≥1100px with the product section list on `/product/*`, `OnThisPage` contents from the page's `section[id] > h2` headings, and the guides list on `/guides/*`), `GuideView` (in-content contents below 1100px) |
| Engineering views | `review/*` (score, findings, architecture diagram via Mermaid, cloud options, cost, pipelines, export), `MigrationPlan`, `Repository`, `McpSetup`/`CopyBlock` |

## Rules
- No gradients, glass, decorative illustrations or rainbow icon tiles. Icons sit in neutral `bg-pressed` circles;
  colour is reserved for status and severity.
- No nested cards: inside a `panel`, group with dividers or a bordered region, not another shadowed card.
- Numbers shown are always from the API. A figure that is not recorded is shown as "Not recorded" / "not tracked yet", never 0.
- One way to each place per view: a link shown in the rail is not repeated as a tile or top link in the same view.
- Every list has loading, empty (with the next action), error (with retry) states.
