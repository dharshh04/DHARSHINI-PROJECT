# Design system

StudyMate AI uses a clean indigo and violet SaaS look. Every colour is a CSS variable in `client/src/index.css` and is exposed to Tailwind 4 through `@theme`, so components never hard-code hex values. Dark mode has its own selected values for each token rather than an automatic inversion.

## Brand tokens

| Token | Light | Use |
| --- | --- | --- |
| `--primary` | `#6366F1` | Primary actions, active navigation, focus rings |
| `--brand-violet` (`violet`) | `#8B5CF6` | Secondary accents, gradient end, AI features |
| `--brand-cyan` (`cyan`) | `#06B6D4` | Accent and info highlights |
| `--success` | `#10B981` | Completed, achieved |
| `--warning` | `#F59E0B` | Incomplete, due soon |
| `--destructive` | `#EF4444` | Missed, delete, errors |
| `--background` | `#F8FAFC` | App background |
| `--card` | `#FFFFFF` | Surfaces |
| `--foreground` | `#0F172A` | Primary text |
| `--muted-foreground` | `#64748B` | Secondary text |

Status tones (`success`, `warning`, `destructive`, `info`) each have a `*-foreground` partner that meets text contrast on tinted backgrounds, such as `bg-success/12 text-success-foreground`.

**Typography**: Inter Variable for body text and Plus Jakarta Sans Variable for headings (`font-display`). Both are self-hosted through `@fontsource-variable`. Numbers in tables and KPIs use `tabular-nums` (the `.tabular` class).

**Shape and depth**: base radius `0.875rem`, with `sm`–`2xl` derived from it. Two shadows: `--shadow-soft` for cards and `--shadow-lift` for popovers and dialogs.

**Theme**: Light, Dark or System. The theme applies immediately, is stored on the device and is saved to the account (`preferences.theme`), so it follows the student across devices.

## Components

Primitives live in `client/src/components/ui/`. They are written in the shadcn/ui style on top of the unified `radix-ui` package.

| Component | Notes |
| --- | --- |
| `Button` | Variants `default`, `gradient`, `secondary`, `outline`, `ghost`, `soft`, `destructive`, `success`, `link`. Sizes `sm`, `default`, `lg`, `icon`, `icon-sm`. A `loading` prop shows a spinner and disables the button; `asChild` is supported |
| `Card`, `CardHeaderRow` | Surface, plus a header with icon, title, description and actions |
| `Input`, `Textarea`, `NativeSelect`, `FormField` | `FormField` wires the label (`htmlFor`), hint, required marker and error message, which is announced with `role="alert"` |
| `Select`, `Switch`, `Checkbox`, `Slider`, `Tabs`, `Segmented`, `Progress`, `Avatar`, `Skeleton` | `components/ui/controls.jsx` |
| `Dialog`, `AlertDialog`, `Sheet`, `DropdownMenu`, `Popover`, `Tooltip` | Accessible Radix primitives with focus trapping and Escape to close |

Shared patterns live in `components/common/`:

- **States**: `PageHeader`, `EmptyState`, `ErrorState` (with retry, detects offline), `Notice`, and skeletons (`CardSkeleton`, `GridSkeleton`, `ListSkeleton`, `PageSkeleton`). Every data view handles loading, empty and error.
- **ConfirmDialog / useConfirm**: async confirmation. The dialog stays open, showing the server's error, if the action fails.
- **useApiMutation** (hooks): a success toast appears only after the server confirms; on failure, an error toast shows the server's message. No optimistic success messages.
- **Display**: `StatCard`, `SessionStatusBadge` (icon + label), `ProgressRing`, `SubjectTag`, `LevelBadge`.

## Layout

- **Collapsible sidebar** with section headings (Overview, Plan, Learn, Track, Account). It collapses to an icon rail with tooltips, shows an unread badge on Notifications, and has the profile at the bottom. The collapsed state is remembered.
- **Top bar**: breadcrumbs, global search (Ctrl/Cmd + K, grouped results), notifications popover, theme menu and profile menu.
- **Mobile**: a slide-in navigation sheet plus a bottom tab bar (Dashboard, Planner, Assistant, Quiz, Focus). Pages are checked at 390 px for horizontal overflow.
- A skip-to-content link, visible focus rings, and `aria-live` for toasts.

## Data visualisation

Charts use Recharts with shared helpers in `components/common/charts.jsx`.

**Categorical palette (subjects)**. Eight hues in a fixed order. Each subject is assigned a hue once and keeps it, so a colour always refers to the same subject, even when filters change which subjects are shown.

| # | Name | Light | Dark |
| --- | --- | --- | --- |
| 1 | Blue | `#257DE0` | `#338CED` |
| 2 | Orange | `#F47230` | `#E76624` |
| 3 | Aqua | `#00B894` | `#00A888` |
| 4 | Yellow | `#F2A600` | `#D28E05` |
| 5 | Magenta | `#EE7FAC` | `#E24D8B` |
| 6 | Green | `#008A17` | `#0AAC23` |
| 7 | Violet | `#6A4CE2` | `#9887EF` |
| 8 | Red | `#EC4647` | `#EB6263` |

The palette was checked with a colour-vision-deficiency validator for lightness band, chroma, adjacent-pair separation under protanopia, deuteranopia and tritanopia, and contrast. It passes in both modes. Some light-mode hues have low contrast against white, so these rules apply throughout:

- Text never uses a series colour. Labels and values use the text tokens, with a coloured dot or mark next to them.
- Every chart has a **table view** toggle (`ChartCard`), so values are always available as text.
- Status is shown with an **icon and a label**, never colour alone.

**Other rules**

- **Sequential** data (the consistency heatmap) uses one hue from light to dark (`--seq-0` … `--seq-5`) with a "Less → More" key.
- Planned or target bars use the neutral `--chart-planned`, and actual values use the series colour.
- One y-axis per chart, never two. Measures on different scales get separate charts.
- Thin marks: bars have 4 px rounded data ends and 2 px gaps between adjacent bars, lines are 2 px with markers of at least 8 px, and the grid and axes are recessive.
- Tooltips on every chart. A legend appears only for two or more series.

## Writing style in the UI

- Say what happened and what to do next: "This time overlaps 'Physics revision'. Choose a different time."
- Don't claim success before the server confirms. Don't show numbers the data doesn't support: show an empty state such as "Finish a quiz to see this".
- Label every estimate as one, for example "Readiness is an estimate from your recorded progress — not a prediction of your result."
