# Callback engine

The TypeScript engine. What is stored and why: [`DESIGN.md`](DESIGN.md). Commands: the root [`README.md`](../README.md).

## Code-quality ratchet

`quality_baseline.json` holds a ceiling for every (file, rule) count. A change may lower a count, never raise one; a
file the baseline has never seen has a ceiling of zero. Checks report and never edit code. CI runs it after the typecheck.

```bash
npm run quality                               # check against the baseline
npm run quality -- --report                   # every finding as file:line, not only what rose
npm run quality -- --update                   # lower ceilings to today's counts (never raises one)
npm run quality -- --update --allow-increase  # also raise ceilings; say why in the commit
```

Exit `0` nothing rose, `1` a count rose (printed as `ROSE file rule was -> now`), `2` a checker could not run (its
family is skipped, never reported clean, and `--update` leaves its entries alone).

| Family | Rules | Measures |
|---|---|---|
| hygiene | `hygiene.mojibake`, `hygiene.bom`, `hygiene.eol`, `hygiene.invisible` * | mojibake, a byte-order mark, mixed line endings in the committed copy, invisible or bidi control characters |
| invariants | `invariants.random`, `invariants.clock`, `invariants.console` * | `Math.random`, clock reads or `console` in `src/`: randomness goes through the passed `Rng` |
| layering | `layering.up`, `layering.node` * | an import up or across a rank (`tools/dependency_graph.ts`), Node APIs in `src/` |
| names | `names.path` * | a home-folder path (`C:\Users\...`, `/home/...`) or a `../sim-*.ts` scratch import |
| dead | `dead.orphan` | public capabilities nothing calls (`tools/audit_orphans.ts`) |
| design | `design.file-length`, `design.function-length`, `design.exports`, `design.complexity`, `design.params`, `design.module-state` | files over 800 lines (+1 per 400 more), functions over 80 lines, exports past 25, complexity over 15, more than 8 parameters, module-level mutable state in `src/` |

\* zero tolerance: the count can fall but never rises, even with `--allow-increase`. Every rule, waivers and moved code: `docs/CODING_STANDARDS.md`. Tests: `npm run properties`, `npm run mutate`, and `npm run handoff` before handing a change back.
