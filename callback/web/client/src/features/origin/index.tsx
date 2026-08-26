// web-design/03-the-origin.md — the Origin.
//
// The old client's origin was two dropdowns and you were playing: the engine's `start()` has always
// accepted a full attribute override and NO CLIENT HAD EVER USED IT (02, marked FIX), so a player
// arrived with no sense of who they were. This is four questions, about ninety seconds, and one
// engine call — and the attributes it produces are authored, not dealt.
import type { VNode } from "preact";
import { useState } from "preact/hooks";

import * as api from "../../api/session.generated";
import { newGame } from "../../api/client";
import { ATTRIBUTE_STATEMENTS, ORIGIN, SACRIFICES, confirmProse } from "../../copy/origin";
import {
  Button,
  ButtonRow,
  Card,
  CardGrid,
  Screen,
  Speaks,
  Stack,
} from "../../ui/controls";
import type { Ctx, Feature } from "../contract";
import {
  ATTR_POOL,
  attributesVm,
  attrsForStart,
  ambitionOptions,
  backgroundOptions,
  canDecrement,
  canIncrement,
  emptyFlow,
  type OriginFlow,
} from "./viewmodel";

// 17 §1.3 — flow state, client-authoritative because the engine doesn't track it, with a declared
// lifetime: this object dies at start(). Module-scoped rather than in a signal because the Origin
// is strictly one flow at a time and it is reset on entry.
let flow: OriginFlow = emptyFlow();

// 03 — the Origin asks four questions in a row and used to accept no answer twice: every step
// navigated with replace(), the screens are bare (no TopBar, no BottomNav), and nothing rendered a
// way back. A player who mis-clicked "Conservatory" on the first screen could not change it
// without finishing the whole wizard to reach Confirm's "Start again". These four questions decide
// the entire run; changing your mind about one of them is not an edge case.
//
// Kept as replace() rather than go(): the Origin is a flat sequence, not a stack, so stepping back
// should REPLACE the current step. `flow` is module-scoped and survives the move, so a step you
// return to still has your earlier answers behind it.
function BackTo(props: { id: string; ctx: Ctx }): VNode {
  return <Button label="Back" onClick={() => props.ctx.replace(props.id)} />;
}

function useAsync<T>(load: () => Promise<T>): T | null {
  const [value, setValue] = useState<T | null>(null);
  const [started, setStarted] = useState(false);
  if (!started) {
    setStarted(true);
    void load().then(setValue);
  }
  return value;
}

function Where(_props: Record<string, unknown>, ctx: Ctx): VNode {
  const raw = useAsync(async () => {
    // Starting the Origin starts a run. 08 §4.6 — a new run replaces the old one outright.
    await newGame();
    flow = emptyFlow();
    return ctx.read(() => api.backgroundOptions());
  });
  const options = raw ? backgroundOptions(raw) : [];

  return (
    <Screen eyebrow={ORIGIN.where.eyebrow} title={ORIGIN.where.title}>
      <Speaks>{ORIGIN.where.lede}</Speaks>
      <CardGrid>
        {options.map((o) => (
          <Card
            key={o.key}
            title={o.name}
            sub={o.vignette}
            onClick={() => {
              flow.background = o.key;
              ctx.replace("origin/sacrifice");
            }}
          />
        ))}
      </CardGrid>
    </Screen>
  );
}

function Sacrifice(_props: Record<string, unknown>, ctx: Ctx): VNode {
  return (
    <Screen eyebrow={ORIGIN.sacrifice.eyebrow} title={ORIGIN.sacrifice.title}>
      <Speaks>{ORIGIN.sacrifice.lede}</Speaks>
      <CardGrid>
        {SACRIFICES.map((s) => (
          <Card
            key={s.key}
            title={s.title}
            sub={s.line}
            meta={s.consequence}
            onClick={() => {
              flow.sacrifice = s.key;
              ctx.replace("origin/ambition");
            }}
          />
        ))}
      </CardGrid>
      <ButtonRow>
        <BackTo id="origin/where" ctx={ctx} />
      </ButtonRow>
    </Screen>
  );
}

function Ambition(_props: Record<string, unknown>, ctx: Ctx): VNode {
  const raw = useAsync(() => ctx.read(() => api.ambitionOptions()));
  const options = raw ? ambitionOptions(raw) : [];
  return (
    <Screen eyebrow={ORIGIN.ambition.eyebrow} title={ORIGIN.ambition.title}>
      <Speaks>{ORIGIN.ambition.lede}</Speaks>
      <CardGrid>
        {options.map((o) => (
          <Card
            key={o.key}
            title={o.label}
            onClick={() => {
              flow.ambition = o.key;
              ctx.replace("origin/attributes");
            }}
          />
        ))}
      </CardGrid>
      <ButtonRow>
        <BackTo id="origin/sacrifice" ctx={ctx} />
      </ButtonRow>
    </Screen>
  );
}

function AttributesScreen(_props: Record<string, unknown>, ctx: Ctx): VNode {
  const [, bump] = useState(0);
  const vm = attributesVm(flow, [...ATTRIBUTE_STATEMENTS]);

  const step = (key: string, by: number) => {
    if (by > 0 && !canIncrement(flow, key)) return;
    if (by < 0 && !canDecrement(flow, key)) return;
    flow.attrs[key] = (flow.attrs[key] ?? 0) + by;
    bump((n) => n + 1);
  };

  return (
    <Screen eyebrow={ORIGIN.attributes.eyebrow} title={ORIGIN.attributes.title}>
      <Speaks>{ORIGIN.attributes.lede}</Speaks>
      <Stack>
        {vm.rows.map((r) => (
          <div class="attribution-card" key={r.key}>
            <div class="attr-line">
              <span class="speaks" style="flex:1">{r.statement}</span>
              <span style="display:flex;align-items:center;gap:10px">
                <button type="button" class="btn" disabled={!canDecrement(flow, r.key)} onClick={() => step(r.key, -1)} aria-label={`less ${r.short}`}>−</button>
                <span class="attr-value" style="min-width:1.5em;text-align:center">{r.value}</span>
                <button type="button" class="btn" disabled={!canIncrement(flow, r.key)} onClick={() => step(r.key, 1)} aria-label={`more ${r.short}`}>+</button>
              </span>
            </div>
          </div>
        ))}
      </Stack>
      {/* The live read — a sentence about the person, never a stat readout (03 §4). */}
      <div class="read-block">
        <div class="line">{vm.summary}</div>
        <div class="source">
          {vm.remaining > 0
            ? `${vm.remaining} of ${ATTR_POOL} left to place.`
            : "That's all of it."}
        </div>
      </div>
      <p class="card-meta">{ORIGIN.attributes.footnote}</p>
      <ButtonRow>
        <Button
          label="That's me"
          primary
          disabled={!vm.canContinue}
          onClick={() => ctx.replace("origin/confirm")}
        />
        <BackTo id="origin/ambition" ctx={ctx} />
      </ButtonRow>
    </Screen>
  );
}

function Confirm(_props: Record<string, unknown>, ctx: Ctx): VNode {
  const raw = useAsync(() => ctx.read(() => api.backgroundOptions()));
  const bg = raw ? backgroundOptions(raw).find((b) => b.key === flow.background) : undefined;
  const sacrifice = SACRIFICES.find((s) => s.key === flow.sacrifice) ?? null;
  const prose = confirmProse({
    backgroundName: bg?.name ?? "",
    backgroundTagline: bg?.tagline ?? "",
    sacrifice,
    ambitionLabel: flow.ambition ?? "",
    attrs: flow.attrs,
  });

  return (
    <Screen eyebrow={ORIGIN.confirm.eyebrow}>
      <Stack>
        {prose.body.map((line, i) => (
          <Speaks key={i}>{line}</Speaks>
        ))}
      </Stack>
      <ButtonRow>
        <Button
          label="Begin"
          primary
          disabled={ctx.busy}
          onClick={async () => {
            // The one engine call the whole Origin makes — and the first time any client has
            // passed actor_attrs (02, FIX).
            await ctx.act(() =>
              api.start(flow.background ?? "conservatory", flow.ambition ?? "work", attrsForStart(flow)),
            );
            // 03 §5 / 10 — the understated line, stored now and echoed back at the obituary.
            ctx.setOriginLine(prose.originLine);
            flow = emptyFlow(); // the flow dies at start() (17 §1.3)
            ctx.resetTo("year/hub");
          }}
        />
        <BackTo id="origin/attributes" ctx={ctx} />
        <Button label="Start again" disabled={ctx.busy} onClick={() => ctx.resetTo("origin/where")} />
      </ButtonRow>
    </Screen>
  );
}

export const origin: Feature = {
  screens: {
    "origin/where": Where,
    "origin/sacrifice": Sacrifice,
    "origin/ambition": Ambition,
    "origin/attributes": AttributesScreen,
    "origin/confirm": Confirm,
  },
};
