// web-design/16-visual-language.md §Components — the small, sufficient component vocabulary.
//
// ui/ imports NOTHING from features/ (08 §3, dependency direction is downward only). Everything
// here takes plain data and callbacks; none of it fetches, and none of it knows a Session method
// exists.
import type { ComponentChildren, JSX, VNode } from "preact";

import { labelFor, signFor, toneFor, type Tone } from "./bands";

/* ---- screen scaffolding --------------------------------------------------------------------- */

export function Screen(props: {
  eyebrow?: string;
  title?: string;
  children: ComponentChildren;
}): VNode {
  return (
    <div class="screen">
      {props.eyebrow ? <p class="eyebrow">{props.eyebrow}</p> : null}
      {props.title ? <h1>{props.title}</h1> : null}
      {props.children}
    </div>
  );
}

/** 16 — anything in the game's voice is serif. A scene, a note, an outcome, an obituary. */
export function Speaks(props: { children: ComponentChildren }): VNode {
  return <p class="speaks">{props.children}</p>;
}

/* ---- cards ---------------------------------------------------------------------------------- */

export interface CardProps {
  title: string;
  sub?: string;
  meta?: string;
  selected?: boolean;
  /** 01's Ability rule — when set, the card renders at reduced opacity WITH this condition shown.
   *  Never merely disabled, never hidden: an invisible wall is not a gate. */
  lockedReason?: string | null;
  onClick?: () => void;
  children?: ComponentChildren;
}

export function Card(props: CardProps): VNode {
  const locked = Boolean(props.lockedReason);
  const cls = ["card", props.selected ? "selected" : "", locked ? "locked" : ""]
    .filter(Boolean)
    .join(" ");
  return (
    <button
      type="button"
      class={cls}
      disabled={locked || !props.onClick}
      aria-disabled={locked ? "true" : undefined}
      // 16 §"never colour alone" applies to assistive tech too: `selected` was carried by a CSS
      // class and nothing else, so which genre you had picked — which prep, which stance, which
      // release — was invisible to a screen reader on every card-grid choice in the game.
      // `undefined` rather than "false" when the card isn't a selectable one, so a plain
      // navigation card is not announced as an unpressed toggle.
      aria-pressed={props.selected === undefined ? undefined : props.selected}
      onClick={locked ? undefined : props.onClick}
    >
      <span class="card-title">{props.title}</span>
      {props.sub ? <div class="card-sub">{props.sub}</div> : null}
      {props.meta ? <div class="card-meta">{props.meta}</div> : null}
      {props.children}
      {locked ? <div class="lock-reason">{props.lockedReason}</div> : null}
    </button>
  );
}

/** A card that isn't a choice — a readout. Same shell, no pointer, no handler. */
export function InfoBox(props: { children: ComponentChildren }): VNode {
  return <div class="card info-box">{props.children}</div>;
}

export function CardGrid(props: { children: ComponentChildren }): VNode {
  return <div class="card-grid">{props.children}</div>;
}

/* ---- buttons -------------------------------------------------------------------------------- */

export function Button(props: {
  label: string;
  onClick?: () => void;
  primary?: boolean;
  disabled?: boolean;
  type?: JSX.ButtonHTMLAttributes<HTMLButtonElement>["type"];
}): VNode {
  return (
    <button
      type={props.type ?? "button"}
      class={props.primary ? "btn primary" : "btn"}
      disabled={props.disabled}
      onClick={props.onClick}
    >
      {props.label}
    </button>
  );
}

export function ButtonRow(props: { children: ComponentChildren }): VNode {
  return <div class="btn-row">{props.children}</div>;
}

/* ---- the attribution card: the workhorse ---------------------------------------------------- */

export interface AttrLine {
  label: string;
  value: string;
  tone?: Tone;
  /** Set when the value just changed, so 05's live panel can tint it briefly and settle. */
  changed?: boolean;
}

export function AttributionCard(props: { lines: AttrLine[] }): VNode {
  return (
    <div class="attribution-card">
      {props.lines.map((l) => {
        const tone = l.tone ?? "neutral";
        const cls = [
          "attr-value",
          tone === "good" ? "good" : tone === "bad" ? "bad" : "",
          l.changed ? (tone === "bad" ? "changed-bad" : "changed-good") : "",
        ]
          .filter(Boolean)
          .join(" ");
        const sign = signFor(tone);
        return (
          <div class="attr-line" key={l.label}>
            <span class="attr-label">{l.label}</span>
            {/* 16 — never colour alone: the sign travels with the tone. */}
            <span class={cls}>{sign ? `${sign} ${l.value}` : l.value}</span>
          </div>
        );
      })}
    </div>
  );
}

/* ---- band chip ------------------------------------------------------------------------------ */

export function BandChip(props: { band: string | null | undefined }): VNode | null {
  if (!props.band) return null;
  const tone = toneFor(props.band);
  const cls = `band-chip${tone === "neutral" ? "" : ` ${tone}`}`;
  return <span class={cls}>{labelFor(props.band)}</span>;
}

/* ---- the read block (04's audition read, 15's director's note) ------------------------------- */

export function ReadBlock(props: { line: string; source?: string }): VNode {
  return (
    <div class="read-block">
      <div class="line">{props.line}</div>
      {props.source ? <div class="source">{props.source}</div> : null}
    </div>
  );
}

/* ---- the escalation line -------------------------------------------------------------------- */

/** 16 — the one genuinely new visual idea: state as A SENTENCE THAT CHANGES, not a meter that
 *  fills. No gauge, no bar. The contrast budget must never become a progress bar. */
export function EscalationLine(props: { text: string; over?: boolean }): VNode {
  return <div class={props.over ? "escalation over" : "escalation"}>{props.text}</div>;
}

/* ---- quarters: the year's real budget ------------------------------------------------------- */

/** 02 marks the year's calendar as a FIX — it was near-invisible in the old client. Discrete pips
 *  rather than a bar, because that is literally what quarters are: four things you spend. */
export function Quarters(props: { left: number; total?: number; label?: string }): VNode {
  const total = props.total ?? 4;
  const left = Math.max(0, Math.min(total, props.left));
  const pips = Array.from({ length: total }, (_, i) => i < left);
  return (
    <span class="quarters" role="img" aria-label={`${left} of ${total} quarters left${props.label ? ` (${props.label})` : ""}`}>
      {pips.map((isLeft, i) => (
        <i key={i} class={isLeft ? "left" : "spent"} />
      ))}
    </span>
  );
}

/* ---- stacks --------------------------------------------------------------------------------- */

export function Stack(props: { tight?: boolean; children: ComponentChildren }): VNode {
  return <div class={props.tight ? "stack-tight" : "stack"}>{props.children}</div>;
}
