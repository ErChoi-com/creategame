// web-design/07-the-year.md §Pull navigation — THE FOUR TABS BEHIND THE YEAR.
//
// The CLI's `p`-to-open menu is replaced structurally: persistent tabs, always present, never
// auto-opened (01's amendment). What matters is that none of these read as menu items —
//
//   · the Rolodex is a relationship game, not a contact list. `interact()` offers four real
//     actions, each costing a quarter against a four-quarter year, so the VALUE has to be legible.
//   · Leverage is a set of real alternatives to working, and the framing that has to land is
//     "a year without a film is not a wasted year".
//   · Business is where a slow money ratchet becomes visible early enough to act on — presented as
//     a trend, never as a nag.
//   · Trades is the world's own voice, and the only screen in the client not about the player.
//
// 08 §3 — composition root: the ONE file in features/pull/ that may call the generated api.
import type { VNode } from "preact";
import { useState } from "preact/hooks";

import * as api from "../../api/session.generated";
import {
  BUSINESS,
  INTERACTIONS,
  INTERACTION_COST,
  LEVERAGE,
  NPC,
  ROLODEX,
  TRADES,
  VERBS,
} from "../../copy/pull";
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
  ReadBlock,
  Screen,
  Speaks,
  Stack,
} from "../../ui/controls";
import { asBool, asDict, asNum, asStr, propStr, type Ctx, type Feature } from "../contract";
import { useAsync } from "../useAsync";
import {
  dealTerms,
  dealVm,
  directorRelationshipFor,
  directorRelationships,
  floorOptions,
  franchises,
  leverageVm,
  merchandising,
  moneyVm,
  pendingSales,
  people,
  personAt,
  spinoffs,
  studioRelations,
  tradeLines,
} from "./viewmodel";

function Loading(props: { eyebrow: string; title: string; lede: string }): VNode {
  return (
    <Screen eyebrow={props.eyebrow} title={props.title}>
      <Speaks>{props.lede}</Speaks>
    </Screen>
  );
}

/* ---- the Rolodex ------------------------------------------------------------------------------------ */

function Rolodex(_props: Record<string, unknown>, ctx: Ctx): VNode {
  const raw = useAsync(() => ctx.read(() => api.rolodexSummary()));
  if (raw === null) return <Loading eyebrow={ROLODEX.eyebrow} title={ROLODEX.title} lede={ROLODEX.lede} />;
  const everyone = people(raw);
  const noTime = ctx.chrome.quartersActor <= 0;

  return (
    <Screen eyebrow={ROLODEX.eyebrow} title={ROLODEX.title}>
      {/* 07 — a quarter here is a quarter not spent on a film, and the player should never spend
          one without having known it was a quarter. */}
      <Speaks>{ROLODEX.lede}</Speaks>
      {noTime ? <Speaks>{ROLODEX.noTime}</Speaks> : null}
      {everyone.length === 0 ? <Speaks>{ROLODEX.empty}</Speaks> : null}
      <CardGrid>
        {everyone.map((p) => (
          <Card
            key={p.id}
            title={personName(p.id)}
            sub={ROLODEX.who(p.type.replace(/_/g, " "), p.age)}
            meta={ROLODEX.sharedProjects(p.sharedProjects)}
            // 01's Ability rule — a career that has ended is a real, stated reason you cannot do
            // anything with them, not a dead card.
            lockedReason={p.active ? null : ROLODEX.retired}
            onClick={() => ctx.go("pull/person", { id: p.id })}
          >
            <div class="card-meta">
              <BandChip band={p.relationshipBand} />
              {p.standingBand ? <BandChip band={p.standingBand} /> : null}
            </div>
            {p.onLoyaltyRoster ? <div class="card-sub">{ROLODEX.loyalty}</div> : null}
          </Card>
        ))}
      </CardGrid>
    </Screen>
  );
}

function Person(props: Record<string, unknown>, ctx: Ctx): VNode {
  const id = propStr(props, "id");
  const [line, setLine] = useState<string | null>(null);
  const loaded = useAsync(async () => ({
    everyone: await ctx.read(() => api.rolodexSummary()),
    directors: await ctx.read(() => api.directorRelationshipStatus()),
  }), ctx.revision);
  if (loaded === null)
    return <Loading eyebrow={NPC.eyebrow} title={personName(id)} lede={ROLODEX.lede} />;
  const person = personAt(people(loaded.everyone), id);
  const asDirector = directorRelationshipFor(directorRelationships(loaded.directors), id);
  const noTime = ctx.chrome.quartersActor <= 0;

  const doInteract = async (action: string) => {
    const result = await ctx.act(() => api.interact(id, action));
    setLine(result);
  };
  const doRecommend = async () => {
    const result = await ctx.act(() => api.recommend(id));
    setLine(result);
  };

  return (
    <Screen eyebrow={NPC.eyebrow} title={personName(id)}>
      {person ? (
        <AttributionCard
          lines={[
            { label: NPC.relationship, value: person.relationshipBand },
            ...(person.standingBand ? [{ label: NPC.standing, value: person.standingBand }] : []),
          ]}
        />
      ) : null}
      {person ? <Speaks>{ROLODEX.sharedProjects(person.sharedProjects)}</Speaks> : null}

      {/* 07 — what a relationship actually BUYS. A director you can request is the clearest case,
          so their trust and the P&L you've made together are shown outright. */}
      {asDirector ? (
        <Stack>
          <p class="eyebrow">{NPC.directorHeading}</p>
          <ReadBlock
            line={NPC.trust(asDirector.trustBand, asDirector.projectsTogether)}
            source={NPC.sharedProfit(money(asDirector.netProfitMillions))}
          />
        </Stack>
      ) : null}

      {line ? <Speaks>{line}</Speaks> : null}

      <CardGrid>
        {INTERACTIONS.map((a) => (
          <Card
            key={a.key}
            title={a.label}
            sub={a.read}
            meta={INTERACTION_COST}
            lockedReason={noTime ? ROLODEX.noTime : null}
            onClick={ctx.busy ? undefined : () => void doInteract(a.key)}
          />
        ))}
      </CardGrid>

      {/* The two most "Hollywood" verbs in the game. One of them has no undo, so it is a separate
          screen rather than a card you can hit by accident. */}
      <CardGrid>
        <Card
          title={VERBS.recommend}
          sub={VERBS.recommendRead}
          onClick={ctx.busy ? undefined : () => void doRecommend()}
        />
        <Card
          title={VERBS.blacklist}
          sub={VERBS.blacklistRead}
          onClick={() => ctx.go("pull/blacklist", { id })}
        />
      </CardGrid>

      <ButtonRow>
        <Button label={NPC.back} onClick={() => ctx.back()} />
      </ButtonRow>
    </Screen>
  );
}

/** The one irreversible action in the game gets its own screen and its own sentence. 01 rule 10:
 *  the consequence is stated before the click, and here it is stated twice. */
function Blacklist(props: Record<string, unknown>, ctx: Ctx): VNode {
  const id = propStr(props, "id");
  const [done, setDone] = useState<string | null>(null);

  const confirm = async () => {
    await ctx.act(() => api.blacklist(id));
    setDone(VERBS.blacklistDone);
  };

  return (
    <Screen eyebrow={ROLODEX.eyebrow} title={`${VERBS.blacklist.replace(" them", "")} ${personName(id)}`}>
      <Speaks>{VERBS.blacklistRead}</Speaks>
      <Speaks>{VERBS.blacklistConfirm}</Speaks>
      {done ? <Speaks>{done}</Speaks> : null}
      <ButtonRow>
        <Button
          label={VERBS.blacklist}
          disabled={ctx.busy || done !== null}
          onClick={() => void confirm()}
        />
        <Button label={done ? NPC.back : VERBS.cancel} primary onClick={() => ctx.back()} />
      </ButtonRow>
    </Screen>
  );
}

/* ---- Leverage ----------------------------------------------------------------------------------------- */

function Leverage(_props: Record<string, unknown>, ctx: Ctx): VNode {
  const [line, setLine] = useState<string | null>(null);
  const loaded = useAsync(async () => ({
    leverage: await ctx.read(() => api.leverageStatus()),
    applications: await ctx.read(() => api.applicationStatus()),
    theatre: await ctx.read(() => api.theatreSeasonAvailable()),
    packaging: await ctx.read(() => api.packageOfferStatus()),
  }), ctx.revision);
  if (loaded === null)
    return <Loading eyebrow={LEVERAGE.eyebrow} title={LEVERAGE.title} lede={LEVERAGE.lede} />;
  const vm = leverageVm(loaded.leverage, loaded.applications);
  const noTime = ctx.chrome.quartersActor <= 0;

  const run = async (fn: () => Promise<string>) => {
    const result = await ctx.act(fn);
    setLine(result);
  };

  // §6.6 — the agency's own call, reported as a sentence rather than a listing, because the point
  // is that you did not go and get this one. The board is where you look for work; this is work
  // arriving. The read afterwards names it as the MIDDLE deliberately: a player handed a
  // supporting part with no explanation will read it as the game being stingy rather than as the
  // verb doing exactly what it promised.
  const pkg = asDict(loaded.packaging);
  const commission = asNum(pkg["commission"], 0) * 100;
  const packageRun = async () => {
    const out = asDict(await ctx.act(() => api.requestPackageOffer()));
    const fee = money(asNum(out["fee_millions"], 0));
    setLine(
      [
        LEVERAGE.packageResult(
          asStr(out["billing"], "a part"),
          asStr(out["genre"], "picture"),
          fee,
          asStr(out["studio_name"], "a studio"),
        ),
        LEVERAGE.packageMiddle,
        asBool(out["commission_started"]) ? LEVERAGE.packageFirstCut : "",
      ]
        .filter(Boolean)
        .join(" "),
    );
  };

  return (
    <Screen eyebrow={LEVERAGE.eyebrow} title={LEVERAGE.title}>
      {/* The framing IS the feature. These are what you do with a year, not menu items. */}
      <Speaks>{LEVERAGE.lede}</Speaks>
      {line ? <Speaks>{line}</Speaks> : null}

      <p class="eyebrow">{LEVERAGE.agentHeading}</p>
      <AttributionCard
        lines={[
          { label: LEVERAGE.agentHeading, value: LEVERAGE.agentTier(vm.agentTier) },
          { label: LEVERAGE.scarcity, value: vm.scarcity.toFixed(0) },
        ]}
      />
      <Speaks>{vm.atTopTier ? LEVERAGE.agentTop : LEVERAGE.agentNext(vm.nextTier ?? "")}</Speaks>

      {/* 07 §Application fatigue must be visible — the tax is real, and it was invisible until it
          was already hurting. It appears here AND on the board itself (04). */}
      <p class="eyebrow">{LEVERAGE.fatigueHeading}</p>
      <div class="card-meta">
        <BandChip band={vm.fatigueBand} />
      </div>
      <Speaks>{LEVERAGE.applications(vm.applicationsThisYear)}</Speaks>
      <Speaks>{LEVERAGE.fatigueRead}</Speaks>

      <CardGrid>
        <Card
          title={LEVERAGE.agentPush}
          sub={LEVERAGE.agentPushRead}
          lockedReason={vm.atTopTier ? LEVERAGE.agentTop : null}
          onClick={ctx.busy ? undefined : () => void run(() => api.tryAdvanceAgentTier())}
        />
        <Card
          title={LEVERAGE.packageTitle}
          sub={LEVERAGE.packageRead}
          meta={commission > 0 ? LEVERAGE.packageCommission(commission) : LEVERAGE.packageCost}
          lockedReason={asBool(pkg["available"]) ? null : asStr(pkg["reason"], LEVERAGE.noTime)}
          onClick={ctx.busy ? undefined : () => void packageRun()}
        />
        <Card
          title={LEVERAGE.quiet}
          sub={LEVERAGE.quietRead}
          meta={LEVERAGE.quietCost}
          lockedReason={noTime ? LEVERAGE.noTime : null}
          onClick={ctx.busy ? undefined : () => void run(() => api.disappear())}
        />
        <Card
          title={LEVERAGE.theatre}
          sub={LEVERAGE.theatreRead}
          meta={LEVERAGE.theatreCost}
          lockedReason={
            !loaded.theatre ? LEVERAGE.theatreLocked : ctx.chrome.quartersActor < 2 ? LEVERAGE.noTime : null
          }
          onClick={ctx.busy ? undefined : () => void run(() => api.theatreSeason())}
        />
      </CardGrid>
    </Screen>
  );
}

/* ---- Business ------------------------------------------------------------------------------------------- */

function Business(_props: Record<string, unknown>, ctx: Ctx): VNode {
  const [, bump] = useState(0);
  const loaded = useAsync(async () => {
    const dealAvailable = await ctx.read(() => api.multiPictureDealAvailable());
    return {
      money: await ctx.read(() => api.moneyStatus()),
      franchises: await ctx.read(() => api.franchiseStatus()),
      spinoffs: await ctx.read(() => api.spinoffOptions()),
      dealAvailable,
      deal: await ctx.read(() => api.multiPictureDealStatus()),
      dealTerms: dealAvailable ? await ctx.read(() => api.multiPictureDealTerms(3)) : {},
      merch: await ctx.read(() => api.merchandisingStatus()),
      festival: await ctx.read(() => api.pendingFestivalSaleStatus()),
      studios: await ctx.read(() => api.studioRelationsStatus()),
    };
  }, ctx.revision);
  if (loaded === null) return <Loading eyebrow={BUSINESS.eyebrow} title={BUSINESS.title} lede="" />;

  const cash = moneyVm(loaded.money);
  const deal = dealVm(loaded.deal);
  const terms = dealTerms(loaded.dealTerms);
  const runs = franchises(loaded.franchises);
  const spins = spinoffs(loaded.spinoffs);
  const merch = merchandising(loaded.merch);
  const sales = pendingSales(loaded.festival);
  const studios = studioRelations(loaded.studios);

  const after = async (fn: () => Promise<unknown>) => {
    await ctx.act(fn);
    bump((n) => n + 1);
  };

  return (
    <Screen eyebrow={BUSINESS.eyebrow} title={BUSINESS.title}>
      <p class="eyebrow">{BUSINESS.moneyHeading}</p>
      <ReadBlock
        line={BUSINESS.floorLine(money(cash.netWorthMillions), money(cash.floorMillions))}
        source={BUSINESS.floorRead}
      />
      {/* 11 — "the correct move almost nobody makes in time." The client's job is to make it
          visible early enough to act on, and then not nag about it. */}
      <CardGrid>
        {floorOptions(cash.floorMillions).map((f) => (
          <Card
            key={f}
            title={BUSINESS.cutFloor}
            sub={BUSINESS.cutFloorTo(money(f))}
            meta={BUSINESS.cutFloorRead}
            onClick={ctx.busy ? undefined : () => void after(() => api.cutLifestyleFloor(f))}
          />
        ))}
      </CardGrid>

      <p class="eyebrow">{BUSINESS.franchiseHeading}</p>
      {runs.length === 0 ? <Speaks>{BUSINESS.franchiseNone}</Speaks> : null}
      {runs.map((f) => (
        <Speaks key={f.id}>{BUSINESS.franchiseLine(f.id, f.installmentNumber)}</Speaks>
      ))}

      <p class="eyebrow">{BUSINESS.spinoffHeading}</p>
      {spins.length === 0 ? <Speaks>{BUSINESS.spinoffNone}</Speaks> : null}
      <CardGrid>
        {spins.map((s) => (
          <Card
            key={s.franchiseId}
            title={s.label}
            meta={BUSINESS.launchSpinoff}
            onClick={ctx.busy ? undefined : () => void after(() => api.launchSpinoff(s.franchiseId))}
          />
        ))}
      </CardGrid>

      <p class="eyebrow">{BUSINESS.dealHeading}</p>
      {deal.active ? (
        <Stack>
          <Speaks>{BUSINESS.dealActive(deal.filmsRemaining)}</Speaks>
          <CardGrid>
            <Card
              title={BUSINESS.dealBreak}
              sub={BUSINESS.dealBreakRead}
              onClick={ctx.busy ? undefined : () => void after(() => api.breakMultiPictureDeal())}
            />
          </CardGrid>
        </Stack>
      ) : loaded.dealAvailable ? (
        <CardGrid>
          <Card
            title={BUSINESS.dealTerms(terms.filmCount, money(terms.feePerFilmMillions))}
            meta={BUSINESS.dealSign}
            onClick={ctx.busy ? undefined : () => void after(() => api.signMultiPictureDeal(terms.filmCount || 3))}
          />
        </CardGrid>
      ) : (
        <Speaks>{BUSINESS.dealNone}</Speaks>
      )}

      <p class="eyebrow">{BUSINESS.merchHeading}</p>
      {merch.length === 0 ? <Speaks>{BUSINESS.merchNone}</Speaks> : null}
      {merch.map((m) => (
        <Speaks key={m.id}>{BUSINESS.merchLine(m.id, money(m.earnedMillions))}</Speaks>
      ))}

      <p class="eyebrow">{BUSINESS.festivalHeading}</p>
      {sales.length === 0 ? <Speaks>{BUSINESS.festivalNone}</Speaks> : null}
      {sales.map((s) => (
        <Speaks key={s.expectedYear}>{BUSINESS.festivalLine(s.expectedYear)}</Speaks>
      ))}

      <p class="eyebrow">{BUSINESS.studioHeading}</p>
      {studios.length === 0 ? <Speaks>{BUSINESS.studioNone}</Speaks> : null}
      {studios.map((s) => (
        <InfoBox key={s.studioName}>
          <div class="card-sub">
            {BUSINESS.studioLine(
              s.studioName,
              s.trustBand,
              s.projectsTogether,
              money(s.netProfitMillions),
            )}
          </div>
          <div class="card-meta">
            <BandChip band={s.trustBand} />
          </div>
        </InfoBox>
      ))}
    </Screen>
  );
}

/* ---- Trades ----------------------------------------------------------------------------------------------- */

function Trades(_props: Record<string, unknown>, ctx: Ctx): VNode {
  const raw = useAsync(() => ctx.read(() => api.trades()));
  if (raw === null) return <Loading eyebrow={TRADES.eyebrow} title={TRADES.title} lede={TRADES.lede} />;
  const lines = tradeLines(raw);

  return (
    <Screen eyebrow={TRADES.eyebrow} title={TRADES.title}>
      {/* The only screen in the client that is not about the player, and that is the point. */}
      <Speaks>{TRADES.lede}</Speaks>
      {lines.length === 0 ? <Speaks>{TRADES.empty}</Speaks> : null}
      {lines.map((line) => (
        <ReadBlock key={line} line={line} />
      ))}
    </Screen>
  );
}

export const pull: Feature = {
  screens: {
    "pull/rolodex": Rolodex,
    "pull/person": Person,
    "pull/blacklist": Blacklist,
    "pull/leverage": Leverage,
    "pull/business": Business,
    "pull/trades": Trades,
  },
};
