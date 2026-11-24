// web-design/09-directing.md — THE SECOND CAREER.
//
// The engine's `directing_unlocked()` has always returned True and the whole ten-action development
// loop has always been there; the old client exposed a fraction of it behind a menu item, which is
// why 09 reads as a discovery document rather than a feature spec. Nothing below adds a mechanic.
// It gives the loop that already runs — several projects, one action a quarter, momentum decaying
// on everything you don't touch — a surface where the decay is visible and the triage is the game.
//
// 08 §3 — this file is the feature's composition root: the ONE place in features/directing/ that
// may call the generated api. Screens take view models and injected actions; ./viewmodel.ts is
// pure. Delete this directory and one line of registry.ts and the feature is gone.
import type { VNode } from "preact";
import { useState } from "preact/hooks";

import * as api from "../../api/session.generated";
import {
  ACTION,
  ACTION_TRADES,
  AWARDS,
  BECOME,
  CARD,
  CASTING,
  DEAL,
  DIR_RELEASE,
  DIR_SCRIPT_NOTE,
  EDIT,
  EXPANSION,
  FINAL_CUT,
  GREENLIGHT_FACTORS,
  HIRE_OFFER,
  NEEDLE_DROPS,
  PITCH,
  PROJECT,
  SCORE,
  SHOOT_STYLE,
  SIGNATURE,
  SLATE,
} from "../../copy/directing";
import { personName } from "../../copy/names";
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
import { asNumberPairs, propNum, propObj, propStr, type Ctx, type Feature } from "../contract";
import { useAsync } from "../useAsync";
import {
  actionResultVm,
  askOutcomeVm,
  attachTargets,
  axesFor,
  budgetTiers,
  composerOptions,
  editOutcomeVm,
  emptyActionFlow,
  emptyPitchFlow,
  expansionVm,
  finalCutVm,
  franchiseOptions,
  genreDemand,
  greenlightFactors,
  hireComposerVm,
  hireOfferVm,
  labelledOptions,
  millions,
  modifiersComplete,
  needleDropVm,
  projectAt,
  rebootOptions,
  scoreGenres,
  slateVm,
  spinoffOptions,
  titleCase,
  type ActionFlow,
  type PitchFlow,
  type ProjectCardVm,
  type SlateVm,
} from "./viewmodel";

/* ---- flow state (17 §1.3) ---------------------------------------------------------------------
 * Two flows, both client-authoritative because the engine has no notion of a half-made pitch or a
 * half-chosen action. Both are bounded by construction (see ./viewmodel.ts), both reset on entry,
 * and both die the moment the engine call they were assembling returns. */
let pitch: PitchFlow = emptyPitchFlow();
let act: ActionFlow = emptyActionFlow(0);

/** Every screen here reads the same slate. One helper so no two screens can disagree about what
 *  "the project at index 2" is. */
function useSlate(ctx: Ctx): SlateVm | null {
  const raw = useAsync(() => ctx.read(() => api.directorStatus()));
  return raw === null ? null : slateVm(raw, SLATE.groups);
}

function Loading(props: { eyebrow: string; title?: string; lede?: string }): VNode {
  return (
    <Screen eyebrow={props.eyebrow} title={props.title}>
      {props.lede ? <Speaks>{props.lede}</Speaks> : null}
    </Screen>
  );
}

/* ---- 09 §2: the door that was never locked ---------------------------------------------------- */

function Become(_props: Record<string, unknown>, ctx: Ctx): VNode {
  const step = async () => {
    await ctx.act(() => api.becomeDirector());
    ctx.resetTo("directing/slate");
  };
  return (
    <Screen eyebrow={BECOME.eyebrow} title={BECOME.title}>
      <Speaks>{BECOME.lede}</Speaks>
      <Speaks>{BECOME.meta}</Speaks>
      <ButtonRow>
        {ctx.chrome.isDirecting ? (
          <Button label={SLATE.open} primary onClick={() => ctx.resetTo("directing/slate")} />
        ) : (
          <Button label={BECOME.cta} primary disabled={ctx.busy} onClick={() => void step()} />
        )}
        {/* becomeDirector() is permanent and it resets you to the bottom of a second career. A
            screen that says "you start again, at the bottom" and then offers exactly one button
            reads as a corridor, not a choice — the only way out was the top bar's home control,
            which is not where anyone looks when they are deciding something. */}
        <Button label={BECOME.decline} disabled={ctx.busy} onClick={() => ctx.resetTo("year/hub")} />
      </ButtonRow>
      {ctx.chrome.isDirecting ? <Speaks>{BECOME.already}</Speaks> : null}
    </Screen>
  );
}

/* ---- 09 §4: the slate — the actual directing game ---------------------------------------------- */

function ProjectCard(props: { card: ProjectCardVm; onOpen: () => void }): VNode {
  const c = props.card;
  return (
    <Card
      title={c.title}
      sub={c.budgetLine}
      meta={c.shooting ? c.shootLine : c.devLine}
      onClick={props.onOpen}
    >
      <div class="card-meta">
        <BandChip band={c.momentumBand} />
      </div>
      <div class="card-sub">{c.scriptReadLine}</div>
      <div class="card-sub">{c.bankabilityLine}</div>
      {c.attachments.length === 0 ? (
        <div class="card-sub">{CARD.attachmentsNone}</div>
      ) : (
        c.attachments.map((a) => (
          <div class="card-sub" key={a.id}>
            {a.line}
          </div>
        ))
      )}
      {c.stateLines.map((line) => (
        <div class="card-meta" key={line}>
          {line}
        </div>
      ))}
    </Card>
  );
}

function Slate(_props: Record<string, unknown>, ctx: Ctx): VNode {
  const slate = useSlate(ctx);
  if (!slate) return <Loading eyebrow={SLATE.eyebrow} title={SLATE.title} lede={SLATE.lede} />;

  const openPitch = () => {
    pitch = emptyPitchFlow();
    ctx.go(slate.canStartNew ? "directing/pitch-what" : "directing/pitch-blocked");
  };

  return (
    <Screen eyebrow={SLATE.eyebrow} title={SLATE.title}>
      <Speaks>{SLATE.lede}</Speaks>
      {/* 02's FIX — the year's real budget, as four discrete things you spend, never a bar (16). */}
      <InfoBox>
        <Quarters left={slate.quartersLeft} total={slate.quartersPerYear} label={SLATE.eyebrow} />
        <div class="card-sub">
          {slate.quartersLeft > 0
            ? SLATE.quartersLine(slate.quartersLeft, slate.quartersPerYear)
            : SLATE.quartersSpent}
        </div>
        {/* A bare band chip reads as a floating word ("low") with nothing to attach it to, and 09
            §6 already has the sentence. The sentence is also what satisfies 16's "never colour
            alone" here — it states the band in words, so a chip repeating it adds nothing. */}
        {slate.legibilityBand ? (
          <div class="card-meta">{SIGNATURE.current(slate.legibilityBand)}</div>
        ) : null}
        {/* `signature_top_*` is an argmax over the signature vectors, so at zero credits it
            returns the first key of each tie — a director who has never shot a frame was being
            told "You keep making naturalist, bleak, family films." Legibility is 0.0 there, which
            is the engine correctly saying there is no pattern yet; the sentence has to wait for
            something to have a pattern ABOUT. */}
        {slate.credits > 0 && slate.topVisual && slate.topTonal && slate.topThematic ? (
          <div class="card-sub">
            {SLATE.signature(slate.topVisual, slate.topTonal, slate.topThematic)}
          </div>
        ) : null}
        {slate.lateStyle ? <div class="card-sub">{SLATE.lateStyle}</div> : null}
      </InfoBox>

      {slate.isEmpty ? <Speaks>{SLATE.empty}</Speaks> : null}
      {slate.groups.map((group) => (
        <Stack key={group.key}>
          <p class="eyebrow">{group.heading}</p>
          <CardGrid>
            {group.projects.map((c) => (
              <ProjectCard
                key={c.index}
                card={c}
                onOpen={() => ctx.go("directing/project", { index: c.index })}
              />
            ))}
          </CardGrid>
        </Stack>
      ))}

      {/* 09 §7.2 / §8 — the release tail. Always shown, so the shape of a directing career is
          visible from the slate; each one states its own gate when it is empty rather than
          appearing out of nowhere the year it happens to apply. */}
      <CardGrid>
        <Card title={SLATE.edit} sub={SLATE.editMeta} onClick={() => ctx.go("directing/edit")} />
        <Card
          title={SLATE.expansion}
          sub={SLATE.expansionMeta}
          onClick={() => ctx.go("directing/expansion")}
        />
        <Card title={SLATE.awards} sub={SLATE.awardsMeta} onClick={() => ctx.go("directing/awards")} />
      </CardGrid>

      <ButtonRow>
        <Button label={SLATE.pitch} primary disabled={ctx.busy} onClick={openPitch} />
        <Button
          label={SLATE.checkHire}
          disabled={ctx.busy}
          onClick={() => ctx.go("directing/hire-offer")}
        />
      </ButtonRow>
    </Screen>
  );
}

/* ---- the project hub --------------------------------------------------------------------------- */

function Project(props: Record<string, unknown>, ctx: Ctx): VNode {
  const index = propNum(props, "index", -1);
  const slate = useSlate(ctx);
  if (!slate) return <Loading eyebrow={PROJECT.eyebrow} />;
  const card = projectAt(slate, index);
  if (!card) {
    return (
      <Screen eyebrow={PROJECT.eyebrow}>
        <Speaks>{PROJECT.missing}</Speaks>
        <ButtonRow>
          <Button
            label={ACTION.result.continue}
            primary
            onClick={() => ctx.resetTo("directing/slate")}
          />
        </ButtonRow>
      </Screen>
    );
  }

  const takeAction = () => {
    act = emptyActionFlow(card.index);
    ctx.go("directing/action", { index: card.index });
  };
  const scrap = async () => {
    await ctx.act(() => api.scrapDirectingProject(card.index));
    ctx.resetTo("directing/slate");
  };

  const noQuarters = slate.quartersLeft <= 0;

  return (
    <Screen eyebrow={PROJECT.eyebrow} title={card.title}>
      <AttributionCard
        lines={[
          { label: PROJECT.eyebrow, value: card.genreLine },
          { label: ACTION.result.momentum, value: card.momentumBand },
        ]}
      />
      <ReadBlock line={card.scriptReadLine} source={card.bankabilityLine} />
      {card.attachments.map((a) => (
        <Speaks key={a.id}>{a.line}</Speaks>
      ))}
      {card.stateLines.map((line) => (
        <Speaks key={line}>{line}</Speaks>
      ))}
      <Speaks>{card.isRegisterBreak ? PROJECT.registerBreak : PROJECT.registerHeld}</Speaks>

      <ButtonRow>
        <Button
          label={PROJECT.takeAction}
          primary
          disabled={ctx.busy || noQuarters || card.shooting}
          onClick={takeAction}
        />
      </ButtonRow>
      {noQuarters ? <Speaks>{ACTION.noQuarters}</Speaks> : null}

      <CardGrid>
        <Card
          title={PROJECT.signature}
          onClick={() => ctx.go("directing/signature", { index: card.index })}
        />
        <Card title={PROJECT.deal} onClick={() => ctx.go("directing/deal", { index: card.index })} />
        <Card
          title={PROJECT.casting}
          onClick={() => ctx.go("directing/casting", { index: card.index })}
        />
        <Card
          title={PROJECT.shootStyle}
          onClick={() => ctx.go("directing/shoot-style", { index: card.index })}
        />
        <Card
          title={PROJECT.finalCut}
          onClick={() => ctx.go("directing/final-cut", { index: card.index })}
        />
        <Card
          title={PROJECT.score}
          onClick={() => ctx.go("directing/score", { index: card.index })}
        />
        <Card
          title={PROJECT.scriptNote}
          onClick={() => ctx.go("directing/script-note", { index: card.index })}
        />
        <Card
          title={PROJECT.release}
          onClick={() => ctx.go("directing/release", { index: card.index })}
        />
        <Card
          title={PROJECT.scrap}
          sub={PROJECT.scrapNote}
          onClick={ctx.busy ? undefined : () => void scrap()}
        />
      </CardGrid>
    </Screen>
  );
}

/* ---- 09 §3: the pitch, in five steps ----------------------------------------------------------- */

function PitchBlocked(props: Record<string, unknown>, ctx: Ctx): VNode {
  const franchise = propStr(props, "franchise");
  return (
    <Screen eyebrow={PITCH.blocked.eyebrow} title={PITCH.blocked.title}>
      <Speaks>{franchise ? PITCH.blocked.inFlight(franchise) : PITCH.blocked.slateFull}</Speaks>
      <ButtonRow>
        <Button label={PITCH.blocked.back} primary onClick={() => ctx.resetTo("directing/slate")} />
      </ButtonRow>
    </Screen>
  );
}

function PitchWhat(_props: Record<string, unknown>, ctx: Ctx): VNode {
  const loaded = useAsync(async () => ({
    franchises: await ctx.read(() => api.directingFranchiseOptions()),
    // 09 §9 — the two verbs that make your own back catalogue an input rather than a record.
    spinoffs: await ctx.read(() => api.directingSpinoffOptions()),
    reboots: await ctx.read(() => api.directingRebootOptions()),
  }), ctx.revision);
  if (loaded === null)
    return <Loading eyebrow={PITCH.what.eyebrow} title={PITCH.what.title} lede={PITCH.what.lede} />;
  const franchises = franchiseOptions(loaded.franchises, PITCH.what.sequelSub);
  const spinoffs = spinoffOptions(loaded.spinoffs, PITCH.what.spinoffSub);
  const reboots = rebootOptions(loaded.reboots, PITCH.what.rebootSub);

  const pick = (what: PitchFlow["what"], franchiseId: string | null) => {
    pitch = { ...pitch, step: 2, what, franchiseId };
    ctx.go("directing/pitch-kind");
  };

  // A spin-off is created outright and is immediately pitchable, so it goes straight into the
  // flow as the franchise it just became.
  const spinOff = async (parentId: string) => {
    const newId = await ctx.act(() => api.launchDirectingSpinoff(parentId));
    if (newId) pick("franchise", newId);
  };

  // A reboot is a real ask against how long it has been cold — it can simply be refused, and a
  // refusal costs nothing, so it stays on the screen to try again another year.
  const reboot = async (id: string) => {
    const granted = await ctx.act(() => api.pitchReboot(id));
    if (granted) pick("franchise", id);
    else ctx.replace("directing/reboot-refused");
  };

  return (
    <Screen eyebrow={PITCH.what.eyebrow} title={PITCH.what.title}>
      <Speaks>{PITCH.what.lede}</Speaks>
      <CardGrid>
        <Card
          title={PITCH.what.original}
          sub={PITCH.what.originalSub}
          onClick={() => pick("original", null)}
        />
        <Card
          title={PITCH.what.newProperty}
          sub={PITCH.what.newPropertySub}
          onClick={() => pick("new_property", null)}
        />
      </CardGrid>
      <p class="eyebrow">{PITCH.what.sequelHeading}</p>
      {franchises.length === 0 ? (
        <Speaks>{PITCH.what.noFranchises}</Speaks>
      ) : (
        <CardGrid>
          {franchises.map((f) => (
            <Card
              key={f.id}
              title={titleCase(f.genre)}
              sub={f.sub}
              meta={f.youDirectedTheLastOne ? PITCH.what.youDirectedIt : undefined}
              onClick={() => pick("franchise", f.id)}
            />
          ))}
        </CardGrid>
      )}
      <p class="eyebrow">{PITCH.what.spinoffHeading}</p>
      {spinoffs.length === 0 ? (
        <Speaks>{PITCH.what.noSpinoffs}</Speaks>
      ) : (
        <CardGrid>
          {spinoffs.map((f) => (
            <Card
              key={f.franchiseId}
              title={titleCase(f.genre)}
              sub={f.sub}
              onClick={ctx.busy ? undefined : () => void spinOff(f.franchiseId)}
            />
          ))}
        </CardGrid>
      )}

      <p class="eyebrow">{PITCH.what.rebootHeading}</p>
      {reboots.length === 0 ? (
        <Speaks>{PITCH.what.noReboots}</Speaks>
      ) : (
        <CardGrid>
          {reboots.map((f) => (
            <Card
              key={f.franchiseId}
              title={titleCase(f.genre)}
              sub={f.sub}
              meta={PITCH.what.rebootAsk}
              onClick={ctx.busy ? undefined : () => void reboot(f.franchiseId)}
            />
          ))}
        </CardGrid>
      )}

      <ButtonRow>
        <Button label={PITCH.back} onClick={() => ctx.back()} />
      </ButtonRow>
    </Screen>
  );
}

function RebootRefused(_props: Record<string, unknown>, ctx: Ctx): VNode {
  return (
    <Screen eyebrow={PITCH.what.rebootHeading}>
      <Speaks>{PITCH.what.rebootRefused}</Speaks>
      <ButtonRow>
        <Button label={PITCH.blocked.back} primary onClick={() => ctx.resetTo("directing/slate")} />
      </ButtonRow>
    </Screen>
  );
}

function PitchKind(_props: Record<string, unknown>, ctx: Ctx): VNode {
  const [, bump] = useState(0);
  const loaded = useAsync(async () => ({
    genres: await ctx.read(() => api.directorGenreOptions()),
    // 07 — the trades say what the town wants; this puts that read next to the choice it prices.
    demand: await ctx.read(() => api.genreDemandStatus()),
  }));
  if (loaded === null)
    return <Loading eyebrow={PITCH.step(2, pitch.what === "franchise")} title={PITCH.kind.title} lede={PITCH.kind.lede} />;
  const genres = labelledOptions(loaded.genres);
  const demand = genreDemand(loaded.demand);
  const set = (patch: Partial<PitchFlow>) => {
    pitch = { ...pitch, ...patch };
    bump((n) => n + 1);
  };

  return (
    <Screen eyebrow={PITCH.step(2, pitch.what === "franchise")} title={PITCH.kind.title}>
      <Speaks>{PITCH.kind.lede}</Speaks>
      <p class="eyebrow">{PITCH.kind.primary}</p>
      <CardGrid>
        {genres.map((g) => (
          <Card
            key={g.key}
            title={g.label}
            sub={demand[g.key] ? PITCH.kind.demand(demand[g.key]!) : undefined}
            selected={pitch.genre === g.key}
            onClick={() => set({ genre: g.key })}
          />
        ))}
      </CardGrid>
      <p class="eyebrow">{PITCH.kind.secondary}</p>
      <CardGrid>
        <Card
          title={PITCH.kind.secondaryNone}
          selected={pitch.secondaryGenre === null}
          onClick={() => set({ secondaryGenre: null })}
        />
        {genres
          .filter((g) => g.key !== pitch.genre)
          .map((g) => (
            <Card
              key={g.key}
              title={g.label}
              selected={pitch.secondaryGenre === g.key}
              onClick={() => set({ secondaryGenre: g.key })}
            />
          ))}
      </CardGrid>
      <CardGrid>
        <Card
          title={PITCH.kind.liveAction}
          sub={PITCH.kind.liveActionSub}
          selected={!pitch.isAnimation}
          onClick={() => set({ isAnimation: false })}
        />
        <Card
          title={PITCH.kind.animation}
          sub={PITCH.kind.animationSub}
          selected={pitch.isAnimation}
          onClick={() => set({ isAnimation: true })}
        />
      </CardGrid>
      <ButtonRow>
        <Button label={PITCH.back} onClick={() => ctx.back()} />
        <Button
          label={PITCH.kind.next}
          primary
          disabled={pitch.genre === null}
          onClick={() => {
            pitch = { ...pitch, step: 3 };
            ctx.go("directing/pitch-budget");
          }}
        />
      </ButtonRow>
    </Screen>
  );
}

function PitchBudget(_props: Record<string, unknown>, ctx: Ctx): VNode {
  const raw = useAsync(() => ctx.read(() => api.directorBudgetTierOptions()));
  if (raw === null)
    return (
      <Loading eyebrow={PITCH.step(3, pitch.what === "franchise")} title={PITCH.budget.title} lede={PITCH.budget.lede} />
    );
  const tiers = budgetTiers(raw, PITCH.budget.range);

  return (
    <Screen eyebrow={PITCH.step(3, pitch.what === "franchise")} title={PITCH.budget.title}>
      {/* 09 §3 — a tier is a sampled range. The label carries the engine's own "~$40M", and the
          lede says outright that you don't pick the number. */}
      <Speaks>{PITCH.budget.lede}</Speaks>
      <CardGrid>
        {tiers.map((t) => (
          <Card
            key={t.key}
            title={t.label}
            sub={t.rangeNote}
            selected={pitch.budgetTier === t.key}
            onClick={() => {
              pitch = { ...pitch, step: 4, budgetTier: t.key };
              ctx.go("directing/pitch-financing");
            }}
          />
        ))}
      </CardGrid>
      <ButtonRow>
        <Button label={PITCH.back} onClick={() => ctx.back()} />
      </ButtonRow>
    </Screen>
  );
}

function PitchFinancing(_props: Record<string, unknown>, ctx: Ctx): VNode {
  const next = (selfFinanced: boolean) => {
    pitch = { ...pitch, step: 5, selfFinanced };
    if (pitch.what === "franchise") ctx.go("directing/pitch-cast");
    else void submitPitch(ctx);
  };
  return (
    <Screen eyebrow={PITCH.step(4, pitch.what === "franchise")} title={PITCH.financing.title}>
      {/* 09 §3 / spec §9 — VERBATIM, and stated BEFORE the choice. Both halves of the cliff: the
          whole budget leaves your net worth, and the very next action resolves the film. */}
      <Speaks>{PITCH.financing.cliff}</Speaks>
      <CardGrid>
        <Card
          title={PITCH.financing.studio}
          sub={PITCH.financing.studioSub}
          onClick={() => next(false)}
        />
        <Card title={PITCH.financing.self} sub={PITCH.financing.selfSub} onClick={() => next(true)} />
      </CardGrid>
      {pitch.what === "franchise" ? (
        <InfoBox>
          <div class="card-title">{PITCH.financing.buyoutHeading}</div>
          <div class="card-sub">{PITCH.financing.buyoutSub}</div>
          <div class="card-meta">{PITCH.financing.buyout}</div>
        </InfoBox>
      ) : null}
      <ButtonRow>
        <Button label={PITCH.back} onClick={() => ctx.back()} />
      </ButtonRow>
    </Screen>
  );
}

function PitchCast(_props: Record<string, unknown>, ctx: Ctx): VNode {
  const choose = (castDecision: string | null) => {
    pitch = { ...pitch, castDecision };
    void submitPitch(ctx);
  };
  return (
    <Screen eyebrow={PITCH.step(5, true)} title={PITCH.cast.title}>
      <Speaks>{PITCH.cast.lede}</Speaks>
      <CardGrid>
        <Card title={PITCH.cast.keep} sub={PITCH.cast.keepSub} onClick={() => choose(null)} />
        <Card title={PITCH.cast.recast} sub={PITCH.cast.recastSub} onClick={() => choose("recast")} />
        <Card
          title={PITCH.cast.writeOut}
          sub={PITCH.cast.writeOutSub}
          onClick={() => choose("write_out")}
        />
      </CardGrid>
      <ButtonRow>
        <Button label={PITCH.back} onClick={() => ctx.back()} />
      </ButtonRow>
    </Screen>
  );
}

/** `start_directing_project()` takes all eight parameters at once, which is exactly why the pitch
 *  is a client-side flow: this is the single moment it becomes an engine call. */
async function submitPitch(ctx: Ctx): Promise<void> {
  const started = await ctx.act(() =>
    api.startDirectingProject(
      pitch.genre ?? "drama",
      pitch.budgetTier ?? "low",
      pitch.selfFinanced,
      pitch.franchiseId,
      pitch.what === "new_property",
      pitch.castDecision,
      pitch.isAnimation,
      pitch.secondaryGenre,
    ),
  );
  pitch = emptyPitchFlow();
  if (started) ctx.resetTo("directing/slate");
  else ctx.replace("directing/pitch-refused");
}

function PitchRefused(_props: Record<string, unknown>, ctx: Ctx): VNode {
  return (
    <Screen eyebrow={PITCH.blocked.eyebrow}>
      <Speaks>{PITCH.refused}</Speaks>
      <ButtonRow>
        <Button label={PITCH.blocked.back} primary onClick={() => ctx.resetTo("directing/slate")} />
      </ButtonRow>
    </Screen>
  );
}

/* ---- 09 §5: one quarter, one action ------------------------------------------------------------ */

function Action(props: Record<string, unknown>, ctx: Ctx): VNode {
  const index = propNum(props, "index", act.projectIndex);
  const raw = useAsync(() => ctx.read(() => api.directorDevActionOptions()));
  const slate = useSlate(ctx);
  if (raw === null || slate === null)
    return <Loading eyebrow={ACTION.eyebrow} title={ACTION.title} lede={ACTION.lede} />;
  const actions = labelledOptions(raw);
  // 09 §5 — "reassure talent" is the one action that buys nothing visible: its value is a risk
  // that doesn't happen. So the note has to make the risk real, and it has to be honest when there
  // is no risk to buy down yet, which is a fact about THIS project's attachments.
  const attached = projectAt(slate, index)?.attachments.length ?? 0;

  const pick = (key: string) => {
    act = { ...emptyActionFlow(index), action: key };
    if (axesFor(key).length > 0) ctx.go("directing/action-modifiers", { index });
    else void runAction(ctx, index, key);
  };

  return (
    <Screen eyebrow={ACTION.eyebrow} title={ACTION.title}>
      <Speaks>{ACTION.lede}</Speaks>
      <CardGrid>
        {actions.map((a) => (
          // 01 rule 8 — the trade in seven words, next to the engine's own longer label.
          <Card
            key={a.key}
            title={a.label}
            sub={ACTION_TRADES[a.key]}
            meta={
              a.key === "reassure_talent"
                ? attached > 0
                  ? ACTION.reassureNote
                  : ACTION.reassureNobody
                : a.key === "drawer"
                  ? ACTION.drawerNote
                  : a.key === "take_to_market"
                    ? ACTION.marketNote
                    : undefined
            }
            onClick={ctx.busy ? undefined : () => pick(a.key)}
          />
        ))}
      </CardGrid>
      <ButtonRow>
        <Button label={PITCH.back} onClick={() => ctx.back()} />
      </ButtonRow>
    </Screen>
  );
}

function ActionModifiers(props: Record<string, unknown>, ctx: Ctx): VNode {
  const index = propNum(props, "index", act.projectIndex);
  const [, bump] = useState(0);
  const axes = axesFor(act.action);
  const opts = useAsync(async () => ({
    rewrite: axes.includes("rewrite_intensity")
      ? await ctx.read(() => api.rewriteIntensityOptions())
      : [],
    targets: axes.includes("attach_target")
      ? await ctx.read(() => api.attachStarTargetOptions())
      : [],
    types: axes.includes("attach_type") ? await ctx.read(() => api.attachStarTypeOptions()) : [],
    sources: axes.includes("adaptation_source")
      ? await ctx.read(() => api.adaptationSourceTypeOptions())
      : [],
    stances: axes.includes("self_finance_stance")
      ? await ctx.read(() => api.selfFinanceStanceOptions())
      : [],
    favours: axes.includes("favour_size") ? await ctx.read(() => api.favourSizeOptions()) : [],
  }), ctx.revision);
  if (opts === null)
    return <Loading eyebrow={ACTION.eyebrow} title={ACTION.modifierTitle} lede={ACTION.modifierLede} />;

  const set = (patch: Partial<ActionFlow>) => {
    act = { ...act, ...patch };
    bump((n) => n + 1);
  };

  return (
    <Screen eyebrow={ACTION.eyebrow} title={ACTION.modifierTitle}>
      <Speaks>{ACTION.modifierLede}</Speaks>

      {axes.includes("rewrite_intensity") ? (
        <CardGrid>
          {labelledOptions(opts.rewrite).map((o) => (
            <Card
              key={o.key}
              title={o.label}
              selected={act.rewriteIntensity === o.key}
              onClick={() => set({ rewriteIntensity: o.key })}
            />
          ))}
        </CardGrid>
      ) : null}

      {axes.includes("attach_target") ? (
        <Stack>
          <p class="eyebrow">{ACTION.who}</p>
          <CardGrid>
            {attachTargets(opts.targets).map((t) => (
              <Card
                key={t.id ?? "cold"}
                // A null id IS the cold approach, and its label is real prose, not a slug.
                title={t.id ? personName(t.id) : t.label}
                sub={t.relationship}
                selected={act.attachNpcId === t.id}
                onClick={() => set({ attachNpcId: t.id })}
              />
            ))}
          </CardGrid>
        </Stack>
      ) : null}

      {axes.includes("attach_type") ? (
        <Stack>
          <p class="eyebrow">{ACTION.whoKind}</p>
          <CardGrid>
            {labelledOptions(opts.types).map((o) => (
              <Card
                key={o.key}
                title={o.label}
                selected={act.attachType === o.key}
                onClick={() => set({ attachType: o.key })}
              />
            ))}
          </CardGrid>
        </Stack>
      ) : null}

      {axes.includes("adaptation_source") ? (
        <CardGrid>
          {labelledOptions(opts.sources).map((o) => (
            <Card
              key={o.key}
              title={o.label}
              selected={act.adaptationSourceType === o.key}
              onClick={() => set({ adaptationSourceType: o.key })}
            />
          ))}
        </CardGrid>
      ) : null}

      {axes.includes("licensing_fraction") ? (
        <Stack>
          <p class="eyebrow">{ACTION.licensing}</p>
          <CardGrid>
            {ACTION.licensingLabels.map((o) => (
              <Card
                key={o.fraction}
                title={o.label}
                selected={act.licensingFraction === o.fraction}
                onClick={() => set({ licensingFraction: o.fraction })}
              />
            ))}
          </CardGrid>
        </Stack>
      ) : null}

      {axes.includes("self_finance_stance") ? (
        <CardGrid>
          {labelledOptions(opts.stances).map((o) => (
            <Card
              key={o.key}
              title={o.label}
              selected={act.selfFinanceStance === o.key}
              onClick={() => set({ selfFinanceStance: o.key })}
            />
          ))}
        </CardGrid>
      ) : null}

      {axes.includes("favour_size") ? (
        <CardGrid>
          {labelledOptions(opts.favours).map((o) => (
            <Card
              key={o.key}
              title={o.label}
              selected={act.favourSize === o.key}
              onClick={() => set({ favourSize: o.key })}
            />
          ))}
        </CardGrid>
      ) : null}

      <ButtonRow>
        <Button label={PITCH.back} onClick={() => ctx.back()} />
        {/* 01 rule 2 — never a dead click: incomplete is stated, not silently ignored. */}
        <Button
          label={ACTION.take}
          primary
          disabled={ctx.busy || !modifiersComplete(act)}
          onClick={() => void runAction(ctx, index, act.action ?? "")}
        />
      </ButtonRow>
      {modifiersComplete(act) ? null : <Speaks>{ACTION.incomplete}</Speaks>}
    </Screen>
  );
}

/** The modifier choosers are separate engine calls that stage state for the ONE call that spends
 *  the quarter. Applied here, in order, immediately before it — never earlier, so abandoning the
 *  flow stages nothing. */
async function runAction(ctx: Ctx, index: number, action: string): Promise<void> {
  const result = await ctx.act(async () => {
    if (act.rewriteIntensity !== null) await api.chooseRewriteIntensity(act.rewriteIntensity);
    if (act.attachType !== null) await api.chooseAttachStarTarget(act.attachNpcId, act.attachType);
    if (act.adaptationSourceType !== null)
      await api.chooseAdaptationSourceType(act.adaptationSourceType);
    if (act.licensingFraction !== null)
      await api.chooseAdaptationLicensingFraction(act.licensingFraction);
    if (act.selfFinanceStance !== null) await api.chooseSelfFinanceStance(act.selfFinanceStance);
    if (act.favourSize !== null) await api.chooseFavourSize(act.favourSize);
    return api.advanceDirecting(index, action);
  });
  act = emptyActionFlow(index);
  ctx.resetTo(action === "take_to_market" ? "directing/greenlight" : "directing/action-result", {
    index,
    action,
    result,
  });
}

function ActionResult(props: Record<string, unknown>, ctx: Ctx): VNode {
  const vm = actionResultVm(propObj(props, "result"));

  // Every consequence the engine reported, said as a thing that happened in the world. A quarter
  // that moved nothing says so (01 rule 9) rather than returning a blank screen.
  const lines: string[] = [];
  if (vm.blockedOnMoney) lines.push(ACTION.result.blockedOnMoney(millions(vm.shortfallMillions)));
  if (vm.adaptationCostMillions > 0)
    lines.push(ACTION.result.adaptationCost(millions(vm.adaptationCostMillions)));
  if (vm.favourSpent > 0) lines.push(ACTION.result.favourSpent(vm.favourSpent));
  if (vm.attachmentAccepted) lines.push(ACTION.result.joined(personName(vm.attachmentAccepted)));
  if (vm.droppedAttachments.length > 0)
    lines.push(ACTION.result.walked(vm.droppedAttachments.map(personName).join(", ")));
  if (vm.selfFinanceAcquired) lines.push(ACTION.result.acquired);
  if (vm.selfFinanceReleasedFree) lines.push(ACTION.result.releasedFree);
  if (vm.selfFinanceCouldNotAfford) lines.push(ACTION.result.couldNotAfford);
  if (vm.limboOutcome) lines.push(ACTION.result.limbo);
  if (vm.frozen) lines.push(ACTION.result.frozen);
  if (vm.dead) lines.push(ACTION.result.dead);
  if (lines.length === 0 && !vm.error) lines.push(ACTION.result.nothing);

  return (
    <Screen eyebrow={ACTION.result.eyebrow}>
      {vm.error ? <Speaks>{vm.error}</Speaks> : null}
      {lines.map((line) => (
        <Speaks key={line}>{line}</Speaks>
      ))}
      {vm.momentumBand ? (
        <AttributionCard lines={[{ label: ACTION.result.momentum, value: vm.momentumBand }]} />
      ) : null}
      <ButtonRow>
        <Button
          label={ACTION.result.continue}
          primary
          onClick={() => ctx.resetTo("directing/slate")}
        />
      </ButtonRow>
    </Screen>
  );
}

function Greenlight(props: Record<string, unknown>, ctx: Ctx): VNode {
  const index = propNum(props, "index", -1);
  const vm = actionResultVm(propObj(props, "result"));
  const slate = useSlate(ctx);
  if (!slate) return <Loading eyebrow={ACTION.greenlight.eyebrow} />;
  const card = projectAt(slate, index);
  const factors = greenlightFactors(card, slate, GREENLIGHT_FACTORS, ACTION.result.nothing);

  const headline = vm.greenlit
    ? ACTION.greenlight.yes
    : vm.shooting
      ? ACTION.greenlight.conditional
      : ACTION.greenlight.no;

  return (
    <Screen eyebrow={ACTION.greenlight.eyebrow} title={headline}>
      {/* 01 rule 9 — five real things decided this, and the player can see all five. A bare yes/no
          reads as a coinflip; the attribution is what makes it a decision they made. */}
      <p class="eyebrow">{ACTION.greenlight.factors}</p>
      <AttributionCard lines={factors.map((f) => ({ label: f.label, value: f.read }))} />
      {vm.greenlit && vm.quartersRemainingInShoot !== null ? (
        <Speaks>{ACTION.greenlight.shooting(vm.quartersRemainingInShoot)}</Speaks>
      ) : null}
      {!vm.greenlit ? <Speaks>{ACTION.greenlight.againNote}</Speaks> : null}
      <ButtonRow>
        <Button
          label={ACTION.greenlight.continue}
          primary
          onClick={() => ctx.resetTo("directing/slate")}
        />
      </ButtonRow>
    </Screen>
  );
}

/* ---- 09 §6: the register ------------------------------------------------------------------------ */

function SignatureScreen(props: Record<string, unknown>, ctx: Ctx): VNode {
  const index = propNum(props, "index", -1);
  const [, bump] = useState(0);
  const opts = useAsync(async () => ({
    visual: await ctx.read(() => api.directorVisualStyleOptions()),
    tonal: await ctx.read(() => api.directorTonalRegisterOptions()),
    thematic: await ctx.read(() => api.directorThematicFocusOptions()),
  }), ctx.revision);
  const slate = useSlate(ctx);
  if (opts === null || slate === null)
    return <Loading eyebrow={SIGNATURE.eyebrow} title={SIGNATURE.title} lede={SIGNATURE.lede} />;
  const card = projectAt(slate, index);

  const choose = async (which: "visual" | "tonal" | "thematic", key: string) => {
    await ctx.act(() =>
      which === "visual"
        ? api.chooseDirectorVisualStyleAction(index, key)
        : which === "tonal"
          ? api.chooseDirectorTonalRegisterAction(index, key)
          : api.chooseDirectorThematicFocusAction(index, key),
    );
    bump((n) => n + 1);
  };

  const axis = (
    heading: string,
    raw: unknown,
    selected: string | null,
    which: "visual" | "tonal" | "thematic",
  ): VNode => (
    <Stack>
      <p class="eyebrow">{heading}</p>
      <CardGrid>
        {labelledOptions(raw).map((o) => (
          <Card
            key={o.key}
            title={o.label}
            selected={selected === o.key}
            onClick={ctx.busy ? undefined : () => void choose(which, o.key)}
          />
        ))}
      </CardGrid>
    </Stack>
  );

  return (
    <Screen eyebrow={SIGNATURE.eyebrow} title={SIGNATURE.title}>
      {/* 09 §6 — the default IS the mechanic. Never engaging keeps making the same film, and the
          lede says so rather than leaving it as an unmarked absence. */}
      <Speaks>{SIGNATURE.lede}</Speaks>
      {slate.legibilityBand ? <ReadBlock line={SIGNATURE.current(slate.legibilityBand)} /> : null}
      {SIGNATURE.consequences.map((c) => (
        <Speaks key={c}>{c}</Speaks>
      ))}
      {slate.lateStyle ? <Speaks>{SIGNATURE.lateStyle}</Speaks> : null}
      {axis(SIGNATURE.visual, opts.visual, card?.visualStyle ?? null, "visual")}
      {axis(SIGNATURE.tonal, opts.tonal, card?.tonalRegister ?? null, "tonal")}
      {axis(SIGNATURE.thematic, opts.thematic, card?.thematicFocus ?? null, "thematic")}
      <Speaks>{card?.isRegisterBreak ? SIGNATURE.breakLive : SIGNATURE.holdLive}</Speaks>
      <ButtonRow>
        <Button label={SIGNATURE.done} primary onClick={() => ctx.back()} />
      </ButtonRow>
    </Screen>
  );
}

/* ---- the director's own script notes and release control ---------------------------------------
 * Both existed in the engine and neither was reachable, which left a film the player developed,
 * financed and shot as something they then handed over at the door. */

function DirectorScriptNote(props: Record<string, unknown>, ctx: Ctx): VNode {
  const index = propNum(props, "index", -1);
  const [chosen, setChosen] = useState<string | null>(null);
  const raw = useAsync(() => ctx.read(() => api.directorScriptNoteOptions()), ctx.revision);
  if (raw === null)
    return (
      <Loading
        eyebrow={DIR_SCRIPT_NOTE.eyebrow}
        title={DIR_SCRIPT_NOTE.title}
        lede={DIR_SCRIPT_NOTE.lede}
      />
    );

  const pick = async (key: string) => {
    await ctx.act(() => api.chooseDirectorScriptNoteAction(index, key));
    setChosen(key);
  };

  return (
    <Screen eyebrow={DIR_SCRIPT_NOTE.eyebrow} title={DIR_SCRIPT_NOTE.title}>
      <Speaks>{DIR_SCRIPT_NOTE.lede}</Speaks>
      <CardGrid>
        {labelledOptions(raw).map((o) => (
          <Card
            key={o.key}
            title={o.label}
            selected={chosen === o.key}
            onClick={ctx.busy ? undefined : () => void pick(o.key)}
          />
        ))}
      </CardGrid>
      <ButtonRow>
        <Button label={DIR_SCRIPT_NOTE.done} primary onClick={() => ctx.back()} />
      </ButtonRow>
    </Screen>
  );
}

function DirectorRelease(props: Record<string, unknown>, ctx: Ctx): VNode {
  const index = propNum(props, "index", -1);
  const [chosen, setChosen] = useState<string | null>(null);
  const [asked, setAsked] = useState(false);
  const raw = useAsync(() => ctx.read(() => api.directorReleaseOptions()), ctx.revision);
  if (raw === null)
    return <Loading eyebrow={DIR_RELEASE.eyebrow} title={DIR_RELEASE.title} lede={DIR_RELEASE.lede} />;

  const pick = async (key: string) => {
    await ctx.act(() => api.requestDirectorReleaseStrategy(index, key));
    setChosen(key);
  };
  const push = async () => {
    await ctx.act(() => api.requestDirectorMarketingPushAction(index));
    setAsked(true);
  };

  return (
    <Screen eyebrow={DIR_RELEASE.eyebrow} title={DIR_RELEASE.title}>
      {/* 09 §11 — the same request-vs-outcome rule the actor's release runs on: you ask, they
          decide, and both halves get reported. */}
      <Speaks>{DIR_RELEASE.lede}</Speaks>
      <CardGrid>
        {labelledOptions(raw).map((o) => (
          <Card
            key={o.key}
            title={o.label}
            selected={chosen === o.key}
            onClick={ctx.busy ? undefined : () => void pick(o.key)}
          />
        ))}
      </CardGrid>
      <ReadBlock line={DIR_RELEASE.marketingRead} />
      {asked ? <Speaks>{DIR_RELEASE.marketingAsked}</Speaks> : null}
      <ButtonRow>
        <Button
          label={DIR_RELEASE.marketing}
          disabled={ctx.busy || asked}
          onClick={() => void push()}
        />
        <Button label={DIR_RELEASE.done} primary onClick={() => ctx.back()} />
      </ButtonRow>
    </Screen>
  );
}

/* ---- 09 §11: the deal --------------------------------------------------------------------------- */

function Deal(props: Record<string, unknown>, ctx: Ctx): VNode {
  const index = propNum(props, "index", -1);
  const loaded = useAsync(async () => ({
    available: await ctx.read(() => api.directorDealAvailable(index)),
    backend: await ctx.read(() => api.directorBoxOfficeBonusAvailable()),
  }), ctx.revision);
  const slate = useSlate(ctx);
  if (loaded === null || slate === null)
    return <Loading eyebrow={DEAL.eyebrow} title={DEAL.title} lede={DEAL.lede} />;
  const card = projectAt(slate, index);
  const feePct = card?.feeSharePct ?? null;

  const negotiate = async (stance: string) => {
    const result = await ctx.act(() => api.negotiateDirectorFee(index, stance));
    ctx.replace("directing/deal-outcome", { index, result });
  };
  const pushBackend = async () => {
    const result = await ctx.act(() => api.pushDirectorDealForBackend(index));
    ctx.replace("directing/deal-outcome", { index, result });
  };

  return (
    <Screen eyebrow={DEAL.eyebrow} title={DEAL.title}>
      <Speaks>{DEAL.lede}</Speaks>
      <ReadBlock line={feePct === null ? DEAL.feeUnknown : DEAL.feeLine(`${feePct}%`)} />
      {loaded.available ? null : <Speaks>{DEAL.closed}</Speaks>}
      <CardGrid>
        {DEAL.stances.map((s) => (
          <Card
            key={s.key}
            title={s.label}
            sub={s.sub}
            lockedReason={loaded.available ? null : DEAL.closed}
            onClick={ctx.busy ? undefined : () => void negotiate(s.key)}
          />
        ))}
        {/* 12 Class C — the locked route is shown WITH ITS BAR NAMED, never quietly absent. */}
        <Card
          title={DEAL.backend}
          sub={DEAL.backendSub}
          lockedReason={loaded.backend ? null : DEAL.backendLocked}
          onClick={ctx.busy ? undefined : () => void pushBackend()}
        />
      </CardGrid>
      <ButtonRow>
        <Button label={PITCH.back} onClick={() => ctx.back()} />
      </ButtonRow>
    </Screen>
  );
}

function DealOutcome(props: Record<string, unknown>, ctx: Ctx): VNode {
  const vm = askOutcomeVm(propObj(props, "result"), DEAL.refused);
  return (
    <Screen eyebrow={DEAL.eyebrow}>
      {/* 01 rule 10 — the ask and what actually landed are reported separately. */}
      <Speaks>{vm.message || (vm.landed ? DEAL.title : DEAL.refused)}</Speaks>
      {vm.feeSharePct !== null ? (
        <AttributionCard
          lines={[
            {
              label: DEAL.eyebrow,
              value:
                vm.bonusSharePct !== null
                  ? DEAL.backendGranted(`${vm.feeSharePct}%`, `${vm.bonusSharePct}%`)
                  : DEAL.feeLine(`${vm.feeSharePct}%`),
              tone: vm.landed ? "good" : "neutral",
            },
          ]}
        />
      ) : null}
      <ButtonRow>
        <Button
          label={ACTION.result.continue}
          primary
          onClick={() => ctx.resetTo("directing/slate")}
        />
      </ButtonRow>
    </Screen>
  );
}

/* ---- 09 §7.1: casting and the shoot -------------------------------------------------------------- */

function DirectorCasting(props: Record<string, unknown>, ctx: Ctx): VNode {
  const index = propNum(props, "index", -1);
  const [chosen, setChosen] = useState<string | null>(null);
  const raw = useAsync(() => ctx.read(() => api.directorCastingOptions()), ctx.revision);
  if (raw === null)
    return <Loading eyebrow={CASTING.eyebrow} title={CASTING.title} lede={CASTING.lede} />;
  const options = labelledOptions(raw);

  const pick = async (key: string, label: string) => {
    await ctx.act(() => api.chooseDirectorCastingAction(index, key));
    setChosen(label);
  };

  return (
    <Screen eyebrow={CASTING.eyebrow} title={CASTING.title}>
      {/* Four of the seven options put the director in their own film. 09 §7.1 wants that stated
          as the risk it is, not discovered afterward. */}
      <Speaks>{CASTING.lede}</Speaks>
      {chosen ? <ReadBlock line={CASTING.chosen(chosen)} /> : null}
      <CardGrid>
        {options.map((o) => (
          <Card
            key={o.key}
            title={o.label}
            selected={chosen === o.label}
            onClick={ctx.busy ? undefined : () => void pick(o.key, o.label)}
          />
        ))}
      </CardGrid>
      <ButtonRow>
        <Button label={CASTING.done} primary onClick={() => ctx.back()} />
      </ButtonRow>
    </Screen>
  );
}

function ShootStyle(props: Record<string, unknown>, ctx: Ctx): VNode {
  const index = propNum(props, "index", -1);
  const [chosen, setChosen] = useState<string | null>(null);
  const raw = useAsync(() => ctx.read(() => api.directorShootStyleOptions()), ctx.revision);
  if (raw === null)
    return <Loading eyebrow={SHOOT_STYLE.eyebrow} title={SHOOT_STYLE.title} lede={SHOOT_STYLE.lede} />;

  const pick = async (key: string) => {
    await ctx.act(() => api.chooseDirectorShootStyleAction(index, key));
    setChosen(key);
  };

  return (
    <Screen eyebrow={SHOOT_STYLE.eyebrow} title={SHOOT_STYLE.title}>
      <Speaks>{SHOOT_STYLE.lede}</Speaks>
      <CardGrid>
        {labelledOptions(raw).map((o) => (
          <Card
            key={o.key}
            title={o.label}
            selected={chosen === o.key}
            onClick={ctx.busy ? undefined : () => void pick(o.key)}
          />
        ))}
      </CardGrid>
      <ButtonRow>
        <Button label={SHOOT_STYLE.done} primary onClick={() => ctx.back()} />
      </ButtonRow>
    </Screen>
  );
}

/* ---- 09 §7.2: final cut --------------------------------------------------------------------------- */

function FinalCut(props: Record<string, unknown>, ctx: Ctx): VNode {
  const index = propNum(props, "index", -1);
  const [taken, setTaken] = useState(false);
  const raw = useAsync(() => ctx.read(() => api.finalCutStatus(index)), ctx.revision);
  if (raw === null) return <Loading eyebrow={FINAL_CUT.eyebrow} title={FINAL_CUT.title} />;
  const vm = finalCutVm(raw, index);

  const take = async () => {
    await ctx.act(() => api.takeFeeCutForFinalCut(vm.projectIndex));
    setTaken(true);
  };

  return (
    <Screen eyebrow={FINAL_CUT.eyebrow} title={vm.headline}>
      <Speaks>{FINAL_CUT.feeCut}</Speaks>
      <Speaks>{FINAL_CUT.without}</Speaks>
      {/* Both routes stated, and the overage clawback stated with them — it applies either way,
          which is exactly the sort of term that used to only surface after it had already bitten. */}
      <Speaks>{vm.overageWarning}</Speaks>
      <CardGrid>
        {vm.routes.map((r) => (
          // 12 Class C — a threshold is shown LOCKED WITH ITS BAR NAMED. The two passive routes are
          // never clickable; they are here so the bar is visible, not so it can be bought.
          <Card
            key={r.key}
            title={r.label}
            sub={r.line}
            selected={r.met}
            lockedReason={r.met ? null : r.lockedReason}
            onClick={
              r.key === "fee_cut" && vm.canTakeFeeCut && !ctx.busy ? () => void take() : undefined
            }
          />
        ))}
      </CardGrid>
      {vm.hasFinalCut || taken ? <Speaks>{FINAL_CUT.took}</Speaks> : null}
      <ButtonRow>
        <Button label={FINAL_CUT.shootWithout} onClick={() => ctx.back()} />
        <Button label={FINAL_CUT.done} primary onClick={() => ctx.back()} />
      </ButtonRow>
    </Screen>
  );
}

/* ---- 09 §7.3: the score ---------------------------------------------------------------------------- */

function ScoreScreen(props: Record<string, unknown>, ctx: Ctx): VNode {
  const index = propNum(props, "index", -1);
  const [genre, setGenre] = useState<string | null>(null);
  const loaded = useAsync(async () => ({
    genres: await ctx.read(() => api.scoreGenreOptions()),
    composers: await ctx.read(() => api.composerOptions(index)),
  }), ctx.revision);
  if (loaded === null) return <Loading eyebrow={SCORE.eyebrow} title={SCORE.title} lede={SCORE.lede} />;
  const composers = composerOptions(loaded.composers, SCORE.salary);

  const hire = async (composerId: number) => {
    const result = await ctx.act(() => api.hireComposer(index, composerId, genre ?? "orchestral"));
    ctx.replace("directing/score-hired", { index, result });
  };

  return (
    <Screen eyebrow={SCORE.eyebrow} title={SCORE.title}>
      {/* 09 §7.3 — the sound comes first, because Fit is read against it. Choosing a composer with
          no sound chosen is the one ordering mistake the screen can prevent. */}
      <Speaks>{SCORE.lede}</Speaks>
      <p class="eyebrow">{SCORE.genreHeading}</p>
      <CardGrid>
        {scoreGenres(loaded.genres).map((g) => (
          <Card
            key={g.id}
            title={g.label}
            sub={g.description}
            selected={genre === g.id}
            onClick={() => setGenre(g.id)}
          />
        ))}
      </CardGrid>
      <p class="eyebrow">{SCORE.composerHeading}</p>
      {genre === null ? <Speaks>{SCORE.pickGenreFirst}</Speaks> : null}
      <CardGrid>
        {composers.map((c) => (
          <Card
            key={c.id}
            title={c.name}
            sub={`${c.styleLabel} — ${SCORE.tier(c.tier)}`}
            meta={c.salaryLine}
            lockedReason={
              genre === null ? SCORE.pickGenreFirst : c.affordable ? null : SCORE.unaffordable
            }
            onClick={ctx.busy ? undefined : () => void hire(c.id)}
          >
            <div class="card-sub">{SCORE.fit(c.fitRead)}</div>
            <div class="card-meta">
              <BandChip band={c.skillBand} />
            </div>
          </Card>
        ))}
      </CardGrid>
      <ButtonRow>
        <Button label={SCORE.done} primary onClick={() => ctx.back()} />
      </ButtonRow>
    </Screen>
  );
}

function ScoreHired(props: Record<string, unknown>, ctx: Ctx): VNode {
  const index = propNum(props, "index", -1);
  const vm = hireComposerVm(propObj(props, "result"));
  return (
    <Screen eyebrow={SCORE.eyebrow}>
      <Speaks>{SCORE.hired(vm.composerName, vm.scoreGenre.replace(/_/g, "-"))}</Speaks>
      <AttributionCard
        lines={[
          { label: SCORE.composerHeading, value: money(vm.salaryMillions) },
          { label: SCORE.genreHeading, value: vm.fit },
        ]}
      />
      <Speaks>{SCORE.effect(vm.criticRead, vm.audienceRead)}</Speaks>
      <Speaks>{SCORE.slotsLine(vm.needleDropsAvailable)}</Speaks>
      <ButtonRow>
        <Button
          label={SCORE.toNeedleDrops}
          onClick={() => ctx.replace("directing/needle-drops", { index })}
        />
        <Button
          label={ACTION.result.continue}
          primary
          onClick={() => ctx.resetTo("directing/slate")}
        />
      </ButtonRow>
    </Screen>
  );
}

function NeedleDrops(props: Record<string, unknown>, ctx: Ctx): VNode {
  const index = propNum(props, "index", -1);
  const [spent, setSpent] = useState(0);
  const raw = useAsync(() => ctx.read(() => api.needleDropStatus(index)), ctx.revision);
  if (raw === null)
    return <Loading eyebrow={NEEDLE_DROPS.eyebrow} title={NEEDLE_DROPS.title} lede={NEEDLE_DROPS.lede} />;
  const vm = needleDropVm(raw, NEEDLE_DROPS.none, index);
  const used = Math.min(vm.availableSlots, vm.slotsUsed + spent);
  const canSpend = vm.canSpend && used < vm.availableSlots;

  const spend = async () => {
    await ctx.act(() => api.spendNeedleDrop(vm.projectIndex));
    setSpent((n) => n + 1);
  };

  return (
    <Screen eyebrow={NEEDLE_DROPS.eyebrow} title={NEEDLE_DROPS.title}>
      <Speaks>{NEEDLE_DROPS.lede}</Speaks>
      <AttributionCard
        lines={[{ label: NEEDLE_DROPS.eyebrow, value: NEEDLE_DROPS.used(used, vm.availableSlots) }]}
      />
      {/* spec §9 — when there is nothing to spend, the reason is said. Never a vanished button. */}
      {canSpend ? null : <Speaks>{vm.reason || NEEDLE_DROPS.pickGenreFirst}</Speaks>}
      <ButtonRow>
        <Button
          label={NEEDLE_DROPS.spend}
          primary
          disabled={ctx.busy || !canSpend}
          onClick={() => void spend()}
        />
        <Button label={NEEDLE_DROPS.done} onClick={() => ctx.back()} />
      </ButtonRow>
    </Screen>
  );
}

/* ---- 09 §7.2: the edit ------------------------------------------------------------------------------ */

function EditOutcome(_props: Record<string, unknown>, ctx: Ctx): VNode {
  const raw = useAsync(() => ctx.read(() => api.editOutcomeDetail()));
  if (raw === null) return <Loading eyebrow={EDIT.eyebrow} />;
  const vm = editOutcomeVm(raw);
  if (!vm) {
    return (
      <Screen eyebrow={EDIT.eyebrow}>
        <Speaks>{EDIT.none}</Speaks>
        <ButtonRow>
          <Button label={EDIT.continue} primary onClick={() => ctx.resetTo("directing/slate")} />
        </ButtonRow>
      </Screen>
    );
  }
  return (
    <Screen eyebrow={EDIT.eyebrow} title={vm.title}>
      {/* Never a bare result: who held the scissors, and why. */}
      <Speaks>{vm.headline}</Speaks>
      <Speaks>{vm.attribution}</Speaks>
      {vm.reshot ? <Speaks>{vm.reshotNote || EDIT.reshotNote}</Speaks> : null}
      <ButtonRow>
        <Button label={EDIT.continue} primary onClick={() => ctx.resetTo("directing/slate")} />
      </ButtonRow>
    </Screen>
  );
}

/* ---- 09 §9: they call you --------------------------------------------------------------------------- */

function HireOffer(_props: Record<string, unknown>, ctx: Ctx): VNode {
  const raw = useAsync(() => ctx.read(() => api.checkForHireOffer()), ctx.revision);
  if (raw === null)
    return <Loading eyebrow={HIRE_OFFER.eyebrow} title={HIRE_OFFER.title} lede={HIRE_OFFER.lede} />;
  const vm = hireOfferVm(raw, HIRE_OFFER.terms);
  if (!vm) {
    return (
      <Screen eyebrow={HIRE_OFFER.eyebrow}>
        <Speaks>{HIRE_OFFER.none}</Speaks>
        <ButtonRow>
          <Button label={ACTION.result.continue} primary onClick={() => ctx.back()} />
        </ButtonRow>
      </Screen>
    );
  }

  const accept = async () => {
    await ctx.act(() => api.acceptHireOffer());
    ctx.resetTo("directing/slate");
  };
  const decline = async () => {
    await ctx.act(() => api.declineHireOffer());
    ctx.replace("directing/hire-declined");
  };

  return (
    <Screen eyebrow={HIRE_OFFER.eyebrow} title={HIRE_OFFER.title}>
      <Speaks>{HIRE_OFFER.lede}</Speaks>
      <ReadBlock line={vm.termsLine} />
      {/* 09 §9 — the two flags are independent, and conflating them is the mistake this screen is
          here to prevent: guaranteed greenlight is NOT final cut. */}
      <Speaks>{HIRE_OFFER.finalCutWarning}</Speaks>
      <ButtonRow>
        <Button label={HIRE_OFFER.accept} primary disabled={ctx.busy} onClick={() => void accept()} />
        <Button label={HIRE_OFFER.decline} disabled={ctx.busy} onClick={() => void decline()} />
      </ButtonRow>
    </Screen>
  );
}

function HireDeclined(_props: Record<string, unknown>, ctx: Ctx): VNode {
  return (
    <Screen eyebrow={HIRE_OFFER.eyebrow}>
      <Speaks>{HIRE_OFFER.declined}</Speaks>
      <ButtonRow>
        <Button
          label={ACTION.result.continue}
          primary
          onClick={() => ctx.resetTo("directing/slate")}
        />
      </ButtonRow>
    </Screen>
  );
}

/* ---- the release tail: expansion and the season ------------------------------------------------------ */

function Expansion(_props: Record<string, unknown>, ctx: Ctx): VNode {
  const available = useAsync(() => ctx.read(() => api.platformExpansionAvailable()), ctx.revision);
  if (available === null)
    return <Loading eyebrow={EXPANSION.eyebrow} title={EXPANSION.title} lede={EXPANSION.lede} />;

  const ask = async () => {
    const result = await ctx.act(() => api.requestPlatformExpansion());
    ctx.replace("directing/expansion-outcome", { result });
  };

  return (
    <Screen eyebrow={EXPANSION.eyebrow} title={EXPANSION.title}>
      <Speaks>{EXPANSION.lede}</Speaks>
      {/* 12 Class C — the gate, named rather than hidden. */}
      {available ? null : <Speaks>{EXPANSION.locked}</Speaks>}
      <ButtonRow>
        <Button
          label={EXPANSION.ask}
          primary
          disabled={ctx.busy || !available}
          onClick={() => void ask()}
        />
        <Button label={PITCH.back} onClick={() => ctx.back()} />
      </ButtonRow>
    </Screen>
  );
}

function ExpansionOutcome(props: Record<string, unknown>, ctx: Ctx): VNode {
  const vm = expansionVm(propObj(props, "result"));
  return (
    <Screen eyebrow={EXPANSION.eyebrow}>
      <Speaks>
        {vm.granted
          ? EXPANSION.granted(
              vm.studioName,
              money(vm.extraGrossMillions),
              money(vm.extraMarketingMillions),
            )
          : EXPANSION.refused}
      </Speaks>
      <ButtonRow>
        <Button label={EXPANSION.continue} primary onClick={() => ctx.resetTo("directing/slate")} />
      </ButtonRow>
    </Screen>
  );
}

function Awards(_props: Record<string, unknown>, ctx: Ctx): VNode {
  const loaded = useAsync(async () => ({
    available: await ctx.read(() => api.directorAwardsCampaignAvailable()),
    spends: await ctx.read(() => api.campaignSpendOptions()),
  }), ctx.revision);
  if (loaded === null)
    return <Loading eyebrow={AWARDS.eyebrow} title={AWARDS.title} lede={AWARDS.lede} />;
  const available = loaded.available;
  const spends = asNumberPairs(loaded.spends);

  const run = async (spend: number) => {
    const result = await ctx.act(() => api.runDirectorAwardsCampaign(spend));
    ctx.replace("directing/awards-outcome", { result });
  };

  return (
    <Screen eyebrow={AWARDS.eyebrow} title={AWARDS.title}>
      <Speaks>{AWARDS.lede}</Speaks>
      {available ? null : <Speaks>{AWARDS.locked}</Speaks>}
      <p class="eyebrow">{AWARDS.spendHeading}</p>
      <CardGrid>
        {spends.map((s) => (
          <Card
            key={s.amount}
            title={s.label}
            meta={AWARDS.run}
            lockedReason={available ? null : AWARDS.locked}
            onClick={ctx.busy ? undefined : () => void run(s.amount)}
          />
        ))}
      </CardGrid>
      <ButtonRow>
        <Button label={PITCH.back} onClick={() => ctx.back()} />
      </ButtonRow>
    </Screen>
  );
}

function AwardsOutcome(props: Record<string, unknown>, ctx: Ctx): VNode {
  const vm = askOutcomeVm(propObj(props, "result"), AWARDS.locked);
  return (
    <Screen eyebrow={AWARDS.eyebrow}>
      <Speaks>{vm.message || AWARDS.title}</Speaks>
      <ButtonRow>
        <Button label={AWARDS.continue} primary onClick={() => ctx.resetTo("directing/slate")} />
      </ButtonRow>
    </Screen>
  );
}

export const directing: Feature = {
  screens: {
    "directing/become": Become,
    "directing/slate": Slate,
    "directing/project": Project,
    "directing/pitch-what": PitchWhat,
    "directing/pitch-kind": PitchKind,
    "directing/pitch-budget": PitchBudget,
    "directing/pitch-financing": PitchFinancing,
    "directing/pitch-cast": PitchCast,
    "directing/pitch-blocked": PitchBlocked,
    "directing/pitch-refused": PitchRefused,
    "directing/reboot-refused": RebootRefused,
    "directing/action": Action,
    "directing/action-modifiers": ActionModifiers,
    "directing/action-result": ActionResult,
    "directing/greenlight": Greenlight,
    "directing/signature": SignatureScreen,
    "directing/deal": Deal,
    "directing/deal-outcome": DealOutcome,
    "directing/script-note": DirectorScriptNote,
    "directing/release": DirectorRelease,
    "directing/casting": DirectorCasting,
    "directing/shoot-style": ShootStyle,
    "directing/final-cut": FinalCut,
    "directing/score": ScoreScreen,
    "directing/score-hired": ScoreHired,
    "directing/needle-drops": NeedleDrops,
    "directing/edit": EditOutcome,
    "directing/hire-offer": HireOffer,
    "directing/hire-declined": HireDeclined,
    "directing/expansion": Expansion,
    "directing/expansion-outcome": ExpansionOutcome,
    "directing/awards": Awards,
    "directing/awards-outcome": AwardsOutcome,
  },
};
