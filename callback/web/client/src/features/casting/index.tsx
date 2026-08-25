// web-design/04-casting.md — THE BOARD, THE READ, THE ROOM.
//
// The flagship redesign. The engine already computed Utility, Difficulty, Fit, studio trust, agent
// pull and saturation for every listing — and the old client reduced all of it to a fee, one
// button, and a boolean. Nothing here adds math. Beat 2 surfaces the factors that were always
// running, Beat 3 makes the three approaches legible, and the four outcomes replace the boolean.
//
// Screens are pure (17 §4): every narrowing happens in viewmodel.ts, every string in copy/casting.ts.
import type { VNode } from "preact";
import { useState } from "preact/hooks";

import * as api from "../../api/session.generated";
import { CASTING, KEEP_LOOKING_COST, LISTING_FEE_PREFIX, OUTCOME_CALLBACK_COST } from "../../copy/casting";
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
import { asPairs, propNum, type Ctx, type Feature } from "../contract";
import {
  OUTCOME_SCREENS,
  buildBoardVm,
  buildCallbackVm,
  buildColdVm,
  buildDeclinedVm,
  buildListingVm,
  buildOfferVm,
  buildReadVm,
  buildRememberedVm,
  buildRoomVm,
  composeOutcome,
  emptyFlow,
  findListing,
  toListings,
  toReadSignals,
  type BoardFlow,
  type Listing,
  type ReadSignals,
} from "./viewmodel";

// 17 §1.3 — the board's flow state, module-scoped because there is exactly one board at a time and
// it is rebuilt from the engine whenever the year turns over. Every collection on it declares its
// own ceiling in viewmodel.ts; none of them can outgrow `listings`.
let flow: BoardFlow = emptyFlow();

function useAsync<T>(load: () => Promise<T>): T | null {
  const [value, setValue] = useState<T | null>(null);
  const [started, setStarted] = useState(false);
  if (!started) {
    setStarted(true);
    void load().then(setValue);
  }
  return value;
}

function readFor(index: number): ReadSignals | null {
  return flow.reads.get(index) ?? null;
}

/* ---- shared listing rendering ---------------------------------------------------------------- */

/** The Known grade (04 §Beat 1), stated flat. `quarters_required` gets equal billing with the fee,
 *  because a tentpole eating the whole year is the single most consequential fact on the card. */
function listingFacts(l: Listing): { label: string; value: string }[] {
  const facts: { label: string; value: string }[] = [
    { label: "Genre", value: l.secondaryGenre ? `${l.genre} / ${l.secondaryGenre}` : l.genre },
    { label: "Billing", value: l.billing },
    { label: "Studio", value: l.studioName },
    // 05 makes the fee movable, so the board calls it a quote and never a price.
    { label: "The quote", value: `${LISTING_FEE_PREFIX} ${money(l.feeMillions)}` },
    { label: "Of your year", value: `${l.quartersRequired} of 4 quarters` },
    { label: "Type", value: l.isAnimation ? `animated ${l.projectType}` : l.projectType },
  ];
  if (l.isFranchise) {
    facts.push({
      label: "Franchise",
      value: l.installmentNumber > 0 ? `installment ${l.installmentNumber}` : "a franchise picture",
    });
  }
  return facts;
}

function ListingBody(props: { listing: Listing }): VNode {
  const l = props.listing;
  return (
    <Stack tight>
      <AttributionCard lines={listingFacts(l).map((f) => ({ label: f.label, value: f.value }))} />
      {/* The Read grade — attributed, banded, never a number. */}
      <div class="attribution-card">
        <div class="attr-line">
          <span class="attr-label">Buzz</span>
          <BandChip band={l.buzzBand} />
        </div>
        <div class="attr-line">
          <span class="attr-label">Demand</span>
          <BandChip band={l.demandBand} />
        </div>
        <div class="attr-line">
          <span class="attr-label">Source</span>
          <span class="attr-value">{l.sourceMaterialPopularity}</span>
        </div>
      </div>
      {l.typecastingNote ? <ReadBlock line={l.typecastingNote} source="Typecasting" /> : null}
    </Stack>
  );
}

/* ---- casting/board ---------------------------------------------------------------------------- */

function Board(_props: Record<string, unknown>, ctx: Ctx): VNode {
  const [, bump] = useState(0);
  const status = useAsync(async () => {
    if (flow.listings.length === 0) {
      // offer_board() resets the engine's board, so it is a mutation and goes through act().
      const raw = await ctx.act(() => api.offerBoard());
      flow = { ...emptyFlow(), listings: toListings(raw, ctx.chrome.quartersActor) };
    }
    return ctx.read(() => api.applicationStatus());
  });
  const vm = buildBoardVm(flow, status, ctx.chrome.quartersActor);

  const keepLooking = async () => {
    const raw = await ctx.act(() => api.generateMoreListings());
    flow.listings = [...flow.listings, ...toListings(raw, ctx.chrome.quartersActor)];
    bump((n) => n + 1);
  };

  return (
    <Screen eyebrow={CASTING.board.eyebrow} title={CASTING.board.title}>
      <Speaks>{CASTING.board.lede}</Speaks>
      <div class="attribution-card">
        <div class="attr-line">
          <span class="attr-label">This year</span>
          <span class="attr-value">
            <Quarters left={vm.quartersRemaining} label="acting" />
          </span>
        </div>
        <div class="attr-line">
          <span class="attr-label">How you're reading right now</span>
          <BandChip band={vm.fatigueBand} />
        </div>
      </div>
      {vm.listings.length === 0 ? (
        <Speaks>{CASTING.board.empty}</Speaks>
      ) : (
        <CardGrid>
          {vm.listings.map((l) => (
            <Card
              key={l.index}
              title={`${l.genre} — ${l.billing}`}
              sub={`${l.studioName}. ${LISTING_FEE_PREFIX} ${money(l.feeMillions)}, ${l.quartersRequired} of 4 quarters.`}
              meta={
                vm.attempted.includes(l.index)
                  ? CASTING.listing.alreadyAttempted
                  : l.available
                    ? "They're offering. No audition."
                    : undefined
              }
              // 01's Ability rule — a listing you cannot afford the calendar for is shown, dimmed,
              // WITH the reason. Never hidden, never a dead toggle.
              lockedReason={l.isLocked ? l.gateName : null}
              onClick={() => ctx.go("casting/listing", { index: l.index })}
            >
              {/* 07 — the board has always carried demand_band and it only surfaced on the DETAIL
                  screen, i.e. after you had already picked something to look at. What the town
                  wants is exactly a scanning read, so it belongs on the card being scanned. */}
              {l.demandBand ? (
                <div class="card-meta">
                  <BandChip band={l.demandBand} />
                </div>
              ) : null}
            </Card>
          ))}
        </CardGrid>
      )}
      <p class="card-meta">{CASTING.board.unknownNote}</p>
      <ReadBlock line={vm.keepLookingLabel} source={KEEP_LOOKING_COST} />
      <ButtonRow>
        <Button label={CASTING.board.keepLooking} disabled={ctx.busy} onClick={() => void keepLooking()} />
        <Button
          label={CASTING.board.passAll}
          disabled={ctx.busy || vm.listings.length === 0}
          onClick={() => ctx.go("casting/declined")}
        />
      </ButtonRow>
    </Screen>
  );
}

/* ---- casting/listing --------------------------------------------------------------------------- */

function ListingScreen(props: Record<string, unknown>, ctx: Ctx): VNode {
  const index = propNum(props, "index", -1);
  const listing = findListing(flow, index);
  const rawDirector = useAsync(async () =>
    listing.directorKnown && listing.directorId
      ? await ctx.read(() => api.directorInfo(listing.directorId as string))
      : null,
  );
  const vm = buildListingVm(flow, index, rawDirector);

  return (
    <Screen eyebrow={CASTING.listing.eyebrow} title={`${vm.listing.genre} — ${vm.listing.billing}`}>
      <Speaks>{vm.listing.studioTagline}</Speaks>
      <ListingBody listing={vm.listing} />
      {vm.director ? (
        <InfoBox>
          <div class="attr-line">
            <span class="attr-label">The director</span>
            <BandChip band={vm.director.relationship} />
          </div>
          <div class="attr-line">
            <span class="attr-label">Together</span>
            <span class="attr-value">{`${vm.director.projectsTogether} pictures`}</span>
          </div>
          <div class="attr-line">
            <span class="attr-label">How they feel</span>
            <BandChip band={vm.director.trustBand} />
          </div>
        </InfoBox>
      ) : null}
      <ButtonRow>
        <Button
          label={vm.hasRead ? CASTING.listing.scouted : CASTING.listing.scout}
          primary
          disabled={ctx.busy || !vm.canAudition}
          onClick={() => ctx.go("casting/read", { index })}
        />
        <Button
          label={CASTING.listing.goIn}
          disabled={ctx.busy || !vm.canAudition}
          onClick={() => ctx.go("casting/room", { index })}
        />
        <Button label={CASTING.listing.back} disabled={ctx.busy} onClick={() => ctx.back()} />
      </ButtonRow>
      {vm.canAudition ? null : (
        <p class="lock-reason">
          {vm.listing.isLocked
            ? vm.listing.gateName
            : vm.alreadyAttempted
              ? CASTING.listing.alreadyAttempted
              : CASTING.listing.directOffer}
        </p>
      )}
    </Screen>
  );
}

/* ---- casting/read: THE FLAGSHIP ---------------------------------------------------------------- */

function Read(props: Record<string, unknown>, ctx: Ctx): VNode {
  const index = propNum(props, "index", -1);
  const listing = findListing(flow, index);
  const loaded = useAsync(async () => {
    const cached = readFor(index);
    if (cached) return cached;
    const signals = toReadSignals(await ctx.read(() => api.auditionRead(index)), index);
    flow.reads.set(index, signals); // CEILING: <= flow.listings.length — keyed by board index.
    return signals;
  });
  const approaches = useAsync(async () => asPairs(await ctx.read(() => api.auditionApproachOptions())));

  if (loaded === null) {
    return (
      <Screen eyebrow={CASTING.read.eyebrow} title={CASTING.read.title}>
        <Speaks>{CASTING.read.lede}</Speaks>
      </Screen>
    );
  }
  const vm = buildReadVm(listing, loaded, approaches ?? []);

  return (
    <Screen eyebrow={CASTING.read.eyebrow} title={CASTING.read.title}>
      <Speaks>{CASTING.read.lede}</Speaks>
      <Stack>
        {/* Six signals, each an actual sentence a person would say — 17 §3's whole point: if the
            bands don't produce an opinion, Beat 2 is decoration. */}
        {vm.signals.map((s) => (
          <ReadBlock key={s.key} line={s.line} source={s.label} />
        ))}
      </Stack>
      {vm.recommendation ? (
        // A suggestion with its reason attached, never an auto-pick (04 §Beat 3).
        <InfoBox>
          <div class="attr-line">
            <span class="attr-label">{CASTING.room.recommendedTag}</span>
            <span class="attr-value">{vm.recommendation.label}</span>
          </div>
          <p class="speaks">{vm.recommendation.reason}</p>
        </InfoBox>
      ) : null}
      <InfoBox>
        <div class="attr-label">{CASTING.read.unknownTitle}</div>
        {vm.unknowns.map((u) => (
          <div class="card-meta" key={u}>
            {u}
          </div>
        ))}
      </InfoBox>
      <ButtonRow>
        <Button
          label={CASTING.read.goIn}
          primary
          disabled={ctx.busy}
          onClick={() => ctx.replace("casting/room", { index })}
        />
        <Button label={CASTING.read.back} disabled={ctx.busy} onClick={() => ctx.resetTo("casting/board")} />
      </ButtonRow>
    </Screen>
  );
}

/* ---- casting/room ------------------------------------------------------------------------------ */

function Room(props: Record<string, unknown>, ctx: Ctx): VNode {
  const index = propNum(props, "index", -1);
  const listing = findListing(flow, index);
  const approaches = useAsync(async () => asPairs(await ctx.read(() => api.auditionApproachOptions())));
  const vm = buildRoomVm(listing, readFor(index), approaches ?? []);

  const goIn = async (approach: string) => {
    const landed = await ctx.act(() => api.audition(index, approach));
    flow.attempted.add(index); // CEILING: <= flow.listings.length — one entry per board index.
    // Four outcomes, composed client-side from the bool plus the read already held (04).
    const canCallback = landed ? false : await ctx.read(() => api.callbackAvailable(index));
    const kind = composeOutcome(landed, readFor(index), canCallback);
    ctx.replace(OUTCOME_SCREENS[kind], { index });
  };

  return (
    <Screen eyebrow={CASTING.room.eyebrow} title={CASTING.room.title}>
      <Speaks>{CASTING.room.lede}</Speaks>
      <CardGrid>
        {vm.approaches.map((a) => (
          <Card
            key={a.key}
            title={a.label}
            sub={a.description}
            meta={a.isRecommended ? `${CASTING.room.recommendedTag} — ${a.reason ?? ""}` : undefined}
            selected={a.isRecommended}
            onClick={ctx.busy ? undefined : () => void goIn(a.key)}
          />
        ))}
      </CardGrid>
      <ButtonRow>
        <Button label={CASTING.room.back} disabled={ctx.busy} onClick={() => ctx.back()} />
      </ButtonRow>
    </Screen>
  );
}

/* ---- the four outcomes ------------------------------------------------------------------------- */

function OutcomeOffer(props: Record<string, unknown>, ctx: Ctx): VNode {
  const index = propNum(props, "index", -1);
  const vm = buildOfferVm(findListing(flow, index), readFor(index));
  return (
    <Screen eyebrow={CASTING.outcome.offerEyebrow} title={`${vm.listing.genre} — ${vm.listing.billing}`}>
      <Speaks>{vm.line}</Speaks>
      {/* Every outcome names a cause (04). The offer's is the Read's strongest positive signal. */}
      <ReadBlock line={vm.attribution} source="Why you" />
      <ListingBody listing={vm.listing} />
      <ButtonRow>
        {/* The money is 05's screen, pre-accept — the deal starts here rather than being bolted on
            after the part is already signed. */}
        <Button
          label={CASTING.outcome.accept}
          primary
          disabled={ctx.busy}
          onClick={() => ctx.replace("negotiation/money", { index })}
        />
        <Button
          label={CASTING.outcome.hold}
          disabled={ctx.busy}
          onClick={() => ctx.resetTo("casting/board")}
        />
      </ButtonRow>
    </Screen>
  );
}

function OutcomeCallback(props: Record<string, unknown>, ctx: Ctx): VNode {
  const index = propNum(props, "index", -1);
  const listing = findListing(flow, index);
  const approaches = useAsync(async () => asPairs(await ctx.read(() => api.auditionApproachOptions())));
  const available = useAsync(() => ctx.read(() => api.callbackAvailable(index)));
  const vm = buildCallbackVm(
    listing,
    readFor(index),
    approaches ?? [],
    (available ?? false) && !flow.callbackUsed.has(index),
  );

  const goBackIn = async (approach: string) => {
    const landed = await ctx.act(() => api.requestCallback(index, approach));
    // One callback per listing, EVER (04's callback rule). CEILING: <= flow.listings.length.
    flow.callbackUsed.add(index);
    const kind = composeOutcome(landed, readFor(index), false);
    ctx.replace(OUTCOME_SCREENS[kind], { index });
  };

  return (
    <Screen eyebrow={CASTING.outcome.callbackEyebrow} title={`${vm.listing.genre} — ${vm.listing.billing}`}>
      <Speaks>{vm.line}</Speaks>
      <ReadBlock line={OUTCOME_CALLBACK_COST} source="What it costs" />
      <CardGrid>
        {vm.approaches.map((a) => (
          <Card
            key={a.key}
            title={a.label}
            sub={a.description}
            meta={a.isRecommended ? `${CASTING.room.recommendedTag} — ${a.reason ?? ""}` : undefined}
            lockedReason={vm.available ? null : "You've already used your second room on this one."}
            onClick={ctx.busy ? undefined : () => void goBackIn(a.key)}
          />
        ))}
      </CardGrid>
      <ButtonRow>
        <Button
          label={CASTING.outcome.letItGo}
          disabled={ctx.busy}
          onClick={() => ctx.resetTo("casting/board")}
        />
      </ButtonRow>
    </Screen>
  );
}

function OutcomeRemembered(props: Record<string, unknown>, ctx: Ctx): VNode {
  const index = propNum(props, "index", -1);
  const vm = buildRememberedVm(findListing(flow, index), readFor(index));
  return (
    <Screen eyebrow={CASTING.outcome.rememberedEyebrow} title={`${vm.listing.genre} — ${vm.listing.billing}`}>
      <Speaks>{vm.line}</Speaks>
      <ButtonRow>
        <Button
          label={CASTING.outcome.continue}
          primary
          disabled={ctx.busy}
          onClick={() => ctx.resetTo("casting/board")}
        />
      </ButtonRow>
    </Screen>
  );
}

function OutcomeCold(props: Record<string, unknown>, ctx: Ctx): VNode {
  const index = propNum(props, "index", -1);
  const vm = buildColdVm(findListing(flow, index), readFor(index));
  return (
    <Screen eyebrow={CASTING.outcome.coldEyebrow} title={`${vm.listing.genre} — ${vm.listing.billing}`}>
      {/* The honest reason, drawn from the Read's weakest signal. A lost audition teaches instead
          of just subtracting (04). */}
      <Speaks>{vm.reason}</Speaks>
      <ButtonRow>
        <Button
          label={CASTING.outcome.continue}
          primary
          disabled={ctx.busy}
          onClick={() => ctx.resetTo("casting/board")}
        />
      </ButtonRow>
    </Screen>
  );
}

/* ---- casting/declined -------------------------------------------------------------------------- */

function Declined(_props: Record<string, unknown>, ctx: Ctx): VNode {
  const raw = useAsync(async () => {
    const results = await ctx.act(() => api.declineBoard());
    // The engine's board is gone after decline_board(); so is the flow that described it.
    flow = emptyFlow();
    return results;
  });
  const vm = buildDeclinedVm(raw);

  return (
    <Screen eyebrow={CASTING.declined.eyebrow} title={CASTING.declined.title}>
      <Speaks>{CASTING.declined.lede}</Speaks>
      {vm.rows.length === 0 ? (
        <Speaks>{CASTING.declined.empty}</Speaks>
      ) : (
        <Stack tight>
          {vm.rows.map((r, i) => (
            <ReadBlock key={i} line={r.detail} source={r.title} />
          ))}
        </Stack>
      )}
      <ButtonRow>
        <Button
          label={CASTING.declined.continue}
          primary
          disabled={ctx.busy}
          onClick={() => ctx.resetTo("year/hub")}
        />
      </ButtonRow>
    </Screen>
  );
}

export const casting: Feature = {
  screens: {
    "casting/board": Board,
    "casting/listing": ListingScreen,
    "casting/read": Read,
    "casting/room": Room,
    "casting/outcome-offer": OutcomeOffer,
    "casting/outcome-callback": OutcomeCallback,
    "casting/outcome-remembered": OutcomeRemembered,
    "casting/outcome-cold": OutcomeCold,
    "casting/declined": Declined,
  },
};
