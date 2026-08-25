// web-design/07-the-year.md — THE YEAR, AND THE HUB IT HAPPENS ON.
//
// 07's whole argument is one sentence: quarters are the game's real currency, and the old client
// surfaced them in one line on one screen. That is what turns a long list of available actions
// into an allocation problem, and it costs nothing but placement — so the budget is chrome here,
// and every control that spends one says so on the control itself.
//
// The second thing this feature owns is the beat between years. `end_year()` is the one point the
// calendar moves, and it returns real events; the Reckoning is the run's rhythm section, the thing
// that makes a career feel like it has years in it rather than a queue of projects.
//
// 08 §3 — composition root: the ONE file in features/year/ that may call the generated api.
import type { VNode } from "preact";
import { useState } from "preact/hooks";

import * as api from "../../api/session.generated";
import { HUB, RECKONING, RESUME, STRIKE } from "../../copy/year";
import { money } from "../../ui/bands";
import {
  AttributionCard,
  BandChip,
  Button,
  ButtonRow,
  Card,
  CardGrid,
  InfoBox,
  Quarters,
  ReadBlock,
  Screen,
  Speaks,
  Stack,
} from "../../ui/controls";
import { asPairs, type Ctx, type Feature } from "../contract";
import {
  ambitionVm,
  budgetVm,
  liveVm,
  moneyVm,
  reckoningVm,
  resumeVm,
  strikeVm,
  worldLine,
  type BudgetVm,
} from "./viewmodel";

function useAsync<T>(load: () => Promise<T>): T | null {
  const [value, setValue] = useState<T | null>(null);
  const [started, setStarted] = useState(false);
  if (!started) {
    setStarted(true);
    void load().then(setValue);
  }
  return value;
}

function Loading(props: { eyebrow: string; title?: string; lede?: string }): VNode {
  return (
    <Screen eyebrow={props.eyebrow} title={props.title}>
      {props.lede ? <Speaks>{props.lede}</Speaks> : null}
    </Screen>
  );
}

/** 07 §The central fix — the year's budget, rendered as the year's shape. Discrete pips, never a
 *  bar (16): quarters are literally four things you spend. */
function Budget(props: { budget: BudgetVm }): VNode {
  const b = props.budget;
  return (
    <InfoBox>
      <div class="card-sub">
        {HUB.quartersActor} <Quarters left={b.actorLeft} total={b.actorTotal} label={HUB.quartersActor} />
      </div>
      <div class="card-meta">{HUB.quartersLine(b.actorLeft, b.actorTotal)}</div>
      {b.bothLive ? (
        <>
          <div class="card-sub">
            {HUB.quartersDirector}{" "}
            <Quarters left={b.directorLeft} total={b.directorTotal} label={HUB.quartersDirector} />
          </div>
          <div class="card-meta">{HUB.quartersLine(b.directorLeft, b.directorTotal)}</div>
          {/* One calendar with two demands on it — said once, where both budgets are visible. */}
          <div class="card-meta">{HUB.bothCareers}</div>
        </>
      ) : null}
    </InfoBox>
  );
}

/* ---- the hub ------------------------------------------------------------------------------------ */

function Hub(_props: Record<string, unknown>, ctx: Ctx): VNode {
  const loaded = useAsync(async () => ({
    actorQuarters: await ctx.read(() => api.actorQuartersRemainingThisYear()),
    directorQuarters: ctx.chrome.isDirecting ? await ctx.read(() => api.quartersRemainingThisYear()) : 0,
    money: await ctx.read(() => api.moneyStatus()),
    trades: await ctx.read(() => api.trades()),
    director: ctx.chrome.isDirecting ? await ctx.read(() => api.directorStatus()) : {},
    festival: await ctx.read(() => api.pendingFestivalSaleStatus()),
    strike: await ctx.read(() => api.strikeStatus()),
    project: await ctx.read(() => api.projectStatus()),
    ambition: await ctx.read(() => api.ambitionStatus()),
  }));
  if (loaded === null) return <Loading eyebrow={HUB.eyebrow} lede={HUB.lede} />;

  const budget = budgetVm(loaded.actorQuarters, loaded.directorQuarters, ctx.chrome.isDirecting);
  const cash = moneyVm(loaded.money);
  const resume = resumeVm(loaded.project);
  const want = ambitionVm(loaded.ambition);
  const live = liveVm({
    directorProjects: loaded.director,
    pendingFestivalSales: loaded.festival,
    project: resume,
  });
  const strike = strikeVm(loaded.strike);
  const world = worldLine(loaded.trades);

  // 07 §Strikes — a guild-wide strike is the loudest thing the world does. It does not wait behind
  // a menu item; it takes the screen the moment the hub knows about it.
  if (strike.active) return Strike(_props, ctx);

  const endYear = async () => {
    const events = await ctx.act(() => api.endYear());
    ctx.resetTo("year/reckoning", { events });
  };

  return (
    <Screen eyebrow={HUB.eyebrow} title={HUB.title(ctx.chrome.age)}>
      <Speaks>{HUB.lede}</Speaks>
      <Budget budget={budget} />

      <AttributionCard
        lines={[
          { label: HUB.standing, value: ctx.chrome.standing || "—" },
          {
            label: HUB.money,
            value: HUB.floorLine(money(cash.floorMillions), money(cash.netWorthMillions)),
            // Direction only. The floor being tight is a read, not a verdict — 07 says show the
            // trend and let them miss it.
            tone: cash.tight ? "bad" : "neutral",
          },
        ]}
      />
      {cash.tight ? <Speaks>{HUB.floorTight}</Speaks> : null}

      {/* 17 §1.6 — the screen stack lives in memory, so a reload lands here with a half-shot film
          still open in the engine. Before project_status() the client could not see it, which
          stranded the player AND let them accept a second role on top of the first. */}
      {resume.active ? (
        <Stack>
          <p class="eyebrow">{RESUME.heading}</p>
          <ReadBlock
            line={resume.isSeries ? RESUME.series(resume.genre) : RESUME.film(resume.genre, resume.billing)}
            source={
              !resume.prepChosen
                ? RESUME.beforeShoot
                : resume.scenesPlayed >= resume.scenesTotal
                  ? RESUME.wrapped
                  : RESUME.midShoot(resume.scenesPlayed, resume.scenesTotal)
            }
          />
          <ButtonRow>
            <Button
              label={RESUME.cta}
              primary
              onClick={() => ctx.resetTo(resume.screenId, { index: resume.sceneIndex })}
            />
          </ButtonRow>
        </Stack>
      ) : null}

      {/* part-03 — the one thing the game ever asked you to want, read back against what
          happened. A mirror, not a score: the engine picks the facts that speak to this ambition
          and none of them carry a verdict. */}
      {want.known ? (
        <Stack tight>
          <ReadBlock line={HUB.ambition(want.ambition)} />
          <AttributionCard lines={want.facts.map((f) => ({ label: f.label, value: f.value }))} />
        </Stack>
      ) : null}

      <p class="eyebrow">{HUB.live}</p>
      {live.isEmpty ? (
        <Speaks>{HUB.nothingLive}</Speaks>
      ) : (
        live.lines.map((line) => <Speaks key={line}>{line}</Speaks>)
      )}

      {world ? <ReadBlock line={world} source={HUB.worldLine} /> : null}
      <div class="card-meta">
        <BandChip band={ctx.chrome.fatigueBand} />
      </div>

      <CardGrid>
        {/* Every control that spends a quarter says so on the control (07 §The central fix). */}
        <Card
          title={HUB.actions.board}
          sub={HUB.actions.boardMeta}
          lockedReason={
            resume.active
              ? RESUME.boardLocked
              : budget.actorLeft > 0
                ? null
                : HUB.quartersLine(0, budget.actorTotal)
          }
          onClick={() => ctx.go("casting/board")}
        />
        {ctx.chrome.isDirecting ? (
          <Card
            title={HUB.actions.directing}
            sub={HUB.actions.directingMeta}
            onClick={() => ctx.go("directing/slate")}
          />
        ) : (
          <Card
            title={HUB.actions.become}
            sub={HUB.actions.becomeMeta}
            onClick={() => ctx.go("directing/become")}
          />
        )}
        <Card title={HUB.actions.pull} sub={HUB.actions.pullMeta} onClick={() => ctx.go("pull/rolodex")} />
      </CardGrid>

      <ButtonRow>
        <Button
          label={HUB.actions.endYear}
          primary={budget.spent}
          disabled={ctx.busy}
          onClick={() => void endYear()}
        />
      </ButtonRow>
      <Speaks>{HUB.actions.endYearMeta}</Speaks>
    </Screen>
  );
}

/* ---- the reckoning ------------------------------------------------------------------------------- */

function Reckoning(props: Record<string, unknown>, ctx: Ctx): VNode {
  const vm = reckoningVm(props["events"]);
  const loaded = useAsync(async () => ({
    trades: await ctx.read(() => api.trades()),
    strike: await ctx.read(() => api.strikeStatus()),
  }));
  if (loaded === null) return <Loading eyebrow={RECKONING.eyebrow} title={RECKONING.title} />;
  const strike = strikeVm(loaded.strike);
  const world = worldLine(loaded.trades);

  const next = () => {
    // A strike triggered by this end_year() is answered before the new year starts — 07 wants
    // crossing to feel like crossing, which means it cannot be buried under the next hub.
    // A finished run has exactly one destination, and the shell enforces it (main.tsx) — this
    // just picks the right next beat when the run is still going.
    if (strike.active) ctx.resetTo("year/strike");
    else if (ctx.chrome.isOver) ctx.resetTo("legacy/obituary");
    else ctx.resetTo("year/hub");
  };

  return (
    <Screen eyebrow={RECKONING.eyebrow} title={RECKONING.title}>
      {vm.isEmpty ? <Speaks>{RECKONING.quiet}</Speaks> : <p class="eyebrow">{RECKONING.wrapped}</p>}
      {vm.items.map((item) => (
        <InfoBox key={item.headline}>
          <div class="card-title">{item.headline}</div>
          {item.lines.map((line) => (
            <div class="card-sub" key={line}>
              {line}
            </div>
          ))}
        </InfoBox>
      ))}

      <p class="eyebrow">{RECKONING.standingHeading}</p>
      <AttributionCard lines={[{ label: HUB.standing, value: ctx.chrome.standing || "—" }]} />

      {world ? (
        <Stack>
          <p class="eyebrow">{RECKONING.worldHeading}</p>
          <ReadBlock line={world} />
        </Stack>
      ) : null}

      <ButtonRow>
        <Button label={RECKONING.continueLabel} primary onClick={next} />
      </ButtonRow>
    </Screen>
  );
}

/* ---- the strike (07 §Strikes — LIFT) -------------------------------------------------------------- */

function Strike(_props: Record<string, unknown>, ctx: Ctx): VNode {
  const loaded = useAsync(async () => ({
    status: await ctx.read(() => api.strikeStatus()),
    options: await ctx.read(() => api.strikeChoiceOptions()),
  }));
  if (loaded === null) return <Loading eyebrow={STRIKE.eyebrow} title={STRIKE.title} lede={STRIKE.lede} />;
  const vm = strikeVm(loaded.status);
  const options = asPairs(loaded.options);

  const resolve = async (choice: string) => {
    await ctx.act(() => api.resolveStrike(choice));
    ctx.resetTo("year/strike-resolved");
  };

  return (
    <Screen eyebrow={STRIKE.eyebrow} title={STRIKE.title}>
      <Speaks>{STRIKE.lede}</Speaks>
      <Speaks>{STRIKE.stakes}</Speaks>
      <ReadBlock line={STRIKE.expected(vm.quartersRemaining)} />
      <p class="eyebrow">{STRIKE.choose}</p>
      <CardGrid>
        {options.map((o) => (
          // 01 rule 10 — each posture's lasting consequence is stated before the click, not after
          // it lands. Crossing carries a second line because crossing should feel like crossing.
          <Card
            key={o.key}
            title={o.label}
            sub={STRIKE.reads[o.key]}
            meta={o.key === "cross" ? STRIKE.crossConfirm : undefined}
            onClick={ctx.busy ? undefined : () => void resolve(o.key)}
          />
        ))}
      </CardGrid>
    </Screen>
  );
}

function StrikeResolved(_props: Record<string, unknown>, ctx: Ctx): VNode {
  return (
    <Screen eyebrow={STRIKE.eyebrow}>
      <Speaks>{STRIKE.resolved}</Speaks>
      <ButtonRow>
        <Button
          label={STRIKE.continueLabel}
          primary
          onClick={() => ctx.resetTo(ctx.chrome.isOver ? "legacy/obituary" : "year/hub")}
        />
      </ButtonRow>
    </Screen>
  );
}

export const year: Feature = {
  screens: {
    "year/hub": Hub,
    "year/reckoning": Reckoning,
    "year/strike": Strike,
    "year/strike-resolved": StrikeResolved,
  },
};
