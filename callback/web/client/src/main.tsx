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
import { current, go, replaceScreen, resetTo, back, syncChrome } from "./state/chrome";
import type { Chrome, Ctx } from "./features/contract";
import { FEATURES } from "./features/registry";
import { Button, ButtonRow, Screen, Speaks, Stack } from "./ui/controls";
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

  const view = SCREENS[screen.id];
  if (!view) return <MissingScreen id={screen.id} onHome={() => ctx.resetTo("year/hub")} />;

  const inOrigin = screen.id.startsWith("origin/");
  return (
    <>
      {inOrigin ? null : <TopBar onHome={() => ctx.resetTo("year/hub")} />}
      {view(screen.props ?? {}, ctx)}
      {inOrigin ? null : <BottomNav activeId={screen.id} onOpen={(id) => ctx.go(id)} />}
    </>
  );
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
