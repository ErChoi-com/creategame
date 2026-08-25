// web-design/05-negotiation.md — THE NEGOTIATION.
//
// The old client had a fee screen (three buttons) and a deal screen (four checkboxes, each
// silently gated on Standing). That reads as a permissions form: things you either qualify for or
// don't, taken for free if you do. The engine never worked that way — `fee_after_approvals` has
// always charged you for approvals, `push_director_deal_for_backend` has always been an explicit
// trade, and `negotiated_bonus_share` has always scaled with leverage.
//
// So this does not add a bargaining model. It reveals the one already running: one pot, divided,
// with a live panel that moves the moment you ask for something (17 §3 — the highest-risk screen
// in the slice, because the panel IS the mechanic).
import type { VNode } from "preact";
import { useState } from "preact/hooks";

import * as api from "../../api/session.generated";
import {
  HOLDOUT_LABELS,
  HOLDOUT_OUTCOME,
  NEGOTIATION,
  MONEY_ACTIONS,
} from "../../copy/negotiation";
import { money } from "../../ui/bands";
import {
  AttributionCard,
  BandChip,
  Button,
  ButtonRow,
  Card,
  CardGrid,
  InfoBox,
  ReadBlock,
  Screen,
  Speaks,
  Stack,
} from "../../ui/controls";
import { propNum, propObj, propStr, type Ctx, type Feature } from "../contract";
import {
  emptyDealFlow,
  dealIssues,
  holdoutOutcomeVm,
  holdoutVm,
  moneyOutcomeVm,
  moneyVm,
  multiPictureVm,
  termsVm,
  type DealFlow,
  type DealIssue,
} from "./viewmodel";

const MULTI_PICTURE_MIN_FILMS = 2; // leverage/multi_picture_deal.py
const MULTI_PICTURE_MAX_FILMS = 5;

/** 17 §1.3 — the deal's flow state, client-authoritative because the engine tracks none of it
 *  until choose_deal(). One flow at a time, reset on entry, dead at signature. */
let deal: DealFlow = emptyDealFlow();

function useAsync<T>(load: () => Promise<T>): T | null {
  const [value, setValue] = useState<T | null>(null);
  const [started, setStarted] = useState(false);
  if (!started) {
    setStarted(true);
    void load().then(setValue);
  }
  return value;
}

/* ---- beat 1: the money ----------------------------------------------------------------------- */

function Money(props: Record<string, unknown>, ctx: Ctx): VNode {
  const index = propNum(props, "index");
  const raw = useAsync(async () => ({
    context: await ctx.read(() => api.negotiationContext(index)),
    stances: await ctx.read(() => api.negotiationStanceOptions()),
  }));
  const vm = raw ? moneyVm(raw.context, raw.stances, index) : null;
  if (!vm)
    return (
      <Screen eyebrow={NEGOTIATION.money.eyebrow} title={NEGOTIATION.money.title}>
        <Speaks>{NEGOTIATION.money.lede}</Speaks>
      </Screen>
    );

  const ask = async (stance: string) => {
    const result = await ctx.act(() => api.negotiateFee(vm.index, stance));
    ctx.replace("negotiation/money-outcome", {
      index: vm.index,
      stance,
      quotedFee: vm.quotedFeeMillions,
      result,
    });
  };

  return (
    <Screen eyebrow={NEGOTIATION.money.eyebrow} title={NEGOTIATION.money.title}>
      <Speaks>{NEGOTIATION.money.lede}</Speaks>
      <InfoBox>
        <div class="card-title">{vm.studioName}</div>
        {vm.studioTagline ? <div class="card-sub">{vm.studioTagline}</div> : null}
        <div class="card-meta">
          <BandChip band={vm.trustBand} />
        </div>
      </InfoBox>
      <AttributionCard
        lines={[
          { label: NEGOTIATION.money.quoteLabel, value: money(vm.quotedFeeMillions) },
        ]}
      />
      {/* The read on your own side of the table — a sentence, never a gauge (16). */}
      <ReadBlock line={vm.leverageBand} source={NEGOTIATION.money.unknownLine} />
      <CardGrid>
        {vm.stances.map((s) => (
          <Card
            key={s.key}
            title={s.label}
            sub={s.read}
            lockedReason={vm.alreadyNegotiated ? "You've already made your ask on this one." : null}
            onClick={ctx.busy ? undefined : () => void ask(s.key)}
          />
        ))}
      </CardGrid>
    </Screen>
  );
}

function MoneyOutcome(props: Record<string, unknown>, ctx: Ctx): VNode {
  const index = propNum(props, "index");
  const stance = propStr(props, "stance", "accept");
  const quoted = propNum(props, "quotedFee");
  const vm = moneyOutcomeVm(propObj(props, "result"), stance, quoted);

  const takeIt = async () => {
    await ctx.act(() => api.accept(index));
    deal = emptyDealFlow();
    ctx.replace("negotiation/terms", { fee: vm.feeMillions });
  };

  return (
    <Screen eyebrow={NEGOTIATION.moneyOutcome.eyebrow}>
      <Speaks>{vm.line}</Speaks>
      {vm.engineMessage ? <Speaks>{vm.engineMessage}</Speaks> : null}
      {vm.landed ? (
        <AttributionCard
          lines={[
            { label: NEGOTIATION.money.quoteLabel, value: money(vm.quotedFeeMillions) },
            {
              label: NEGOTIATION.terms.walkLabel,
              value: money(vm.feeMillions),
              tone: vm.deltaMillions < 0 ? "bad" : vm.deltaMillions > 0 ? "good" : "neutral",
              changed: true,
            },
          ]}
        />
      ) : null}
      <ButtonRow>
        {vm.landed ? (
          <>
            <Button label={MONEY_ACTIONS.accept} primary disabled={ctx.busy} onClick={() => void takeIt()} />
            <Button
              label={MONEY_ACTIONS.walk}
              disabled={ctx.busy}
              onClick={() => ctx.resetTo("casting/board")}
            />
          </>
        ) : (
          <Button
            label={MONEY_ACTIONS.continue}
            primary
            disabled={ctx.busy}
            onClick={() => ctx.resetTo("casting/board")}
          />
        )}
      </ButtonRow>
    </Screen>
  );
}

/* ---- beat 2: the terms ----------------------------------------------------------------------- */

/** An issue you can't reach renders WITH the bar named (12's Class C rule, 01's Ability rule):
 *  reduced opacity, unlock condition stated, never hidden and never a dead toggle. */
function IssueCard(props: {
  issue: DealIssue;
  selected: boolean;
  onToggle: () => void;
  busy: boolean;
}): VNode {
  const { issue } = props;
  return (
    <Card
      title={issue.label}
      sub={issue.detail}
      selected={props.selected}
      lockedReason={issue.met ? null : issue.blockedReason}
      onClick={issue.met && !props.busy ? props.onToggle : undefined}
    />
  );
}

function Terms(props: Record<string, unknown>, ctx: Ctx): VNode {
  const feeOnTable = propNum(props, "fee");
  const [, bump] = useState(0);
  const raw = useAsync(() => ctx.read(() => api.dealIssueOptions()));
  const issues = raw ? dealIssues(raw) : [];
  const vm = termsVm(feeOnTable, issues, deal, money);

  const touch = (key: string) => {
    deal.lastChanged = key;
    bump((n) => n + 1);
  };

  const sign = async () => {
    await ctx.act(() =>
      api.chooseDeal(deal.approvals, deal.bonusType !== null, deal.bonusType ?? "net_points", deal.merchandising),
    );
    deal = emptyDealFlow(); // the flow dies at choose_deal() (17 §1.3)
    const multi = await ctx.read(() => api.multiPictureDealAvailable());
    if (multi) {
      ctx.replace("negotiation/multi-picture", {});
      return;
    }
    const holdout = await ctx.read(() => api.holdoutAvailable());
    ctx.replace(holdout ? "negotiation/holdout" : "project/prep", {});
  };

  return (
    <Screen eyebrow={NEGOTIATION.terms.eyebrow} title={NEGOTIATION.terms.title}>
      <Speaks>{NEGOTIATION.terms.lede}</Speaks>
      {/* THE LIVE PANEL. Every ask below moves this, because fee_after_approvals already does. */}
      <AttributionCard
        lines={vm.lines.map((l) => ({
          label: l.label,
          value: l.value,
          tone: l.tone,
          changed: l.changed,
        }))}
      />
      {vm.extras.length ? (
        <Stack tight>
          {vm.extras.map((e) => (
            <p class="card-meta" key={e}>
              {e}
            </p>
          ))}
        </Stack>
      ) : (
        <p class="card-meta">{NEGOTIATION.terms.nothingElse}</p>
      )}
      <CardGrid>
        {issues.map((issue) => {
          if (issue.key === "approvals") {
            return (
              <IssueCard
                key={issue.key}
                issue={issue}
                busy={ctx.busy}
                selected={deal.approvals}
                onToggle={() => {
                  deal.approvals = !deal.approvals;
                  touch("approvals");
                }}
              />
            );
          }
          if (issue.key === "merchandising") {
            return (
              <IssueCard
                key={issue.key}
                issue={issue}
                busy={ctx.busy}
                selected={deal.merchandising}
                onToggle={() => {
                  deal.merchandising = !deal.merchandising;
                  touch("merchandising");
                }}
              />
            );
          }
          // The box-office bonus is one issue with two shapes, each with its own bar.
          return (
            <div class="stack-tight" key={issue.key}>
              <IssueCard
                issue={issue}
                busy={ctx.busy}
                selected={deal.bonusType !== null}
                onToggle={() => {
                  deal.bonusType = deal.bonusType === null ? "net_points" : null;
                  touch("bonus");
                }}
              />
              {issue.subOptions.map((s) => (
                <Card
                  key={s.key}
                  title={s.label}
                  sub={s.read}
                  selected={deal.bonusType === s.key}
                  lockedReason={s.met ? null : issue.blockedReason}
                  onClick={
                    s.met && !ctx.busy
                      ? () => {
                          deal.bonusType = deal.bonusType === s.key ? null : s.key;
                          touch("bonus");
                        }
                      : undefined
                  }
                />
              ))}
            </div>
          );
        })}
      </CardGrid>
      <ButtonRow>
        <Button label={NEGOTIATION.terms.confirm} primary disabled={ctx.busy} onClick={() => void sign()} />
      </ButtonRow>
    </Screen>
  );
}

/* ---- the multi-picture deal ------------------------------------------------------------------ */

function MultiPicture(_props: Record<string, unknown>, ctx: Ctx): VNode {
  const [films, setFilms] = useState(MULTI_PICTURE_MIN_FILMS);
  const [terms, setTerms] = useState<unknown>(null);
  const [loadedFor, setLoadedFor] = useState(-1);
  if (loadedFor !== films) {
    setLoadedFor(films);
    void ctx.read(() => api.multiPictureDealTerms(films)).then(setTerms);
  }
  const vm = multiPictureVm(terms, films);

  return (
    <Screen eyebrow={NEGOTIATION.multiPicture.eyebrow} title={NEGOTIATION.multiPicture.title}>
      <Speaks>{NEGOTIATION.multiPicture.lede}</Speaks>
      <InfoBox>
        <div class="card-title">{vm.studioName}</div>
      </InfoBox>
      <AttributionCard
        lines={[
          { label: NEGOTIATION.multiPicture.forLabel, value: money(vm.perFilmMillions) },
          { label: NEGOTIATION.multiPicture.totalLabel, value: money(vm.totalMillions), changed: true },
        ]}
      />
      <CardGrid>
        {Array.from(
          { length: MULTI_PICTURE_MAX_FILMS - MULTI_PICTURE_MIN_FILMS + 1 },
          (_, i) => MULTI_PICTURE_MIN_FILMS + i,
        ).map((n) => (
          <Card
            key={n}
            title={`${n} films`}
            selected={n === films}
            onClick={ctx.busy ? undefined : () => setFilms(n)}
          />
        ))}
      </CardGrid>
      {/* 05 — the break cost, said before you sign rather than only on the way out. */}
      <p class="card-meta">{NEGOTIATION.multiPicture.breakWarning}</p>
      <ButtonRow>
        <Button
          label={NEGOTIATION.multiPicture.sign}
          primary
          disabled={ctx.busy}
          onClick={async () => {
            await ctx.act(() => api.signMultiPictureDeal(films));
            const holdout = await ctx.read(() => api.holdoutAvailable());
            ctx.replace(holdout ? "negotiation/holdout" : "project/prep", {});
          }}
        />
        <Button
          label={NEGOTIATION.multiPicture.decline}
          disabled={ctx.busy}
          onClick={async () => {
            const holdout = await ctx.read(() => api.holdoutAvailable());
            ctx.replace(holdout ? "negotiation/holdout" : "project/prep", {});
          }}
        />
      </ButtonRow>
    </Screen>
  );
}

/* ---- the holdout ----------------------------------------------------------------------------- */

function Holdout(props: Record<string, unknown>, ctx: Ctx): VNode {
  const franchiseId = propStr(props, "franchiseId");
  const raw = useAsync(async () => ({
    franchises: await ctx.read(() => api.franchiseStatus()),
    postures: await ctx.read(() => api.holdoutPostureOptions()),
  }));
  const vm = raw ? holdoutVm(raw.franchises, raw.postures, franchiseId || undefined) : null;
  if (!vm)
    return (
      <Screen eyebrow={NEGOTIATION.holdout.eyebrow} title={NEGOTIATION.holdout.title}>
        <Speaks>{NEGOTIATION.holdout.lede}</Speaks>
      </Screen>
    );

  return (
    <Screen eyebrow={NEGOTIATION.holdout.eyebrow} title={NEGOTIATION.holdout.title}>
      <Speaks>{NEGOTIATION.holdout.lede}</Speaks>
      <InfoBox>
        <div class="card-title">{vm.studioName}</div>
        <div class="card-sub">{vm.franchiseGenre}</div>
      </InfoBox>
      <ReadBlock line={NEGOTIATION.holdout.unknownLine} />
      <CardGrid>
        {vm.postures.map((p) => (
          <Card
            key={p.key}
            title={p.label}
            sub={p.read}
            onClick={
              ctx.busy
                ? undefined
                : () =>
                    void (async () => {
                      const result = await ctx.act(() => api.requestHoldout(p.key));
                      ctx.replace("negotiation/holdout-outcome", { posture: p.key, result });
                    })()
            }
          />
        ))}
      </CardGrid>
      <ButtonRow>
        <Button
          label={NEGOTIATION.holdout.walkAway}
          disabled={ctx.busy}
          onClick={() => ctx.replace("project/prep", {})}
        />
      </ButtonRow>
    </Screen>
  );
}

function HoldoutOutcome(props: Record<string, unknown>, ctx: Ctx): VNode {
  const posture = propStr(props, "posture", "public");
  const vm = holdoutOutcomeVm(propObj(props, "result"));
  const raised = vm.raiseMultiplier > 1.0;

  return (
    <Screen eyebrow={NEGOTIATION.holdoutOutcome.eyebrow}>
      <Speaks>{HOLDOUT_OUTCOME[vm.kind]}</Speaks>
      {raised ? (
        <AttributionCard
          lines={[
            {
              label: HOLDOUT_LABELS.raiseLabel,
              value: `${vm.raiseMultiplier.toFixed(2)}×`,
              tone: "good",
              changed: true,
            },
          ]}
        />
      ) : null}
      {/* The Notoriety was always applied; it just never reached the player (05). Said as a
          consequence in the world, never as a stat name (18 §1). */}
      {vm.notorietyDelta > 0 ? (
        <Speaks>
          {posture === "quiet" ? HOLDOUT_LABELS.quietNotorietyLine : HOLDOUT_LABELS.notorietyLine}
        </Speaks>
      ) : null}
      <ButtonRow>
        <Button
          label={HOLDOUT_LABELS.continue}
          primary
          disabled={ctx.busy}
          onClick={() => ctx.resetTo(vm.proceeds ? "project/prep" : "year/hub")}
        />
      </ButtonRow>
    </Screen>
  );
}

export const negotiation: Feature = {
  screens: {
    "negotiation/money": Money,
    "negotiation/money-outcome": MoneyOutcome,
    "negotiation/terms": Terms,
    "negotiation/multi-picture": MultiPicture,
    "negotiation/holdout": Holdout,
    "negotiation/holdout-outcome": HoldoutOutcome,
  },
};
