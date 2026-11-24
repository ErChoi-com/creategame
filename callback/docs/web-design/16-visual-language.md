# 16 — VISUAL LANGUAGE

The rebuild does **not** invent a new look. The current client has a specific, coherent visual voice
that is genuinely good, and it is carried forward. This document codifies it — because it currently
exists only as 371 lines of CSS with no spec behind it, which is exactly how a voice gets lost in a
rewrite.

## The voice, in one line

> **A dark room, one warm work light, and something serious being read.**

Nearly black warm-neutral ground, a single gold accent used sparingly, a serif for anything that
speaks and a sans for anything that labels. It reads like a screenplay on a desk at night, not like
a dashboard.

## Tokens

Carried forward exactly. These are the contract; nothing hard-codes a color.

```css
:root {
  --bg:          #0b0b0d;   /* near-black, faintly warm */
  --bg-raised:   #151417;
  --card:        #1b1a1e;
  --card-border: #2c2a30;

  --ink:         #ece8e2;   /* warm off-white — never pure #fff */
  --ink-dim:     #a39d97;   /* body copy lives here, not at full ink */
  --ink-faint:   #6b6662;

  --accent:      #c9973f;   /* the one work light — warm gold, sparing */
  --accent-dim:  #7a5f2e;
  --good:        #7fae83;   /* desaturated. never a "success green" */
  --bad:         #b8695f;   /* desaturated. never an "error red" */

  --radius:      10px;
  --serif:       'Fraunces', Georgia, serif;
  --sans:        'Inter', -apple-system, 'Segoe UI', sans-serif;
}
```

**The `--ink-faint` token is currently `#6b666200`** — a trailing `00` makes it fully transparent.
Almost certainly a typo for `#6b6662`. Fix on rebuild.

### The accent rule

`--accent` is a **work light, not a brand color.** At most one accented element per screen, and it
marks *the thing you are here to do*. Eyebrows, the active nav item, a selected card, the primary
button. Never decoration, never two at once competing.

If a screen has three gold things on it, the screen doesn't know what it's for.

### Good and bad are muted on purpose

`--good` and `--bad` are desaturated because **the game does not tell you how to feel about an
outcome.** A flop rendered in alarm red is the game editorializing; 10 §"must not editorialize"
applies to color as much as to prose. They mark direction, not judgment.

## Type

| Element | Face | Size | Notes |
|---|---|---|---|
| `h1` | serif | 28px | One per screen |
| `h2` | serif | 21px | Section |
| `h3` | serif italic, `--ink-dim` | 16px | A quieter aside, not a third heading |
| Body `p` | sans | 14px, line-height 1.55, `--ink-dim` | **Body is dim, not full ink** — full ink is for emphasis |
| `.eyebrow` | sans, uppercase, `--accent` | 11px, letter-spacing 1.6px | Where you are |
| Card title | serif | 17px | |
| Card sub / meta | sans, `--ink-dim` / `--ink-faint` | 13px / 12px | |
| Buttons | sans, 500 | 14px | |

**The rule:** *serif speaks, sans labels.* Anything in the game's voice — a scene, a note, an
outcome, an obituary — is serif. Anything that identifies a control or a field is sans. This is why
the game reads as a document rather than an app, and it is the single most important thing to
preserve.

## Spacing

The existing CSS uses a loose **2/4/6/8/10/12/18/28** progression. Formalize it as tokens rather
than leaving it to per-rule judgment:

```
--space-1: 4px    --space-4: 12px
--space-2: 6px    --space-5: 18px
--space-3: 10px   --space-6: 28px
```

Screens open at `--space-6` top padding. Card grids gap at `--space-4`. Button rows gap at
`--space-3`.

## Components

The existing vocabulary is small and sufficient. It becomes `ui/` (08 §3) with one component per
concept:

| Component | Existing class | Purpose |
|---|---|---|
| Screen | `.screen` | Page container; fades in 0.35s |
| Eyebrow | `.eyebrow` | Uppercase gold locator above `h1` |
| Card | `.card` | A tappable choice. Hover lifts 1px and warms the border |
| Info box | `.info-box` | A card that isn't clickable — `cursor: default` |
| Card grid | `.card-grid` | `auto-fit, minmax(260px, 1fr)` — responsive without breakpoints |
| Attribution card | `.attribution-card` / `.attr-line` | Label-left, value-right, hairline between. **The workhorse** — every status readout |
| Button row | `.btn-row` | Flex, wraps |
| Reveal | `.pitch-screen` | Centered, narrow, one outcome |

### New components the redesign needs

| Component | For | Behavior |
|---|---|---|
| **Locked option** | 01's Ability rule — an option you can't take yet | Card at reduced opacity **with its unlock condition rendered**, never merely disabled |
| **Live total panel** | 05's deal table | Attribution card whose value column animates on change; deltas in `--good`/`--bad` |
| **Read block** | 04's audition Read, the director's note | Serif, `--ink`, attributed to a source in `--ink-dim` sans beneath |
| **Band chip** | Trust, critic, fatigue bands | Small caps, `--ink-dim`; tone from `ui/bands.ts` only |
| **Escalation line** | 15's contrast budget | A single serif line that *changes wording* as you deviate. No gauge, no bar |

The escalation line is the one genuinely new visual idea: state rendered as **a sentence that
changes**, not a meter that fills. That is the read rule (01) expressed in layout.

## Layout

- **Single column, centered, max ~720px** for reading screens. Card grids may go wider.
- **Persistent top bar**: identity (name, age, standing) left, auto-play toggle right.
- **Persistent bottom nav**: the pull tabs (07). Always present, never auto-opened.
- **No screen scrolls to find its primary action.** Inherited from `../ux/`; still correct.
- **No dashboards.** One screen, one job (01 §checklist item 1).

## Motion

Restrained, and it means something.

- Screen enter: `fadeIn 0.35s`.
- Card hover: `translateY(-1px)` + border warms, 0.15s.
- Value changes in the live panel: brief tint in `--good`/`--bad`, then settle.
- **Nothing loops. Nothing bounces. No spinner longer than a beat** — the "your agent is making a
  call…" line is a *sentence*, not a spinner, and that's the right instinct.

Motion marks transition and change. It never entertains.

## Responsive

`auto-fit / minmax` already handles most of it without breakpoints. Keep that. The one real
breakpoint is the nav (bottom bar on narrow, side or top on wide). Portrait-first remains correct —
the game is read one thing at a time.

## Accessibility

Not previously specified anywhere in this document set. Minimum bar for the rebuild:

- **Focus is always visible.** The existing CSS uses `:focus-visible` consistently — keep it.
- **Contrast:** `--ink-dim` on `--card` must clear 4.5:1. Verify; `--ink-faint` at 12px is the
  likely failure and may need lightening.
- **Never color alone.** `--good`/`--bad` always accompany a word or sign.
- **Cards are buttons**, with real `disabled` / `aria-disabled`, not divs with handlers.
- **Respect `prefers-reduced-motion`** — drop the fade and the lift.

## What must not happen in the rebuild

1. **Don't go light.** The dark ground is the voice.
2. **Don't add a second accent.** One work light.
3. **Don't brighten good/bad.** Muted is the editorial stance.
4. **Don't put body copy at full `--ink`.** Dim body is why the page feels like paper.
5. **Don't replace the serif with a UI font.** It's the whole reason it reads as a document.
6. **Don't add gauges, bars, or meters.** Bands and sentences (01's read rule). The escalation line
   exists precisely so the contrast budget never becomes a progress bar.
