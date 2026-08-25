// web-design/06-the-project.md + 15-the-shoot.md — THE PROJECT, FROM PREP TO THE AWARDS.
//
// 15 §3.1a calls the shoot's writing "the highest-value writing surface in the game", and the
// reason is mechanical: the trade it has to make legible — the film gets better / nobody notices
// you — exists in the engine already and was completely invisible in the old client, which showed
// four abstract dials against no fiction. There was nothing to have an opinion about.
//
// So the shoot here is a scene, a note, and four concrete plays, with the contrast budget rendered
// as A SENTENCE THAT CHANGES (16) rather than a gauge that fills. Everything downstream — the
// rating, the release, the aftermath, the season — follows the same rule 06 is built on: the ask
// and the outcome are different things, and the screen always reports both.
//
// 08 §3 — this file is the feature's composition root: the ONE place in features/project/ that may
// call the generated api. ./viewmodel.ts is pure.
import type { VNode } from "preact";
import { useState } from "preact/hooks";

import * as api from "../../api/session.generated";
import {
  AFTERMATH_FILM,
  AFTERMATH_SERIES,
  LEAVE,
  AWARDS,
  AWARD_CATEGORY,
  DIRECTOR,
  FESTIVAL_BIDS,
  FRANCHISE,
  FRAUD_CAUGHT_LINE,
  LANDMARK,
  MARKETING,
  DIAL_LABELS,
  DIAL_ORDER,
  NARRATIVE_BONUS_LINE,
  ORIENTATION,
  POSITION_LABELS,
  PREP,
  PREP_OPTIONS,
  RATING,
  RELEASE,
  SCRIPT_NOTES,
  SHOOT,
  STREAMING_BIDS,
  TAKE,
  WIN_BONUS_LINE,
} from "../../copy/project";
import { personName } from "../../copy/names";
import { money } from "../../ui/bands";
import {
  AttributionCard,
  BandChip,
  Button,
  ButtonRow,
  Card,
  CardGrid,
  EscalationLine,
  InfoBox,
  ReadBlock,
  Screen,
  Speaks,
  Stack,
} from "../../ui/controls";
import { asNumberPairs, propBool, propNum, propObj, propStr, type Ctx, type Feature } from "../contract";
import {
  aftermathVm,
  allDialsSet,
  awardCategories,
  awardResultVm,
  costVm,
  dialRows,
  directorOptions,
  emptySceneFlow,
  festivalBids,
  franchises,
  labelledOptions,
  pct,
  playsFor,
  ratingVm,
  resolvedDials,
  orientationOptions,
  sceneOutcomeLine,
  sceneVm,
  shootProgress,
  streamingBids,
  takeVm,
  type CostVm,
  type SceneFlow,
  type SceneVm,
} from "./viewmodel";

/** 17 §1.3 — the half-set scene, client-authoritative because `play_scene()` takes all four dials
 *  at once. Bounded by construction (see ./viewmodel.ts); replaced at every scene boundary. */
let scene: SceneFlow = emptySceneFlow(0);

function useAsync<T>(load: () => Promise<T>): T | null {
  const [value, setValue] = useState<T | null>(null);
  const [started, setStarted] = useState(false);
  if (!started) {
    setStarted(true);
    void load().then(setValue);
  }
  return value;
}

/** The door out of the project chain. `project_status()` is what makes it safe: the hub sees the
 *  half-made film and reopens it at the right screen, so leaving costs nothing. */
function LeaveForNow(props: { ctx: Ctx }): VNode {
  return (
    <Button label={LEAVE.label} disabled={props.ctx.busy} onClick={() => props.ctx.resetTo("year/hub")} />
  );
}

function Loading(props: { eyebrow: string; title?: string; lede?: string }): VNode {
  return (
    <Screen eyebrow={props.eyebrow} title={props.title}>
      {props.lede ? <Speaks>{props.lede}</Speaks> : null}
    </Screen>
  );
}

/* ---- prep (06 §Prep) ----------------------------------------------------------------------------
 * Every option states its trade AND the one durable consequence the engine actually applies. Prep
 * is the only place in the game where a choice permanently changes the person, and the old client
 * offered it as five unexplained words. */

function Prep(_props: Record<string, unknown>, ctx: Ctx): VNode {
  const raw = useAsync(() => ctx.read(() => api.prepOptions()));
  if (raw === null) return <Loading eyebrow={PREP.eyebrow} title={PREP.title} lede={PREP.lede} />;

  const choose = async (key: string) => {
    await ctx.act(() => api.choosePrep(key));
    ctx.replace("project/script-notes");
  };

  return (
    <Screen eyebrow={PREP.eyebrow} title={PREP.title}>
      <Speaks>{PREP.lede}</Speaks>
      <CardGrid>
        {labelledOptions(raw).map((o) => {
          const copy = PREP_OPTIONS[o.key];
          return (
            <Card
              key={o.key}
              title={copy?.label ?? o.label}
              sub={copy?.description}
              meta={copy?.durable}
              onClick={ctx.busy ? undefined : () => void choose(o.key)}
            />
          );
        })}
      </CardGrid>
      <ButtonRow>
        <LeaveForNow ctx={ctx} />
      </ButtonRow>
      <Speaks>{LEAVE.read}</Speaks>
    </Screen>
  );
}

/* ---- script notes (§5.15) ------------------------------------------------------------------------ */

function ScriptNotes(_props: Record<string, unknown>, ctx: Ctx): VNode {
  const loaded = useAsync(async () => ({
    available: await ctx.read(() => api.scriptNotesAvailable()),
    options: await ctx.read(() => api.scriptNoteOptions()),
  }));
  if (loaded === null)
    return <Loading eyebrow={SCRIPT_NOTES.eyebrow} title={SCRIPT_NOTES.title} lede={SCRIPT_NOTES.lede} />;

  const choose = async (key: string) => {
    await ctx.act(() => api.chooseScriptNote(key));
    ctx.replace("project/director");
  };

  return (
    <Screen
      eyebrow={loaded.available ? SCRIPT_NOTES.eyebrow : SCRIPT_NOTES.eyebrowWithout}
      title={SCRIPT_NOTES.title}
    >
      <Speaks>{loaded.available ? SCRIPT_NOTES.lede : SCRIPT_NOTES.ledeWithout}</Speaks>
      <CardGrid>
        {labelledOptions(loaded.options).map((o) => (
          // 12 Class C — without approval the options stay VISIBLE with the bar named. An option
          // that vanishes teaches the player nothing about what they'd need.
          <Card
            key={o.key}
            title={o.label}
            lockedReason={loaded.available ? null : SCRIPT_NOTES.lockedReason}
            onClick={ctx.busy ? undefined : () => void choose(o.key)}
          />
        ))}
      </CardGrid>
      <ButtonRow>
        <Button label={SCRIPT_NOTES.skip} onClick={() => ctx.replace("project/director")} />
        <LeaveForNow ctx={ctx} />
      </ButtonRow>
    </Screen>
  );
}

/* ---- the chair ------------------------------------------------------------------------------------ */

function RequestDirector(_props: Record<string, unknown>, ctx: Ctx): VNode {
  const raw = useAsync(() => ctx.read(() => api.availableDirectors()));
  if (raw === null) return <Loading eyebrow={DIRECTOR.eyebrow} title={DIRECTOR.title} lede={DIRECTOR.lede} />;
  const directors = directorOptions(raw, DIRECTOR.trustLine);

  const request = async (id: string) => {
    await ctx.act(() => api.requestDirector(id));
    ctx.replace("project/marketing");
  };

  return (
    <Screen eyebrow={DIRECTOR.eyebrow} title={DIRECTOR.title}>
      <Speaks>{DIRECTOR.lede}</Speaks>
      {directors.length === 0 ? <Speaks>{DIRECTOR.noneTracked}</Speaks> : null}
      <CardGrid>
        {directors.map((d) => (
          <Card
            key={d.id}
            title={personName(d.id)}
            sub={d.trustLine}
            meta={DIRECTOR.cost(d.cost)}
            lockedReason={d.affordable ? null : DIRECTOR.notEnough(d.favourBalance, d.cost)}
            onClick={ctx.busy ? undefined : () => void request(d.id)}
          />
        ))}
      </CardGrid>
      <ButtonRow>
        <Button label={DIRECTOR.skip} primary onClick={() => ctx.replace("project/marketing")} />
        <LeaveForNow ctx={ctx} />
      </ButtonRow>
    </Screen>
  );
}

/* ---- marketing -------------------------------------------------------------------------------------- */

function Marketing(_props: Record<string, unknown>, ctx: Ctx): VNode {
  const ask = async () => {
    await ctx.act(() => api.requestMarketingPush());
    ctx.replace("project/scene", { index: 0 });
  };
  return (
    <Screen eyebrow={MARKETING.eyebrow} title={MARKETING.title}>
      {/* 06 — the ask and the outcome are different things, and the screen says so before the ask
          rather than after it lands. */}
      <Speaks>{MARKETING.lede}</Speaks>
      <ReadBlock line={MARKETING.read} />
      <ButtonRow>
        <Button label={MARKETING.ask} primary disabled={ctx.busy} onClick={() => void ask()} />
        <Button
          label={MARKETING.skip}
          disabled={ctx.busy}
          onClick={() => {
            scene = emptySceneFlow(0);
            ctx.replace("project/scene", { index: 0 });
          }}
        />
        <LeaveForNow ctx={ctx} />
      </ButtonRow>
    </Screen>
  );
}

/* ---- THE SHOOT (15) ----------------------------------------------------------------------------------
 * The flagship. A scene, a note, and four plays — with the contrast budget as a sentence. */

function noteAttribution(vm: SceneVm): { label: string; value: string }[] {
  // What was asked for, per dial, in the player's vocabulary. The note is four positions, not one,
  // and only the pivot's is dramatised in prose — the rest are stated plainly so the longhand
  // editor and the plays can never disagree about the baseline.
  //
  // Both halves go through the copy tables. `volume` is the engine's key and "Size" is the word
  // the player has for it (18 §1 — never name a stat): rendering the key here would put the
  // engine's own vocabulary on screen, in the one place the note is supposed to be legible.
  return DIAL_ORDER.map((dial) => {
    const position = vm.noteKeys[dial] ?? "with";
    return {
      label: DIAL_LABELS[dial] ?? dial,
      value: POSITION_LABELS[position] ?? position,
    };
  });
}

function SceneScreen(props: Record<string, unknown>, ctx: Ctx): VNode {
  const index = propNum(props, "index", 0);
  const [, bump] = useState(0);
  const [cost, setCost] = useState<CostVm | null>(null);
  const loaded = useAsync(async () => ({
    brief: await ctx.read(() => api.sceneBrief(index)),
    // §A.4 (E6) — the shoot's second axis, asked per scene.
    orientations: await ctx.read(() => api.sceneOrientationOptions(index)),
  }));
  if (loaded === null) return <Loading eyebrow={SHOOT.eyebrow} />;
  const vm = sceneVm(loaded.brief, index);
  const orientations = orientationOptions(loaded.orientations);
  if (scene.index !== index) scene = emptySceneFlow(index);

  // The preview is a pure read that changes nothing (§A.4), so it goes through read() and is safe
  // to re-run on every dial touch.
  const preview = async (choices: Record<string, string>) => {
    const result = await ctx.read(() => api.sceneCostPreview(index, choices));
    setCost(costVm(result));
  };

  const setDial = (dial: keyof SceneFlow["dials"], position: string) => {
    scene = { ...scene, dials: { ...scene.dials, [dial]: position } };
    bump((n) => n + 1);
    void preview(resolvedDials(scene, vm.noteKeys));
  };

  const playIt = (position: string) => {
    setDial(vm.pivotDial, position);
  };

  const setOrientation = async (choice: string, partner: string | null) => {
    await ctx.act(() => api.chooseSceneOrientation(index, choice, partner));
    scene = { ...scene, orientation: choice, partner };
    bump((n) => n + 1);
  };

  const commit = async () => {
    const choices = resolvedDials(scene, vm.noteKeys);
    await ctx.act(() => api.playScene(choices));
    ctx.replace("project/scene-outcome", { index });
  };

  const plays = playsFor(vm);
  const chosenOnPivot = scene.dials[vm.pivotDial];

  return (
    <Screen eyebrow={SHOOT.eyebrow} title={vm.name}>
      {/* The fiction first: the beat, then what you were told to do, then — only if your instinct
          has earned it — how much that note can be trusted. */}
      <Speaks>{vm.description}</Speaks>
      <ReadBlock line={vm.noteLine} source={SHOOT.noteSource} />
      <Speaks>{SHOOT.pivotSource(vm.pivotLabel)}</Speaks>
      {/* 18 §2.3 — silence is the correct UI at note_only. You don't know that you don't know. */}
      {vm.instinctLine ? <Speaks>{vm.instinctLine}</Speaks> : null}

      {scene.longhand ? (
        <Stack>
          {dialRows(vm, scene).map((row) => (
            <Stack key={row.dial} tight>
              <p class="eyebrow">
                {row.label}
                {row.isPivot ? ` — ${SHOOT.pivotMark}` : ""}
              </p>
              <CardGrid>
                {row.options.map((o) => (
                  <Card
                    key={o.position}
                    title={o.label}
                    meta={o.asAsked ? PLAY_ASKED_META : undefined}
                    selected={row.chosen === o.position}
                    onClick={() => setDial(row.dial, o.position)}
                  />
                ))}
              </CardGrid>
            </Stack>
          ))}
        </Stack>
      ) : (
        <CardGrid>
          {plays.map((p) => (
            // 15 §1a — the two facts the writing has to carry: holding back is the best move in the
            // table, and going big is close to a trap. Said as craft wisdom, never as a stat tip.
            <Card
              key={p.position}
              title={p.label}
              sub={p.read}
              meta={p.asAsked ? PLAY_ASKED_META : undefined}
              selected={chosenOnPivot === p.position}
              onClick={() => playIt(p.position)}
            />
          ))}
        </CardGrid>
      )}

      {/* §A.4 (E6) — the second axis. The dials are HOW you play it; this is WHO you play it at,
          and it is the one place the Rolodex reaches into the shoot: generosity puts a scene
          partner in your debt, upstaging spends them. */}
      <Stack tight>
        <p class="eyebrow">{ORIENTATION.heading}</p>
        {orientations.partners.length === 0 ? <Speaks>{ORIENTATION.none}</Speaks> : null}
        <CardGrid>
          {orientations.options.map((o) => (
            <Card
              key={o.key}
              title={o.label}
              sub={ORIENTATION.reads[o.key]}
              selected={scene.orientation === o.key}
              onClick={ctx.busy ? undefined : () => void setOrientation(o.key, scene.partner)}
            />
          ))}
        </CardGrid>
        {/* Naming who is load-bearing, not decoration: generosity's favour is credited to a NAMED
            co-star, so a generous stance with nobody attached earns nothing. */}
        {orientations.partners.length > 0 ? (
          <Stack tight>
            <p class="eyebrow">{ORIENTATION.whoHeading}</p>
            <CardGrid>
              <Card
                title={ORIENTATION.whoNobody}
                selected={scene.partner === null}
                onClick={ctx.busy ? undefined : () => void setOrientation(scene.orientation ?? "neutral", null)}
              />
              {orientations.partners.map((p) => (
                <Card
                  key={p.id}
                  title={personName(p.id)}
                  sub={p.relationshipBand}
                  selected={scene.partner === p.id}
                  onClick={
                    ctx.busy ? undefined : () => void setOrientation(scene.orientation ?? "neutral", p.id)
                  }
                />
              ))}
            </CardGrid>
          </Stack>
        ) : null}
      </Stack>

      {/* 16's one genuinely new visual idea — and its one prohibition. This must never become a
          progress bar; it is a sentence that rewords as you deviate. */}
      {cost ? <EscalationLine text={cost.line} over={cost.overBudget} /> : null}

      <ButtonRow>
        <Button
          label={scene.longhand ? SHOOT.backToPlays : SHOOT.workTheScene}
          onClick={() => {
            scene = { ...scene, longhand: !scene.longhand };
            bump((n) => n + 1);
          }}
        />
        <Button
          label={SHOOT.commit}
          primary
          disabled={ctx.busy}
          onClick={() => void commit()}
        />
      </ButtonRow>
      {scene.longhand && !allDialsSet(scene) ? <Speaks>{SHOOT.workTheSceneMeta}</Speaks> : null}
      <AttributionCard lines={noteAttribution(vm)} />
      <ButtonRow>
        <Button
          label={SHOOT.takeLink}
          disabled={ctx.busy}
          onClick={() => ctx.go("project/take", { index })}
        />
        <LeaveForNow ctx={ctx} />
      </ButtonRow>
    </Screen>
  );
}

/** The marker on a play that is exactly what was asked for — free, whatever was asked (15 §3.3). */
const PLAY_ASKED_META = "What he asked for.";

function Take(props: Record<string, unknown>, ctx: Ctx): VNode {
  const index = propNum(props, "index", 0);
  const [result, setResult] = useState<ReturnType<typeof takeVm> | null>(null);
  const available = useAsync(() => ctx.read(() => api.takeAvailable()));
  if (available === null) return <Loading eyebrow={TAKE.eyebrow} />;

  const ask = async () => {
    const raw = await ctx.act(() => api.requestTake());
    setResult(takeVm(raw, TAKE.granted, TAKE.refused, TAKE.last, TAKE.exhausted));
  };

  return (
    <Screen eyebrow={TAKE.eyebrow}>
      <Speaks>{TAKE.ask}</Speaks>
      {/* 01 rule 10 — the cost is stated before the ask, and it is paid whatever the answer is. */}
      <Speaks>{TAKE.cost}</Speaks>
      {result ? <Speaks>{result.line}</Speaks> : null}
      <ButtonRow>
        <Button
          label={TAKE.askLabel}
          primary
          disabled={ctx.busy || !available || result !== null}
          onClick={() => void ask()}
        />
        <Button
          label={TAKE.declineLabel}
          onClick={() => ctx.replace("project/scene", { index })}
        />
      </ButtonRow>
    </Screen>
  );
}

/** After a printed scene. The engine does not report which of the five outcomes landed, so the
 *  honest line is that nobody in the room tells you — a stated fallback, never a blank screen. */
function SceneOutcome(_props: Record<string, unknown>, ctx: Ctx): VNode {
  // §5.18 — how many scenes are left is a fact about the PROJECT, not about scene_names(): a film
  // is one pass through those three, a season is two (premiere, then finale). Counting off
  // scene_names() alone shot three scenes and released, so every season's finale was padded with
  // neutral positions by _choose_release_series() and half the season was never played.
  const loaded = useAsync(async () => ({
    status: await ctx.read(() => api.projectStatus()),
    // §5.18 names the two passes; the client had them as a constant of its own.
    labels: await ctx.read(() => api.episodeLabels()),
  }));
  if (loaded === null) return <Loading eyebrow={SHOOT.eyebrow} />;
  const st = shootProgress(loaded.status, loaded.labels);
  const more = st.played < st.total;

  return (
    <Screen eyebrow={SHOOT.eyebrow}>
      <Speaks>{sceneOutcomeLine(propStr(_props, "outcome") || null)}</Speaks>
      {st.crossedIntoNewPass ? <Speaks>{SHOOT.passBreak(st.passLabel)}</Speaks> : null}
      <ButtonRow>
        <Button
          label={more ? SHOOT.nextScene : SHOOT.lastScene}
          primary
          onClick={() => {
            if (more) {
              scene = emptySceneFlow(st.nextIndex);
              ctx.replace("project/scene", { index: st.nextIndex });
            } else {
              ctx.replace("project/rating");
            }
          }}
        />
      </ButtonRow>
    </Screen>
  );
}

/* ---- the cut (06 §The Cut / 14 B.2) ----------------------------------------------------------------- */

function Rating(_props: Record<string, unknown>, ctx: Ctx): VNode {
  const loaded = useAsync(async () => ({
    preview: await ctx.read(() => api.ratingPreview()),
    options: await ctx.read(() => api.ratingCutOptions()),
  }));
  if (loaded === null) return <Loading eyebrow={RATING.eyebrow} title={RATING.title} />;
  const vm = ratingVm(loaded.preview);

  const choose = async (key: string) => {
    await ctx.act(() => api.chooseRatingStance(key));
    ctx.replace("project/release");
  };

  if (!vm.cutAvailable) {
    return (
      <Screen eyebrow={RATING.eyebrow}>
        <Speaks>{RATING.fixedLine}</Speaks>
        <ReadBlock line={RATING.band(vm.band)} />
        <Speaks>{RATING.noPressure}</Speaks>
        <ButtonRow>
          <Button label={RELEASE.title} primary onClick={() => ctx.replace("project/release")} />
          <LeaveForNow ctx={ctx} />
        </ButtonRow>
      </Screen>
    );
  }

  const options = labelledOptions(loaded.options);
  return (
    <Screen eyebrow={RATING.eyebrow} title={RATING.title}>
      {/* The reframe players reliably get wrong: the rating was fixed the day you signed. What is
          on offer is a case to make, not a choice to take. */}
      <Speaks>{RATING.fixedLine}</Speaks>
      <ReadBlock line={RATING.band(vm.band)} />
      <Speaks>{RATING.prompt}</Speaks>
      <CardGrid>
        {options.map((o) => {
          // By KEY, never by position — see the note in copy/project.ts.
          const copy = RATING.stances[o.key];
          return (
            <Card
              key={o.key}
              title={copy?.label ?? o.label}
              sub={copy?.read}
              meta={o.label}
              onClick={ctx.busy ? undefined : () => void choose(o.key)}
            />
          );
        })}
      </CardGrid>
    </Screen>
  );
}

/* ---- release (06) ------------------------------------------------------------------------------------ */

function Release(_props: Record<string, unknown>, ctx: Ctx): VNode {
  const raw = useAsync(() => ctx.read(() => api.releaseOptions()));
  if (raw === null) return <Loading eyebrow={RELEASE.eyebrow} title={RELEASE.title} lede={RELEASE.lede} />;

  const choose = async (strategy: string) => {
    if (strategy === "streaming") {
      ctx.go("project/streaming-bids", { strategy });
      return;
    }
    if (strategy === "festival") {
      ctx.go("project/festival-bids", { strategy });
      return;
    }
    await resolve(ctx, strategy);
  };

  return (
    <Screen eyebrow={RELEASE.eyebrow} title={RELEASE.title}>
      {/* 06 — the request-vs-outcome distinction IS this screen. */}
      <Speaks>{RELEASE.lede}</Speaks>
      <CardGrid>
        {labelledOptions(raw).map((o) => (
          <Card key={o.key} title={o.label} onClick={ctx.busy ? undefined : () => void choose(o.key)} />
        ))}
      </CardGrid>
    </Screen>
  );
}

/** The one call that resolves the whole project. Everything collected since offer_board() is
 *  spent here, so it is also where the aftermath's data comes from. */
async function resolve(ctx: Ctx, strategy: string, streamingMultiplier?: number | null): Promise<void> {
  const summary = await ctx.act(() => api.chooseRelease(strategy, streamingMultiplier ?? null));
  const series = await ctx.read(() => api.isSeries());
  ctx.resetTo(series ? "project/aftermath-series" : "project/aftermath-film", { summary });
}

function StreamingBidsScreen(props: Record<string, unknown>, ctx: Ctx): VNode {
  const strategy = propStr(props, "strategy", "streaming");
  const raw = useAsync(() => ctx.read(() => api.streamingBidOptions()));
  if (raw === null)
    return <Loading eyebrow={STREAMING_BIDS.eyebrow} title={STREAMING_BIDS.title} lede={STREAMING_BIDS.lede} />;

  return (
    <Screen eyebrow={STREAMING_BIDS.eyebrow} title={STREAMING_BIDS.title}>
      {/* A flat number, paid whatever happens after — including the fact that nobody will ever tell
          you how many people watched. That is the trade, said before it is taken. */}
      <Speaks>{STREAMING_BIDS.lede}</Speaks>
      <CardGrid>
        {streamingBids(raw).map((b) => (
          <Card
            key={`${b.studioId}-${b.isOwnHouse ? "own" : "out"}`}
            title={b.studioName}
            sub={b.isOwnHouse ? STREAMING_BIDS.selfDistribute : undefined}
            meta={STREAMING_BIDS.payout(money(b.payoutMillions))}
            onClick={ctx.busy ? undefined : () => void resolve(ctx, strategy, b.multiplier)}
          />
        ))}
      </CardGrid>
    </Screen>
  );
}

function FestivalBidsScreen(props: Record<string, unknown>, ctx: Ctx): VNode {
  const strategy = propStr(props, "strategy", "festival");
  const raw = useAsync(() => ctx.read(() => api.festivalBidOptions()));
  if (raw === null)
    return <Loading eyebrow={FESTIVAL_BIDS.eyebrow} title={FESTIVAL_BIDS.title} lede={FESTIVAL_BIDS.lede} />;

  return (
    <Screen eyebrow={FESTIVAL_BIDS.eyebrow} title={FESTIVAL_BIDS.title}>
      <Speaks>{FESTIVAL_BIDS.lede}</Speaks>
      {/* Mechanical gate text, plain on purpose: this is the pool, not the deal. Who actually buys
          it gets decided on the night, against the film you made. */}
      <Speaks>{FESTIVAL_BIDS.gate}</Speaks>
      <CardGrid>
        {festivalBids(raw).map((b) => (
          <Card
            key={`${b.studioId}-${b.isOwnHouse ? "own" : "out"}`}
            title={b.studioName}
            sub={b.isOwnHouse ? FESTIVAL_BIDS.selfRelease : undefined}
            meta={FESTIVAL_BIDS.payout(money(b.payoutMillions))}
            onClick={ctx.busy ? undefined : () => void resolve(ctx, strategy)}
          />
        ))}
      </CardGrid>
    </Screen>
  );
}

/* ---- the aftermath ---------------------------------------------------------------------------------- */

function AftermathFilm(props: Record<string, unknown>, ctx: Ctx): VNode {
  const vm = aftermathVm(propObj(props, "summary"), false);
  if (vm.isSeries) return <AftermathSeriesBody vm={vm} ctx={ctx} />;

  return (
    <Screen eyebrow={AFTERMATH_FILM.eyebrow} title={AFTERMATH_FILM.title}>
      {/* You asked. They decided. Both are reported, always, in that order. */}
      <Speaks>
        {vm.studioOverruled
          ? AFTERMATH_FILM.overruled(vm.requestedRelease, vm.releaseLabel)
          : AFTERMATH_FILM.asAsked(vm.releaseLabel)}
      </Speaks>
      {vm.marketingRequested ? (
        <Speaks>{vm.marketingHonored ? AFTERMATH_FILM.pushHonored : AFTERMATH_FILM.pushIgnored}</Speaks>
      ) : null}
      {vm.ratingStudioPressure ? (
        <Speaks>{vm.ratingCutForced ? AFTERMATH_FILM.ratingForced : AFTERMATH_FILM.ratingHeld}</Speaks>
      ) : null}

      <AttributionCard
        lines={[
          { label: "Critics", value: vm.criticBand },
          { label: "Audiences", value: vm.audienceBand },
          { label: "It made", value: vm.roiBand },
          { label: "Box office", value: money(vm.grossMillions) },
          { label: "Against", value: money(vm.budgetMillions + vm.marketingMillions) },
        ]}
      />
      <div class="card-meta">
        <BandChip band={vm.performanceBand} />
      </div>

      {vm.weeklyGross.length > 0 ? (
        <InfoBox>
          <div class="card-title">{AFTERMATH_FILM.curve}</div>
          {vm.weeklyGross.map((w, i) => (
            <div class="card-sub" key={i}>
              {money(w)}
            </div>
          ))}
        </InfoBox>
      ) : null}

      <Speaks>{AFTERMATH_FILM.noteChoice(vm.directorNoteChoice)}</Speaks>
      {vm.boxOfficeBonusMillions > 0 ? (
        <AttributionCard
          lines={[{ label: "Your bonus", value: money(vm.boxOfficeBonusMillions), tone: "good" }]}
        />
      ) : null}
      {/* A.7 — rare and NAMED. A sentence, not a stat. Renders only when the engine says so. */}
      {vm.isLandmark ? (
        <Stack>
          <Speaks>{LANDMARK.line}</Speaks>
          <Speaks>{LANDMARK.second}</Speaks>
        </Stack>
      ) : null}
      {vm.festivalSalePending && vm.expectedReleaseYear !== null ? (
        <Speaks>{AFTERMATH_FILM.festivalPending(vm.expectedReleaseYear)}</Speaks>
      ) : null}

      <ButtonRow>
        <Button
          label={AFTERMATH_FILM.continueLabel}
          primary
          onClick={() => ctx.resetTo("project/awards-offer")}
        />
      </ButtonRow>
    </Screen>
  );
}

function AftermathSeriesBody(props: {
  vm: Extract<ReturnType<typeof aftermathVm>, { isSeries: true }>;
  ctx: Ctx;
}): VNode {
  const { vm, ctx } = props;
  return (
    <Screen eyebrow={AFTERMATH_SERIES.eyebrow} title={AFTERMATH_SERIES.title}>
      {/* 15 §8 — stated plainly, because two episodes deciding a season is otherwise the kind of
          thing a player discovers as a bug. */}
      <Speaks>{AFTERMATH_SERIES.echoLine}</Speaks>
      <AttributionCard
        lines={[
          { label: "Critics", value: vm.criticBand },
          { label: "Audiences", value: vm.audienceBand },
          { label: "It made", value: vm.roiBand },
        ]}
      />
      <Speaks>{AFTERMATH_SERIES.license(money(vm.licenseMillions))}</Speaks>
      <Speaks>
        {AFTERMATH_SERIES.retention(pct(vm.finalRetentionPct), pct(vm.averageRetentionPct))}
      </Speaks>
      {vm.renewalChance !== null ? (
        <Speaks>{AFTERMATH_SERIES.chance(pct(vm.renewalChance * 100))}</Speaks>
      ) : null}
      <Speaks>
        {!vm.renewable
          ? AFTERMATH_SERIES.notRenewable
          : vm.renewed
            ? AFTERMATH_SERIES.renewedYes
            : AFTERMATH_SERIES.renewedNo}
      </Speaks>
      <ButtonRow>
        <Button
          label={AFTERMATH_SERIES.continueLabel}
          primary
          onClick={() => ctx.resetTo("project/awards-offer")}
        />
      </ButtonRow>
    </Screen>
  );
}

function AftermathSeries(props: Record<string, unknown>, ctx: Ctx): VNode {
  const vm = aftermathVm(propObj(props, "summary"), true);
  if (!vm.isSeries) return AftermathFilm(props, ctx);
  return <AftermathSeriesBody vm={vm} ctx={ctx} />;
}

/* ---- awards (06 §Awards) ------------------------------------------------------------------------------ */

function AwardsOffer(_props: Record<string, unknown>, ctx: Ctx): VNode {
  const loaded = useAsync(async () => ({
    available: await ctx.read(() => api.awardsCampaignAvailable()),
    categories: await ctx.read(() => api.availableAwardCategories()),
  }));
  if (loaded === null)
    return <Loading eyebrow={AWARDS.offer.eyebrow} title={AWARDS.offer.title} lede={AWARDS.offer.lede} />;
  const categories = awardCategories(loaded.categories, AWARD_CATEGORY);
  const can = loaded.available && categories.length > 0;

  return (
    <Screen eyebrow={AWARDS.offer.eyebrow} title={AWARDS.offer.title}>
      <Speaks>{AWARDS.offer.lede}</Speaks>
      <Speaks>{can ? AWARDS.offer.eligible(categories.length) : AWARDS.offer.none}</Speaks>
      <ButtonRow>
        <Button
          label={AWARDS.offer.campaign}
          primary
          disabled={!can}
          onClick={() => ctx.go("project/awards-campaign")}
        />
        <Button label={AWARDS.offer.skip} onClick={() => ctx.resetTo("project/franchise")} />
      </ButtonRow>
    </Screen>
  );
}

function AwardsCampaign(_props: Record<string, unknown>, ctx: Ctx): VNode {
  const [category, setCategory] = useState<string | null>(null);
  const [fraud, setFraud] = useState(false);
  const loaded = useAsync(async () => ({
    categories: await ctx.read(() => api.availableAwardCategories()),
    // The engine owns what a campaign costs (awards.CAMPAIGN_COST_LO/HI) and actually deducts it.
    // The client used to invent four numbers of its own, which is a silent disagreement waiting.
    spends: await ctx.read(() => api.campaignSpendOptions()),
  }));
  if (loaded === null)
    return <Loading eyebrow={AWARDS.campaign.eyebrow} title={AWARDS.campaign.title} lede={AWARDS.campaign.lede} />;
  const categories = awardCategories(loaded.categories, AWARD_CATEGORY);
  const spends = asNumberPairs(loaded.spends);
  const fraudAvailable = categories.some((c) => c.key === "supporting");

  const run = async (spend: number) => {
    const result = await ctx.act(() => api.runAwardsCampaign(category ?? "supporting", spend, fraud));
    ctx.replace("project/awards-result", { result, category, fraud });
  };

  return (
    <Screen eyebrow={AWARDS.campaign.eyebrow} title={AWARDS.campaign.title}>
      {/* The lane matters more than the money, so the ceiling is shown AS A READ per room — which
          is what makes category choice a decision rather than a guess. */}
      <Speaks>{AWARDS.campaign.lede}</Speaks>
      <CardGrid>
        {categories.map((c) => (
          <Card
            key={c.key}
            title={c.name}
            sub={c.read}
            selected={category === c.key}
            onClick={() => setCategory(c.key)}
          />
        ))}
      </CardGrid>
      {/* Both halves of the trade stated before it is taken: a real advantage, and a real chance of
          getting caught — and getting caught is the kind of thing people repeat. */}
      <CardGrid>
        <Card
          title={AWARDS.campaign.fraudLabel}
          sub={AWARDS.campaign.fraudRead}
          selected={fraud}
          lockedReason={fraudAvailable ? null : AWARDS.campaign.fraudUnavailable}
          onClick={() => setFraud((f) => !f)}
        />
      </CardGrid>
      <p class="eyebrow">{AWARDS.campaign.run}</p>
      <CardGrid>
        {spends.map((s) => (
          <Card
            key={s.amount}
            title={s.label}
            lockedReason={category === null ? AWARDS.campaign.lede : null}
            onClick={ctx.busy ? undefined : () => void run(s.amount)}
          />
        ))}
      </CardGrid>
    </Screen>
  );
}

function AwardsResult(props: Record<string, unknown>, ctx: Ctx): VNode {
  const vm = awardResultVm(propObj(props, "result"));
  const fraud = propBool(props, "fraud");
  return (
    <Screen eyebrow={AWARDS.result.eyebrow}>
      <Speaks>
        {vm.won ? AWARDS.result.won : vm.nominated ? AWARDS.result.nominated : AWARDS.result.lost}
      </Speaks>
      {vm.narrativeBonus ? <Speaks>{NARRATIVE_BONUS_LINE}</Speaks> : null}
      {/* The win bonus moves exactly one Standing meter. Which one is said as a consequence in the
          world, never as the meter's name (18 §1). */}
      {vm.won && vm.bonusMeter && WIN_BONUS_LINE[vm.bonusMeter] ? (
        <Speaks>{WIN_BONUS_LINE[vm.bonusMeter]}</Speaks>
      ) : null}
      {fraud && vm.fraudCaught ? <Speaks>{FRAUD_CAUGHT_LINE}</Speaks> : null}
      <ButtonRow>
        <Button
          label={AWARDS.result.continueLabel}
          primary
          onClick={() => ctx.resetTo("project/franchise")}
        />
      </ButtonRow>
    </Screen>
  );
}

/* ---- franchise ------------------------------------------------------------------------------------------ */

function Franchise(_props: Record<string, unknown>, ctx: Ctx): VNode {
  const raw = useAsync(() => ctx.read(() => api.franchiseStatus()));
  if (raw === null) return <Loading eyebrow={FRANCHISE.eyebrow} title={FRANCHISE.title} />;
  const all = franchises(raw);

  return (
    <Screen eyebrow={FRANCHISE.eyebrow} title={FRANCHISE.title}>
      {all.length === 0 ? <Speaks>{FRANCHISE.none}</Speaks> : null}
      {all.map((f) => (
        <InfoBox key={f.id}>
          <div class="card-title">{f.id}</div>
          <div class="card-sub">{FRANCHISE.installment(f.installmentNumber)}</div>
          <div class="card-sub">{f.isLead ? FRANCHISE.lead : FRANCHISE.notLead}</div>
          {f.exitType && f.exitYear !== null ? (
            <div class="card-meta">{FRANCHISE.exit(f.exitType, f.exitYear)}</div>
          ) : null}
        </InfoBox>
      ))}
      <ButtonRow>
        <Button label={FRANCHISE.continueLabel} primary onClick={() => ctx.resetTo("year/hub")} />
      </ButtonRow>
    </Screen>
  );
}

export const project: Feature = {
  screens: {
    "project/prep": Prep,
    "project/script-notes": ScriptNotes,
    "project/director": RequestDirector,
    "project/marketing": Marketing,
    "project/scene": SceneScreen,
    "project/take": Take,
    "project/scene-outcome": SceneOutcome,
    "project/rating": Rating,
    "project/release": Release,
    "project/streaming-bids": StreamingBidsScreen,
    "project/festival-bids": FestivalBidsScreen,
    "project/aftermath-film": AftermathFilm,
    "project/aftermath-series": AftermathSeries,
    "project/awards-offer": AwardsOffer,
    "project/awards-campaign": AwardsCampaign,
    "project/awards-result": AwardsResult,
    "project/franchise": Franchise,
  },
};
