// web-design/08-frontend-architecture.md §9 — the maintenance checklist, enforced by the build
// instead of by review.
//
// The old client was one ~2,900-line file where every screen could reach every other screen's
// helpers, fetching was interleaved with rendering, and copy was embedded in markup. That is why
// bugs like "the shared renderer drops fields in one call context" kept recurring. 08 answers it
// with rules — but a rule that only lives in a document decays the moment someone is in a hurry.
//
// So the architecture is a test. Each case below is one line of 08 §9's checklist, and each one
// fails loudly with the file that broke it.
//
// This is also where the client half of the engine/UI abstraction is held: `features/` may not
// import `api/` or `state/`, which is what keeps a screen a pure function of a view model rather
// than a thing that knows how the engine is reached.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

import { describe, expect, it } from "vitest";

const SRC = join(__dirname);

function walk(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      walk(full, out);
    } else if (/\.(ts|tsx)$/.test(entry)) {
      out.push(full);
    }
  }
  return out;
}

const ALL = walk(SRC);
const rel = (f: string) => relative(SRC, f).replace(/\\/g, "/");

const SOURCE = ALL.filter((f) => !f.endsWith(".test.ts") && !f.endsWith(".test.tsx"));
const GENERATED = (f: string) => rel(f).endsWith("session.generated.ts");
const FEATURES = SOURCE.filter((f) => rel(f).startsWith("features/"));
const UI = SOURCE.filter((f) => rel(f).startsWith("ui/"));

function read(f: string): string {
  return readFileSync(f, "utf-8");
}

/** Strip comments so a rule named in prose isn't mistaken for a violation of itself. */
function code(f: string): string {
  return read(f)
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/^\s*\/\/.*$/gm, "");
}

describe("08 §4.1 — one fetch site", () => {
  it("nothing but api/client.ts calls fetch", () => {
    const offenders = SOURCE.filter(
      (f) => rel(f) !== "api/client.ts" && /\bfetch\s*\(/.test(code(f)),
    ).map(rel);
    expect(offenders, "move the call into api/client.ts — it is the ONLY fetch site").toEqual([]);
  });
});

describe("08 §3 — dependency direction is downward only", () => {
  it("features/ never imports api/ directly", () => {
    // A screen that can reach the network is a screen that can't be rendered from a fixture, which
    // is the whole reason 17 §4 makes screens pure. Feature *entry points* receive data and call
    // injected actions instead.
    const offenders = FEATURES.filter((f) => {
      const src = code(f);
      // index.tsx is the feature's composition root: it is allowed to call generated api functions
      // and hand them to screens as actions. Screens and view models are not.
      if (/(^|\/)index\.tsx$/.test(rel(f))) return false;
      return /from\s+["'][^"']*\/api\//.test(src);
    }).map(rel);
    expect(offenders, "view models and screens take data as parameters; they do not fetch").toEqual([]);
  });

  it("features/ never imports state/", () => {
    const offenders = FEATURES.filter((f) => /from\s+["'][^"']*\/state\//.test(code(f))).map(rel);
    expect(
      offenders,
      "a screen receives what it needs through Ctx — reaching into state/ couples it to the shell",
    ).toEqual([]);
  });

  it("ui/ imports nothing from features/", () => {
    const offenders = UI.filter((f) => /from\s+["'][^"']*features\//.test(code(f))).map(rel);
    expect(offenders, "invert it — ui/ is the lower layer").toEqual([]);
  });

  it("no feature imports another feature", () => {
    const offenders: string[] = [];
    for (const f of FEATURES) {
      const owner = rel(f).split("/")[1];
      const imports = [...code(f).matchAll(/from\s+["']\.\.\/([a-z-]+)\//g)].map((m) => m[1]);
      for (const target of imports) {
        // "../contract" is the shared seam, not a feature; ../../ui and ../../copy are lower layers.
        if (target && target !== owner && FEATURES.some((o) => rel(o).startsWith(`features/${target}/`))) {
          offenders.push(`${rel(f)} -> features/${target}`);
        }
      }
    }
    expect(offenders, "a feature must be deletable in one `rm -r` (08 §9 item 10)").toEqual([]);
  });
});

describe("08 §4.5 — nothing unbounded, nothing that never returns", () => {
  it("no setInterval anywhere", () => {
    // The game is turn-based. If something needs to poll, it doesn't.
    const offenders = SOURCE.filter((f) => /\bsetInterval\s*\(/.test(code(f))).map(rel);
    expect(offenders).toEqual([]);
  });

  it("every addEventListener has a matching removeEventListener in the same file", () => {
    const offenders = SOURCE.filter((f) => {
      const src = code(f);
      const added = (src.match(/addEventListener\s*\(/g) ?? []).length;
      const removed = (src.match(/removeEventListener\s*\(/g) ?? []).length;
      return added > removed;
    }).map(rel);
    expect(offenders, "every listener added must be removed in a cleanup return").toEqual([]);
  });
});

describe("08 §5.2 / §2 — no silent `any` at the boundary", () => {
  it("no source file uses an explicit `any`", () => {
    // The generator emits z.unknown() where it cannot infer a shape precisely so that narrowing is
    // explicit and reviewed. An `any` is how that discipline gets quietly undone.
    const offenders = SOURCE.filter(
      (f) => !GENERATED(f) && /:\s*any\b|\bas\s+any\b/.test(code(f)),
    ).map(rel);
    expect(offenders, "narrow it explicitly with the as* helpers in features/contract.ts").toEqual([]);
  });
});

describe("08 §4.7 — no catch that swallows", () => {
  it("no empty catch blocks", () => {
    const offenders = SOURCE.filter((f) => /catch\s*(\([^)]*\))?\s*\{\s*\}/.test(code(f))).map(rel);
    expect(offenders, "every catch either handles or rethrows").toEqual([]);
  });
});

describe("16 — no gauges, bars, or meters", () => {
  it("no progress or meter elements", () => {
    // 16's "what must not happen" item 6. The escalation line exists precisely so the contrast
    // budget never becomes a progress bar; bands and sentences carry state instead.
    const offenders = SOURCE.filter((f) => /<progress|<meter[\s>]/.test(code(f))).map(rel);
    expect(offenders, "use a band or a sentence (01's read rule)").toEqual([]);
  });
});

describe("08 §5.3 — bands live in one place", () => {
  it("no feature branches on a band string to pick a tone", () => {
    // Two screens disagreeing about what "wary of you" looks like was a real class of drift, so
    // band -> tone lives in exactly one place.
    //
    // Scoped to features/ and ui/, NOT copy/: a copy module legitimately keys prose off a band
    // (that is what banded writing is), and the rule is about the tone mapping, not about which
    // files are allowed to say the words.
    const offenders = [...FEATURES, ...UI]
      .filter((f) => rel(f) !== "ui/bands.ts")
      .filter((f) => /["'](wary of you|burned|flooding the market|real heat)["']/.test(code(f)))
      .map(rel);
    expect(offenders, "call toneFor() from ui/bands.ts instead of matching the string here").toEqual([]);
  });
});

describe("the generated boundary", () => {
  it("session.generated.ts is never hand-edited", () => {
    const generated = SOURCE.find(GENERATED);
    expect(generated, "run `npm run gen`").toBeDefined();
    expect(read(generated!)).toContain("GENERATED BY callback/tools/gen_api_schemas.py — DO NOT EDIT");
  });

  it("every feature listed in the registry actually exists", () => {
    const registry = code(join(SRC, "features", "registry.ts"));
    // "./contract" is the shared seam, not a feature.
    const named = [...registry.matchAll(/from\s+["']\.\/([a-z-]+)["']/g)]
      .map((m) => m[1])
      .filter((n) => n !== "contract");
    expect(named.length).toBeGreaterThan(0);
    for (const name of named) {
      const has = FEATURES.some((f) => rel(f).startsWith(`features/${name}/`));
      expect(has, `features/${name}/ is registered but has no implementation`).toBe(true);
    }
  });
});

/* ---- the screen graph --------------------------------------------------------------------------
 * 17 Part 2's screen list only says which screens EXIST. What kept going wrong is the other half:
 * a screen declared and never navigated to, or a flow handed off to the wrong end of another
 * feature's chain. Both are invisible to the type checker — screen ids are strings, which is
 * exactly what lets a feature stay deletable — so the graph gets checked here instead.
 *
 * This caught the negotiation handing off to `project/franchise` (the LAST screen of the project
 * chain) instead of `project/prep`, which silently skipped prep, script notes, the director, the
 * whole shoot, the rating, the release and the aftermath. */
const SCREEN_ID = /"([a-z][a-z0-9-]*\/[a-z0-9-]+)"/g;

/** Where the shell itself can start a run (main.tsx), so these are reachable by definition. */
const ENTRY_POINTS = new Set(["origin/where", "year/hub", "legacy/obituary"]);

function screenGraph(): { declared: Set<string>; referenced: Set<string> } {
  const declared = new Set<string>();
  const referenced = new Set<string>();
  for (const file of SOURCE) {
    const src = code(file);
    let body = src;
    // A feature's `screens: { ... }` map DECLARES ids; every other id literal REFERENCES one.
    const at = src.indexOf("screens: {");
    if (at >= 0) {
      const rest = src.slice(at);
      const end = rest.indexOf("\n  },");
      const block = end < 0 ? rest : rest.slice(0, end);
      for (const m of block.matchAll(/"([a-z][a-z0-9-]*\/[a-z0-9-]+)":/g)) declared.add(m[1]!);
      body = src.slice(0, at) + (end < 0 ? "" : rest.slice(end));
    }
    for (const m of body.matchAll(SCREEN_ID)) referenced.add(m[1]!);
  }
  return { declared, referenced };
}

describe("17 Part 2 — the screen graph", () => {
  it("every screen is reachable", () => {
    const { declared, referenced } = screenGraph();
    expect(declared.size).toBeGreaterThan(0);
    const orphans = [...declared].filter((id) => !referenced.has(id) && !ENTRY_POINTS.has(id));
    expect(
      orphans.sort(),
      "declared but never navigated to — wire it up, or delete it if another screen already covers it",
    ).toEqual([]);
  });

  it("every navigation target is a screen that exists", () => {
    const { declared, referenced } = screenGraph();
    // Only ids whose prefix is a real feature — this rule is about the screen graph, not about
    // every string in the codebase that happens to contain a slash.
    const features = new Set([...declared].map((id) => id.split("/")[0]));
    const dangling = [...referenced].filter(
      (id) => features.has(id.split("/")[0]!) && !declared.has(id),
    );
    expect(dangling.sort(), "go()/replace()/resetTo() to a screen no feature declares").toEqual([]);
  });
});
