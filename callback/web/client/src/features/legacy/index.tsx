// web-design/10-legacy.md — WHAT A RUN LEAVES BEHIND.
//
// Short document, high stakes: this is the screen a player remembers. Two things live here — the
// filmography, reachable at any point because in a game measured in decades "what have I actually
// done" gets asked often, and the obituary.
//
// The obituary is prose, not a stat dump. Bands and counts are the raw material; the screen's job
// is to make a life out of them. And it must not editorialize about whether the career was good —
// it reports, and a player who made ten flops and kept every friendship gets to read that as a
// triumph without the game arguing.
//
// 08 §3 — composition root: the ONE file in features/legacy/ that may call the generated api.
import type { VNode } from "preact";

import * as api from "../../api/session.generated";
import { FILMOGRAPHY, OBITUARY } from "../../copy/legacy";
import { personName } from "../../copy/names";
import { money } from "../../ui/bands";
import {
  Button,
  ButtonRow,
  InfoBox,
  ReadBlock,
  Screen,
  Speaks,
  Stack,
} from "../../ui/controls";
import { propStr, type Ctx, type Feature } from "../contract";
import { useAsync } from "../useAsync";
import {
  declinedHighlights,
  filmographyVm,
  franchiseThreads,
  obituaryVm,
  type CreditVm,
} from "./viewmodel";

/* ---- the filmography ----------------------------------------------------------------------------- */

function Credit(props: { credit: CreditVm }): VNode {
  const c = props.credit;
  return (
    <InfoBox>
      <div class="card-title">{FILMOGRAPHY.entry(c.genre)}</div>
      {c.franchiseId ? (
        <div class="card-sub">{FILMOGRAPHY.franchise(c.franchiseId, c.installmentNumber)}</div>
      ) : null}
      {c.billing ? <div class="card-sub">{FILMOGRAPHY.billing(c.billing)}</div> : null}
      <div class="card-sub">{FILMOGRAPHY.bands(c.criticBand, c.audienceBand, c.roiBand)}</div>
      <div class="card-meta">{FILMOGRAPHY.gross(money(c.grossMillions))}</div>
      {/* Series and animated work are marked as what they are (10 §Filmography). */}
      {c.directed ? <div class="card-meta">{FILMOGRAPHY.directed}</div> : null}
      {c.isSeries ? <div class="card-meta">{FILMOGRAPHY.series}</div> : null}
      {c.isAnimation ? <div class="card-meta">{FILMOGRAPHY.animation}</div> : null}
      {c.selfFinanced ? <div class="card-meta">{FILMOGRAPHY.selfFinanced}</div> : null}
    </InfoBox>
  );
}

function Filmography(_props: Record<string, unknown>, ctx: Ctx): VNode {
  const loaded = useAsync(async () => ({
    acted: await ctx.read(() => api.filmographyStatus()),
    directed: ctx.chrome.isDirecting ? await ctx.read(() => api.directedFilmographyStatus()) : [],
  }));
  if (loaded === null)
    return (
      <Screen eyebrow={FILMOGRAPHY.eyebrow} title={FILMOGRAPHY.title}>
        <Speaks>{FILMOGRAPHY.empty}</Speaks>
      </Screen>
    );
  const vm = filmographyVm(loaded.acted, loaded.directed);
  const threads = franchiseThreads([...vm.acted, ...vm.directed]);

  return (
    <Screen eyebrow={FILMOGRAPHY.eyebrow} title={FILMOGRAPHY.title}>
      {vm.isEmpty ? <Speaks>{FILMOGRAPHY.empty}</Speaks> : null}

      {/* Franchises threaded across installments first, because a run of numbered films is the
          most legible shape in a career and a flat list destroys it. */}
      {threads.map((t) => (
        <Stack key={t.franchiseId} tight>
          <p class="eyebrow">{t.franchiseId}</p>
          {t.credits.map((c) => (
            <Credit key={c.key} credit={c} />
          ))}
        </Stack>
      ))}

      {/* 10 §Filmography — "presented as a career, not a table". Acted credits carry a year now,
          so the whole career groups by decade rather than only the directing half, and the SHAPE
          is visible at a glance: the run of hits, the wilderness years, the late pivot. */}
      {vm.eras.map((era) => (
        <Stack key={era.from}>
          <p class="eyebrow">{FILMOGRAPHY.era(era.from, era.to)}</p>
          {era.credits.map((c) => (
            <Credit key={c.key} credit={c} />
          ))}
        </Stack>
      ))}

      <ButtonRow>
        {/* Once the run is over this screen renders bare — no nav bar, no home control — so
            back() is its ONLY exit, and back() does nothing when the stack is empty. Every route
            that reaches here today pushes first, but "the only way out depends on how you got in"
            is exactly the shape that becomes a dead end later. The obituary is where a finished
            run belongs, so fall back to it explicitly. */}
        <Button
          label={FILMOGRAPHY.continueLabel}
          onClick={() => {
            if (!ctx.back()) ctx.resetTo(ctx.chrome.isOver ? "legacy/obituary" : "year/hub");
          }}
        />
      </ButtonRow>
    </Screen>
  );
}

/* ---- the obituary ---------------------------------------------------------------------------------- */

function Obituary(props: Record<string, unknown>, ctx: Ctx): VNode {
  // 03 §5 / 10 — the shell injects the Origin's summary line here, because it is the one piece of
  // client state that deliberately outlives its own flow.
  const originLine = propStr(props, "originLine");
  const raw = useAsync(() => ctx.read(() => api.obituarySummary()));
  if (raw === null)
    return (
      <Screen eyebrow={OBITUARY.eyebrow} title={OBITUARY.title}>
        {originLine ? <ReadBlock line={originLine} /> : null}
      </Screen>
    );
  const vm = obituaryVm(raw);
  const declined = declinedHighlights(vm.declined);

  return (
    <Screen eyebrow={OBITUARY.eyebrow} title={OBITUARY.title}>
      <Speaks>{OBITUARY.credits(vm.credits)}</Speaks>

      {/* 10 — "the single most affecting piece of data the game produces", and it gets the most
          space. Not a list: a reckoning. Each line is a film that happened without you, reported
          without a word about whether passing was a mistake. */}
      <p class="eyebrow">{OBITUARY.declinedHeading}</p>
      {vm.declined.length === 0 ? (
        <Speaks>{OBITUARY.declinedNone}</Speaks>
      ) : (
        <Stack>
          {declined.shown.map((d) => (
            <Speaks key={`${d.genre}-${d.roiBand}-${d.criticBand}`}>
              {OBITUARY.declined(d.genre, d.roiBand, d.criticBand)}
            </Speaks>
          ))}
          {declined.remaining > 0 ? <Speaks>{OBITUARY.declinedMany(declined.remaining)}</Speaks> : null}
        </Stack>
      )}

      <p class="eyebrow">{OBITUARY.keptHeading}</p>
      <Speaks>{OBITUARY.kept(vm.kept)}</Speaks>
      <Speaks>{OBITUARY.lost(vm.lost)}</Speaks>

      <p class="eyebrow">{OBITUARY.collaboratorsHeading}</p>
      {vm.collaborators.length === 0 ? (
        <Speaks>{OBITUARY.collaboratorsNone}</Speaks>
      ) : (
        vm.collaborators.map((c) => (
          <Speaks key={c.id}>{OBITUARY.collaborator(personName(c.id), c.sharedProjects)}</Speaks>
        ))
      )}

      {/* The second most affecting field: the best work you did in a film nobody watched — which
          is the shoot's whole trade, made visible at last. */}
      <p class="eyebrow">{OBITUARY.hiddenHeading}</p>
      <Speaks>
        {vm.hiddenGenre ? OBITUARY.hidden(vm.hiddenGenre, vm.hiddenBand) : OBITUARY.hiddenNone}
      </Speaks>

      {/* 10 §Callback to the Origin — the Connection pillar across an entire run. It closes on the
          sentence from twenty-two, set against what happened, with no comment attached. */}
      <p class="eyebrow">{OBITUARY.originHeading}</p>
      {originLine ? <ReadBlock line={originLine} /> : <Speaks>{OBITUARY.originMissing}</Speaks>}

      <ButtonRow>
        <Button label={FILMOGRAPHY.title} onClick={() => ctx.go("legacy/filmography")} />
        <Button label={OBITUARY.restart} primary onClick={() => ctx.resetTo("origin/where")} />
      </ButtonRow>
    </Screen>
  );
}

export const legacy: Feature = {
  screens: {
    "legacy/obituary": Obituary,
    "legacy/filmography": Filmography,
  },
};
