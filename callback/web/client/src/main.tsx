// web-design/08-frontend-architecture.md §3 — boot, route, mount. The shell, and the only place
// that wires the api/state layers to the feature screens.
//
// 17 §1.6 — boot checks /api/state first; the client never assumes a session exists, and a 409
// from any call at any time routes to the Origin.
import { render } from "preact";
import { useEffect, useState } from "preact/hooks";
import { signal } from "@preact/signals";

import { ApiError, isGameActive, newGame } from "./api/client";
import * as run from "./state/run";
import { current, go, originLine as originLineSignal, replaceScreen, resetTo, back, syncChrome } from "./state/chrome";
import type { Chrome, Ctx } from "./features/contract";
import { FEATURES } from "./features/registry";
import { Button, ButtonRow, Screen, Speaks } from "./ui/controls";
import { BottomNav, TopBar } from "./ui/shell";
import "./ui/tokens.css";

/** 08 §4.7 — a failure is a real screen, never a silent hang and never a swallowed catch. */
const failure = signal<ApiError | null>(null);

const SCREENS: Record<string, (props: Record<string, unknown>, ctx: Ctx) => ReturnType<typeof Screen>> = {};
for (const feature of FEATURES) Object.assign(SCREENS, feature.screens);

function chromeFrom(cache: run.RunCache | null): Chrome {
  return {
    age: cache?.age ?? 0,
    isOver: cache?.isOver ?? false,
    standing: cache?.standing ?? "",
    quartersActor: cache?.quartersActor ?? 0,
    quartersDirector: cache?.quartersDirector ?? 0,
    isDirecting: cache?.isDirecting ?? false,
    netWorthMillions: cache?.money.netWorthMillions ?? 0,
    lifestyleFloorMillions: cache?.money.lifestyleFloorMillions ?? 0,
    agentTier: cache?.leverage.agentTier ?? "",
    fatigueBand: cache?.applications.fatigueBand ?? "",
    topGenres: cache?.persona.topGenres ?? [],
    topArchetypes: cache?.persona.topArchetypes ?? [],
    legibilityBand: cache?.persona.legibilityBand ?? "",
  };
}

function App() {
  const [, forceRender] = useState(0);
  const bump = () => forceRender((n) => n + 1);
  const screen = current.value;
  const busy = run.mutating.value;

  useEffect(() => {
    void (async () => {
      const active = await isGameActive();
      if (!active) {
        resetTo("origin/where");
        return;
      }
      try {
        await run.hydrate();
        syncChrome();
        resetTo("year/hub");
      } catch (err) {
        handle(err);
      }
    })();
  }, []);

  function handle(err: unknown): void {
    if (err instanceof ApiError) {
      // 08 §4.7 — 409 no active game routes to Origin; everything else is a real screen.
      if (err.failure.kind === "no_game") {
        resetTo("origin/where");
        return;
      }
      failure.value = err;
      return;
    }
    throw err; // never swallow something we don't recognise
  }

  const ctx: Ctx = {
    chrome: chromeFrom(run.peek()),
    go: (id, props) => { go(id, props); bump(); },
    replace: (id, props) => { replaceScreen(id, props); bump(); },
    resetTo: (id, props) => { resetTo(id, props); bump(); },
    back: () => { const ok = back(); bump(); return ok; },
    busy,
    revision: run.revision.value,
    setOriginLine: (line: string) => { originLineSignal.value = line; },
    async act(fn) {
      try {
        const out = await run.act(fn);
        syncChrome();
        bump();
        return out;
      } catch (err) {
        handle(err);
        throw err;
      }
    },
    async read(fn) {
      try {
        return await run.read(fn);
      } catch (err) {
        handle(err);
        throw err;
      }
    },
  };

  if (failure.value) return <FailureScreen error={failure.value} onRetry={() => { failure.value = null; bump(); }} />;
  if (screen.id === "boot") return <BootScreen />;

  // 10 — a finished run has exactly one destination. Checked here rather than in every screen that
  // could be the last one, so no path can end a career and leave the player on a live hub.
  //
  // The Origin is the other exception, and leaving it out made the obituary a dead end: the run
  // cache still reads isOver until the new game hydrates, so "Start again" routed to origin/where
  // and this guard bounced it back before that screen could mount and call newGame(). A finished
  // career could only be escaped by reloading the page. A finished run has two legitimate
  // destinations — look back at it, or start another.
  if (ctx.chrome.isOver && !screen.id.startsWith("legacy/") && !screen.id.startsWith("origin/")) {
    resetTo("legacy/obituary");
  }

  const view = SCREENS[screen.id];
  if (!view) return <MissingScreen id={screen.id} onHome={() => ctx.resetTo("year/hub")} />;

  // 03 §5 / 10 — the Origin's understated line, carried to the obituary decades later. It lives in
  // a chrome signal because it has to outlive its own flow; it is injected as a prop here because
  // features/ may not import state/ (08 §3).
  const props =
    screen.id === "legacy/obituary"
      ? { ...(screen.props ?? {}), originLine: originLineSignal.value }
      : (screen.props ?? {});

  // The shell's chrome is the LIVE run's chrome: who you are, how much of the year is left, and
  // the tabs for spending it. Neither end of a run has any of that. The Origin has no year yet,
  // and 10's obituary is a career that is over — a quarters readout and a Rolodex tab on top of it
  // say the game is still going, which is the one thing that screen must not say.
  // …and the filmography is BOTH: live chrome is right when it is reached from the Films tab
  // mid-run, and wrong once the run is over, so the condition is the run's state, not the id.
  const bare =
    screen.id.startsWith("origin/") || (ctx.chrome.isOver && screen.id.startsWith("legacy/"));
  return (
    <>
      {bare ? null : <TopBar onHome={() => ctx.resetTo("year/hub")} />}
      {/* Screens are functions, not components (contract.ts) — so calling `view(props, ctx)` here
          inline would run every screen's hooks against App's OWN hook list, in call order. Two
          screens with different hook counts then share slots, and one screen's cached fetch shows
          up on the next one (the Origin's background options rendering under "What do you actually
          want?"). Hosting the call in a keyed component gives each screen id its own hook list and
          remounts it on navigation, which is what a screen stack means. */}
      <ScreenHost key={screen.id} view={view} props={props} ctx={ctx} />
      {bare ? null : <BottomNav activeId={screen.id} onOpen={(id) => ctx.go(id)} />}
    </>
  );
}

/** The one place a screen function becomes a component. See the note at its call site. */
function ScreenHost(props: {
  view: (p: Record<string, unknown>, ctx: Ctx) => ReturnType<typeof Screen>;
  props: Record<string, unknown>;
  ctx: Ctx;
}) {
  return props.view(props.props, props.ctx);
}

function BootScreen() {
  // 16 — no spinner longer than a beat. The wait is a sentence, not a spinner.
  return (
    <Screen>
      <Speaks>The lights come up.</Speaks>
    </Screen>
  );
}

function FailureScreen(props: { error: ApiError; onRetry: () => void }) {
  const f = props.error.failure;
  const isBug = f.kind === "bad_call" || f.kind === "bad_shape";
  return (
    <Screen eyebrow={isBug ? "Something is wrong" : "No answer"} title={isBug ? "That's a bug." : "The server isn't answering."}>
      {/* 08 §4.7 — a 400 from a bad call IS a bug, and it should look like one: the method name is
          developer-visible on purpose rather than dressed up as an in-fiction message. */}
      <Speaks>
        {isBug
          ? props.error.message
          : "Nothing has been lost — the run is exactly where you left it."}
      </Speaks>
      <ButtonRow>
        <Button label="Try again" primary onClick={props.onRetry} />
        <Button
          label="Start over"
          onClick={async () => {
            await newGame();
            run.invalidate();
            resetTo("origin/where");
            props.onRetry();
          }}
        />
      </ButtonRow>
    </Screen>
  );
}

function MissingScreen(props: { id: string; onHome: () => void }) {
  return (
    <Screen eyebrow="Not built yet" title={props.id}>
      <Speaks>This screen has no implementation registered.</Speaks>
      <ButtonRow>
        <Button label="Back to the hub" primary onClick={props.onHome} />
      </ButtonRow>
    </Screen>
  );
}

const root = document.getElementById("app");
if (root) render(<App />, root);
