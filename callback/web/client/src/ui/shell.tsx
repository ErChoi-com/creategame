// web-design/16-visual-language.md §Layout — the persistent chrome.
//
// Top bar: identity (name, age, standing) left, the year's real budget right. Bottom nav: the pull
// tabs (07), always present, never auto-opened. 02 marks the calendar as a FIX — it was the year's
// real budget and it was near-invisible.
import type { VNode } from "preact";

import { age, isDirecting, quartersActor, quartersDirector, standingBand } from "../state/chrome";
import { BandChip, Quarters } from "./controls";

export const PULL_TABS = [
  { id: "pull/rolodex", label: "Rolodex" },
  { id: "pull/leverage", label: "Leverage" },
  { id: "pull/business", label: "Business" },
  // The filmography is 10's screen, not a fifth pull view — one screen, one owner (08 §3).
  { id: "legacy/filmography", label: "Films" },
  { id: "pull/trades", label: "Trades" },
] as const;

export function TopBar(props: { onHome?: () => void }): VNode {
  return (
    <div class="topbar">
      <button
        type="button"
        class="who"
        style="background:none;border:none;padding:0;cursor:pointer;text-align:left"
        onClick={props.onHome}
      >
        {age.value} · <BandChip band={standingBand.value} />
      </button>
      <span class="meta">
        {isDirecting.value ? (
          <>
            <Quarters left={quartersActor.value} label="acting" /> acting{" "}
            <Quarters left={quartersDirector.value} label="directing" /> directing
          </>
        ) : (
          <>
            <Quarters left={quartersActor.value} label="the year" /> left this year
          </>
        )}
      </span>
    </div>
  );
}

export function BottomNav(props: { activeId: string; onOpen: (id: string) => void }): VNode {
  return (
    <nav class="bottomnav" aria-label="Pull tabs">
      {PULL_TABS.map((t) => (
        <button
          key={t.id}
          type="button"
          class={props.activeId === t.id ? "active" : ""}
          aria-current={props.activeId === t.id ? "page" : undefined}
          onClick={() => props.onOpen(t.id)}
        >
          {t.label}
        </button>
      ))}
    </nav>
  );
}
