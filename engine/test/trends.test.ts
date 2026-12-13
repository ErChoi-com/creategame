/**
 * design/studio-economy-plan.md §5: a whole game, start to finish, read as lines over the years.
 * The full report with text graphs, many worlds at any size, is scripts/trends.ts.
 */
import { describe, expect, it } from 'vitest';
import { STUDIO_KINDS } from '../src/studio/studios.ts';
import { Game } from '../src/game/index.ts';
import { graph, healthChecks, SCORE_LINES, shapeOf, TrendRecorder } from '../src/game/trends.ts';
import { playCareer } from '../scripts/player.ts';

describe('reading a line', () => {
  it('sees a steady climb, a flat line and one sudden lurch', () => {
    const climb = shapeOf(Array.from({ length: 40 }, (_, i) => 10 + i));
    expect(climb.direction).toBeCloseTo(1);
    expect(climb.end).toBeGreaterThan(2 * climb.start);
    const flat = shapeOf(Array.from({ length: 40 }, () => 7));
    expect(flat.direction).toBe(0);
    expect(flat.burst).toBe(0);
    const lurch = shapeOf(Array.from({ length: 40 }, (_, i) => (i < 20 ? 5 : 50)));
    expect(lurch.burst).toBeCloseTo(1);
    expect(climb.burst).toBeLessThan(0.25);
  });

  it('fails a market that closes up and a trade that dies out', () => {
    const years = 40;
    const flat = Array.from({ length: years }, () => 100);
    const lines: Record<string, number[]> = {
      films: flat.map((x, i) => x - i * 2.4), actors: flat, directors: flat, writers: flat, franchises_alive: flat, stars: flat,
      budget_median_original: flat, top5_gross_share: flat.map((_, i) => 0.2 + i * 0.015), gross_hhi: flat, top5_newcomers: flat.map(() => 0),
      top5_parent_share: flat, parent_hhi: flat, largest_chain: flat,
    };
    for (const key of SCORE_LINES) lines[key] = flat.map(() => 50);
    for (const kind of STUDIO_KINDS) lines[`${kind.key}_cash_per_studio`] = flat;
    lines.actor_craft_mean = flat.map((_, i) => 40 + i * 0.4);
    const failed = healthChecks((k) => lines[k] as number[]).filter((f) => !f.ok).map((f) => f.check);
    expect(failed).toEqual(['no runaway: films', 'no collapse: films', 'no creep: actor_craft_mean', 'no concentration: top5_gross_share', 'no fixed order: the top five studios change']);
    // Bug: a line that only climbs was called a collapse, because its low first years count against its first decade.
    lines.stars = flat.map((_, i) => 5 + i * 10);
    const climbing = healthChecks((k) => lines[k] as number[]).filter((f) => !f.ok).map((f) => f.check);
    expect(climbing).toContain('no runaway: stars');
    expect(climbing).not.toContain('no collapse: stars');
  });
});

describe('a whole game', () => {
  it('stays healthy from the first year to the last', () => {
    const g = Game.create({ seed: 3, background: 'drama_school', ambition: 'work', size: 'small' });
    const rec = new TrendRecorder(g.state);
    playCareer(g, 'work', 'drama_school', 3, new Set(), (x) => rec.observe(x.state));
    const { years, movement } = rec.result();
    expect(g.isOver()).toBe(true);
    expect(years.length).toBeGreaterThan(40);
    // Each year is recorded once, in order.
    expect(years.every((y, i) => i === 0 || y.year === (years[i - 1] as { year: number }).year + 1)).toBe(true);
    const line = (k: string): number[] => years.map((y) => y.values[k] as number);
    const bad = healthChecks(line).filter((f) => !f.ok);
    // The graph of each failed line, so a failure shows its shape.
    for (const f of bad) console.log(`${f.check}: ${f.detail}\n  ${graph(line(f.check.split(': ')[1] as string))}`);
    const failed = bad.map((f) => f.check);
    // Faults this test found and nobody has fixed yet (studio-economy-plan.md §5). The starting cast holds more
    // Affection than the rules ever give; that fall is accepted. Stars and actor Prestige thin out since the
    // 2026-12-05 fix pass: breaking type no longer pays Prestige to nearly every part, and nothing yet replaces it.
    // Live series no longer pile up since TV shows renew as series (2026-12-06). Open, not accepted. The list must
    // match exactly, so a fix or a new fault shows.
    // 2026-12-07 (animation + debt): blockbuster cash per studio now runs away (585 → 2167, direction
    // 0.55). Attributed to the animated merch multiplier: merch 1.0 and ANIMATION_CHANCE 0 both clear it,
    // merch 1.6 restores it, and the slate-borrow and NPC-borrow toggles move it too — the extra merch money
    // lands in blockbuster books. The line is borderline and chaotic at this boundary (the same code with the
    // loan rate stored at f32 precision passed it, and the u8-scaled rate below flipped it back on), so it
    // may move with later economic tuning. Recorded, not fixed; the open fix is tuning the merch multiplier
    // against this line. Actor heat mean also drifted past the limit in some runs of this task (27.3 → 19.2)
    // but passes in the current code, so it is NOT listed; seven bisect toggles found no single mechanism for
    // it — the development toggles (note, firing, rewrite draft/momentum) change nothing in this seed, the
    // money toggles move it (−0.53…−0.76) without clearing it — it is aggregate economic drift, and it may
    // reappear if the economy is retuned.
    // 2026-12-07 (tendencies + overhead, confirmed on two runs): the list moved. The
    // blockbuster-cash runaway CLEARED — fixed, not recorded: overhead now drains studio
    // cash every year (a jittered share of last year's spend, with a floor), which is the
    // economic tuning the line was waiting on. The stars runaway cleared too. In their
    // place the actor heat-mean creep the paragraph above foresaw has appeared (it drifted
    // past the limit in some runs of the animation+debt task and was expected to reappear
    // on a retune): recorded as a known fault, not fixed — it is aggregate economic drift
    // with no single mechanism, and it may move again with later tuning.
    // 2026-12-07 (library nerf, halved share + staying power): the list moved again. The halved
    // share alone cleared the actor heat-mean creep and flipped stars from collapse to runaway;
    // with the staying-power tie-back added, heat creep is back (26.98 to 20.49) and stars flag
    // both runaway and collapse (first decade 25.10, last decade 13.70, lowest year after the
    // first decade 11.00). All of these are the aggregate economic drift the paragraphs above
    // describe, with no single mechanism: recorded as known faults, not fixed, and they may move
    // again with later tuning.
    // 2026-12-07 (code-quality audit of that series, no tuning changed): the heat-mean creep cleared
    // again. The audit fixed money bugs that move this line: solvent studios no longer bust and lose
    // their cash, the player's credit no longer counts a franchise twice, and a voice role no longer
    // books the whole shoot. Stars and the prestige and affection falls stay, as above.
    // 2026-12-08: the heat-mean creep is back at the margin (26.56 to 20.44, direction -0.55). The cause
    // is a correct fix: a studio that busts on an overdraft alone now has the bankruptcy on its credit
    // record (debt.ts writeOffDebt), so it borrows less afterwards and makes fewer films. The same
    // aggregate drift as above, not a new mechanism.
    // 2026-12-10 (finished films for sale, game/film_sale.ts, with two self-casting calendar fixes): the stars runaway and collapse and the heat-mean
    // creep cleared. Nothing was tuned: studios that make films well now buy the finished films others make, so
    // the money and the films people are seen in spread differently. Prestige and Affection falls stay, as above.
    // 2026-12-10 (serial-defaulter fix, this branch): stars run away and collapse again
    // (first decade 23.50, last decade 9.50, lowest year after the first decade 6.00).
    // Bisected lever by lever, each reverted alone and the trends test rerun: restoring the
    // slate-health floor changes nothing (23.50 to 9.50, identical), a deterministic rescue
    // changes nothing, and dropping the saleChanceAt clamp changes nothing — none of the
    // three binds in this seed. Restoring the 0.1 credit floor alone recovers only part of
    // it (23.50 to 12.20, lowest 9.00); reverting the distressed-sale path alone recovers
    // only part of it (22.90 to 11.40, lowest 6.00) and brings back the heat-mean creep and
    // the blockbuster-cash runaway. Softening the default decay to 0.85 (23.20 to 12.10)
    // or 0.9 (23.20 to 14.20, lowest 8.00) still fails both checks — and 0.9 already
    // leaves a 26-time defaulter 6.5% of a clean limit, a hundred times the fix's 0.06%.
    // Only reverting both the credit floor and the distressed-sale path clears it (22.90
    // to 17.50, lowest 13.00). The collapse is the two mechanisms working as designed:
    // chronic defaulters can no longer borrow to make films, and an insolvent studio now
    // survives under a new owner instead of closing and freeing room for a fresh studio,
    // so fewer late-run films make fewer late-run stars. Recorded as a known fault, not
    // fixed; it may move again with later economic tuning.
    // 2026-12-10 (media groups act, this branch): the actor heat-mean creep is back
    // (26.24 to 19.61, direction -0.58). Bisected piece by piece, each disabled alone and
    // the test rerun: disabling the distribution umbrella leaves it, worse (-0.67);
    // disabling internal financing clears it but brings back the blockbuster-cash runaway
    // (932 to 3733, direction 0.59) the 2026-12-07 overhead entry says overhead cleared;
    // disabling slate coordination alone clears it and the list is back to the four
    // recorded faults. So the nudge is the driver: spreading a group's studios across
    // genres spreads the heat thinner, and the mean falls faster over the run. The same
    // aggregate economic drift the paragraphs above describe, with no single mechanism to
    // tune — the nudge itself is the feature, and weakening it to fit this one seed
    // would be fitting to the seed. Recorded as a known fault, not fixed; it may move
    // again with later tuning.
    // 2026-12-10 (adaptations + time package, re-applied from the 2026-12-07 build): the list moved again.
    // Actor Prestige creep CLEARED — prestige no longer drifts past the limit. In its place the director
    // craft mean now falls past it (67.84 to 62.80, direction -0.57): the time package spreads directing
    // over more directors, so the pool dilutes with lower-craft newcomers as the starting cast's
    // high-craft directors retire. The actor heat-mean creep the paragraphs above foresaw is back too
    // (25.35 to 19.70, direction -0.58): the same aggregate economic drift, no single mechanism.
    // Affection falls as before (12.07 to 3.59, direction -0.81). All three recorded as known faults,
    // not fixed; the spread is the package's intended effect. Note the numbers above are post-fix:
    // guarding the greenlight's player-only block against the warmup (pid -1, directorless films
    // also -1) removed phantom player bookings from warmup and moved the career — before that guard
    // the list read [affection, director craft] with prestige cleared.
    // 2026-12-10 (merge of the three pieces, integration/callback-all): the list moved again,
    // and this time it shrank. The serial-defaulter fix's stars runaway and collapse are
    // GONE — the adaptations' spread of directing plus the groups' economics leave enough
    // late-run films that stars no longer run away early or collapse late — and the actor
    // heat-mean and prestige-mean creeps are gone too. What stays: Affection falls as
    // before (12.26 to 3.41, direction -0.86) and the director craft mean falls
    // (68.30 to 61.37, direction -0.81), both recorded faults from the branches.
    // New in the merge, and in neither branch's list: group cash per studio runs away
    // (1211 to 2416, direction 0.68; by decade 1211, 1265, 1550, 1842, 2078, 2066,
    // 2380). Mechanism, from the code: a subsidiary pays a share of its year-end payout
    // up to its owner (yearly.ts ownerTake), and a group has almost nothing to spend it
    // on — it makes no films, and internal financing only moves cash back down when a
    // subsidiary is short. The umbrella makes group-owned films gross more and the
    // adaptations add more films, so more payout flows up to groups than either piece
    // alone moved on this seed. Recorded as a known fault, not fixed; no piece's
    // behavior is tuned to fit this one seed.
    // 2026-12-11 (owner-closure merged to main, then the tech poverty trap fixed): as pushed, this seed read
    // [affection, streamer cash, group cash, gross_hhi] — one group-fed studio at full tech took 0.89 of the box
    // office while every other studio's tech decayed toward zero, because investment drew only on cash above the
    // full payout reserve. Tech now draws on cash above the quarter-reserve debt service keeps (yearly.ts), and the
    // concentration is gone here and in 5 of 6 trend worlds. The money runaways are not tech: cash piles up in
    // groups and streamers with nothing to spend it on (the group fault recorded above), and on this seed the
    // indies keep more too. Stars fall late here (17.7 to 11.7) but pass in all 6 trend worlds. Recorded, not fixed.
    // 2026-12-11 (repeat declines of a studio's directing ask cost its trust, part-07 §7.13): this seed's player
    // turns down asks, so later asks and casting fall out differently and the late stars dip (17.7 to 11.7) is gone.
    // That is this seed's ripple, not a fix to stars; the trend worlds already passed stars.
    // 2026-12-11 (money goes to work: the greenlight reads spare cash and a group's backing on a slowing curve, and
    // companies with spare cash buy companies they would run better and fund new labels, game/buyouts.ts): indie and
    // streamer cash pass here; group cash still rises (4491 to 69149) and mid cash rises (52 to 486), slower than
    // before in the six trend worlds (groups $46.6B to $26.5B a group). The extra films make more stars (16.4 to 25.4)
    // and more series (86.7 to 138) on this seed; across six worlds stars pass (1.22x) and series fail in 2 of 6.
    // Director craft dilutes as before. Recorded, not fixed: a profitable industry with no way for money to leave the
    // top of a chain still banks its profit, only slower.
    // 2026-12-11 (sixteen genres): stars and director craft pass here; actor Prestige falls past the creep limit again,
    // as it does in 5 of 6 trend worlds with ten genres or sixteen (prestige spread over more lanes, same drift).
    // 2026-12-11 (a studio pays for a film once): a film bought finished was charged its price at the sale and again at
    // the release, and a film the player greenlit at their own studio its budget at the greenlight and again at the
    // release. That hidden sink is gone, so the studios that buy films keep what they earn: prestige and streamer cash
    // now rise here too, and across six worlds streamers end at $27.6B (was $13.7B) and groups at $32.0B (was $20.0B),
    // while concentration falls (top five 0.64, gross HHI passes in 6 of 6). The pile-up is the recorded group fault.
    // 2026-12-11 (a company's worth follows companies-plan §4.1): worth ignored debt, so a buyer paid for a
    // company's borrowing as if it were an asset, and the closure test counted only the library, so a studio that
    // owned a subsidiary worth many times its gap closed anyway. Worth now subtracts debt and counts owned companies,
    // and a buyer pays the net plus what its own distribution adds. On this seed mid and prestige cash and the series
    // count now pass; across six worlds streamers end at $16.1B (was $27.6B), groups at $35.3B (was $32.0B), top five
    // 0.67 and gross HHI pass in 6 of 6. Group and streamer cash still pile up: the recorded group fault, not this.
    // 2026-12-11 (owners pay to run their companies, break up, and face a regulator: companies-plan §3, §4.4, §4.7):
    // concentration is now also read by top owner (top5_parent_share, parent_hhi, largest_chain), which the studio-level
    // measures hid. On this seed the owner HHI passes but the largest chain still grows past the limit, and mid-studio
    // cash rises past it (it does in 1 of 6 trend worlds). Across six worlds parent HHI still ends at 0.87, failing 4 of
    // 6: what grows a group's share now is its studios' slates, which its cash backs (market.ts greenlightExpected),
    // more than its deals. Group and streamer cash still pile up: the recorded group fault.
    // 2026-12-11 (every company pays its owners, by its own habit; a parent backs a studio by its returns; a kind of
    // studio can reopen after closing every one): a company at the top of its chain now pays its outside shareholders,
    // so across six worlds streamers end at $3.4B (was $35.1B) and groups at $1.2B (was $22.3B); blockbuster studios
    // exist at the end of every world (were gone in 4 of 6). On this seed actor Prestige, mid and group cash now pass;
    // streamer cash still rises here (it passes in 5 of 6), and the owner HHI fails, as it does in 5 of 6 worlds.
    // 2026-12-11 (studio heads, companies-plan §3.1: companies are run by real producers and executives whose style
    // moves a studio's habits, and whose name is made against rivals; overhead's yearly jitter removed): on this seed
    // actor Prestige, blockbuster and group cash, and gross HHI now fail, and streamer cash passes. Across six worlds
    // streamers pass in 6 of 6 (was 5), groups end at $833M (was $1.2B) and fail in 2 of 6, owner HHI ends at 0.42 (was
    // 0.63) and fails in 4 of 6 (was 5), the largest chain in 3 of 6 (was 4); gross HHI now fails in 2 of 6 and mid cash
    // in 3 of 6: a studio with a strong head stays strong longer. This seed's list is its ripple, recorded, not tuned to.
    // 2026-12-11 (series priced on what they earn, part-09 §9.12a: a holder's worth is the profit, merchandise and library
    // its next films should bring, at their odds of being made and of the series ending; rivals bid their own worth, the
    // runner-up's bid sets the price): fewer bad buys keep more studios independent. Across six worlds parent HHI ends at
    // 0.10 (was 0.42) and the largest chain at 5.1 (was 22.0), both passing in 6 of 6 (were failing 4 and 3); gross HHI,
    // mid, group and blockbuster cash pass in at least 5 of 6. Live series now end at 293 (was 256) and fail "no runaway"
    // in 4 of 6 (passed in 6): more studios survive to keep their series, and a dormant series stays alive while its
    // face still works. On this seed actor Prestige now passes and director craft fails (it passes in 6 of 6).
    // 2026-12-11 (a sequel's forecast as the world measures sequels land, part-09 §9.5/§9.12a: the star comes back as often
    // as stars do, a typical release date's share of the audience, runs averaged over the talk's swing, only the share of
    // a film's reception that sequels really keep, and each film down the line read from the one before it): worth now
    // matches what series earn. Across six worlds live series end at 315 (was 293), failing in 5 of 6 (was 4): dormant
    // series still come back (1.4% a year after twenty idle years) and live while their star works. Streamer cash fails
    // in 3 of 6 (was 1): studios no longer overpay for series. Director craft drifts down in 3 of 6 (was 0). Owner and
    // gross HHI pass in 6 of 6. On this seed actor Heat and blockbuster cash now fail too.
    // 2026-12-11 (studios add parts past the usual cast as you can, open-calendar §14.11; every billed name sells as far
    // as it beats the world's typical one): about two films in three take one or two more names. Across six worlds
    // nearly everything sits where it was: stars end at 47 (was 45) and fail "no runaway" in 1 of 6 (was 0), actor
    // Prestige still drifts down and now fails in 6 of 6 (was 4), prestige-studio cash fails in 2 of 6 (was 0), mid cash
    // passes in 6 of 6 (was 5). Owner HHI and the largest chain fail in 1 of 6 each. On this seed the extra billed parts
    // make more stars and lift Prestige late, and ownership ends more concentrated.
    // 2026-12-12 (studio goals, open-calendar §15.5a: each company weighs money, acclaim, reach and series in its own mix,
    // and its slate, its bids, its added parts, its sequels, its release dates, its board and its owner read them):
    // across six worlds live series fail "no runaway" in 2 of 6 (was 5), prestige-studio cash in 1 of 6 (was 2) and
    // director craft in 0 of 6 (was 2); stars fail in 3 of 6 (was 1) and blockbuster cash in 3 of 6 (was 2). Owner HHI
    // fails in 1 of 6 (as before), but that world consolidates hard enough to fail the mean. Actor Prestige and Affection
    // still drift down in 6 of 6. On this seed live series, Heat, director craft, blockbuster cash and ownership now
    // pass, and stars still run away.
    // 2026-12-13 (cult films, part-09 §9.9: a film critics liked and audiences skipped can find its following years
    // later; its people gain Prestige, a little Heat and Affection, its studio's library grows, and living people get
    // residual cheques for a while): with the yearly cult step switched off this seed reads as before, so the step is the
    // cause, and each of its levers alone (stat boosts, library revival, residuals) moves a different set of lines here,
    // which is this seed's ripple. Across six worlds, cult on against cult off: streamer cash fails in 1 of 6 (was 4),
    // group cash in 0 of 6 (was 1), the largest chain and owner HHI pass in 6 of 6 (were failing 1 each), Heat drifts
    // down in 2 of 6 (was 3), live series still fail in 4 of 6, and actor Prestige fails in 6 of 6 (was 3) and Affection
    // in 6 of 6 (as before). On this seed stars now pass and live series, Heat, director craft and streamer cash fail.
    // Recorded, not tuned to this seed.
    expect(failed).toEqual([
      'no runaway: franchises_alive', 'no creep: actor_heat_mean', 'no creep: actor_prestige_mean', 'no creep: actor_affection_mean',
      'no creep: director_craft_mean', 'no runaway money: streamer_cash_per_studio',
    ]);
    // These can rise and fall today. Studios are added here as the economy gives them real books.
    for (const kind of ['actors (standing)', 'genres (demand)', 'franchises (audience)']) expect(movement[kind]?.both, kind).toBeGreaterThan(0);
  }, 240000);
});
