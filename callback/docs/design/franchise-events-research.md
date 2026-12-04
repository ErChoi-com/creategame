# Franchise events: research, gaps and balancing mechanics

*Status: research and proposals, 2026-11-26. Nothing here is built. Related: part-09 §9.4–§9.12a, part-06 §6.4–§6.5, open-calendar §12.3.*

## 1. Summary

- Real franchises can fail at any film. In the game they almost cannot.
- The cause is the **opening**. The game computes it from budget, star power, genre demand and marketing. It has no luck draw and does not read the previous film (`resolveReception` in `actor/reception.ts`).
- The studio's pre-release estimate also uses the same random draws as the real result (`game/production.ts`, about line 228). The studio cannot be wrong.
- No rule makes a long series wear out. Part-09's fading glow and fatigue were never built.
- Proposed fix: five changes to shared rules. None is a penalty on franchises.

## 2. The game today

Test world: seed 11, one small world, 10,502 released films. It was built with uncommitted local edits that change no franchise rule. One world is not "typical". Treat every number as a description of this world.

**Nothing flops completely.** The lowest gross is 1.02 times budget.

**A rough floor check.** Take a $200M film with star power 0, genre demand 15 and the weakest marketing factor (0.82). The opening is about 0.68 times budget. The lowest legs are 1.15, so the gross is at least about 0.78 times budget. The test world never gets that low. Genre demand can fall to 10, which lowers the floor only a little.

**Sequels against other films of similar budget.** "Lost money" means return on investment under 1.

| Budget ($M) | Group | Films | Script | Quality | Audience | Gross ÷ budget | Lost money |
|---|---|---|---|---|---|---|---|
| 20–50 | Sequel | 1,642 | 53.0 | 57.8 | 55.5 | 4.15 | 23.4% |
| 20–50 | Other | 1,688 | 58.7 | 58.3 | 52.6 | 3.05 | 34.5% |
| 50–100 | Sequel | 1,241 | 54.4 | 59.1 | 56.6 | 4.17 | 24.8% |
| 50–100 | Other | 893 | 58.4 | 58.9 | 53.5 | 3.16 | 36.4% |
| 100–200 | Sequel | 93 | 53.1 | 60.2 | 60.1 | 5.30 | 12.9% |
| 100–200 | Other | 354 | 57.0 | 59.2 | 51.9 | 2.44 | 50.0% |
| 200+ | Sequel | 32 | 53.0 | 59.7 | 59.4 | 3.84 | 3.1% |
| 200+ | Other | 142 | 55.5 | 59.3 | 54.7 | 3.03 | 32.4% |

Sequels have worse scripts and about the same quality. They still score higher with audiences and lose money less often. The reception formula has no franchise input and no franchise bonus. The edge must come through its other inputs. Star power and genre demand raise both the opening and the audience score, and quality does not touch the opening. I did not measure how much each one gives.

The table leaves out first films on purpose. A film becomes film 1 only after it is already a hit (`franchiseChance` reads audience and return). Its low loss rate is a label added after success.

Later films in a series also look stronger. Do not read that as "franchises get stronger". `sequelChance` reads audience, so weak series stop and strong ones continue. The supported finding is narrower: **no rule wears a long series out.** `staleness` reads only the lead actor's own run of similar roles.

**Other behaviour**

- Compared with the previous film, 56.6% of 3,008 sequels return less per budget dollar. 14.1% return under half as much. So sequels can drop. They rarely lose badly (3 have a return under 0.5).
- A sequel's budget is a random draw from the studio's range, plus 8% per earlier film (`game/market.ts:502`). The last film's results do not affect it.
- `sequelChance` ignores money. It is zero after six idle years, a hard wall (`genre/franchise.ts`).
- A series ends only when the audience score is under 40 at three or more films.
- 477 of 748 living franchises have been idle for more than six years.
- A dead or retired franchise lead is skipped with no event.
- Holdouts happen only to the player (`game/beats.ts:135`).
- **Franchises bounce between studios.** There were 16,232 sales, and 4,740 went straight back. At least 7,483 were of franchises idle over six years. Any rival with a matching film type and enough cash meets the price (`game/franchise_sale.ts`). The only brake is the seller's chance to refuse.

## 3. What happens to real franchises

**Source grades.** *Data*: a measured sample. *Report*: news about specific events. *List*: shows that something happened, but supplies no numbers.

**In game.** *Built*: in the TypeScript engine. *Designed*: in the design docs (some also in the older Python engine). *New*: not found in either.

### Audience

| Event | Examples | Grade | In game | State, rule and who decides | How the player hears |
|---|---|---|---|---|---|
| Sequel opens far below the last film and the forecast | Joker: Folie à Deux, 2024 | Report | No (opening floor) | Expected audience plus a forecast miss; the audience decides | Trades: forecast, then result |
| Film beats or misses its forecast | Wide releases, 2006–2025 | Data | No (estimate equals result) | Separate draws for estimate and result | Weekend report |
| Weak film hurts the next one | Sequel studies | Data | Partly (audience affects the odds only) | Last attendance sets the next opening | Forecast for the next film |
| Series wears out | Shrinking multipliers (commentary, no figures) | Report | Designed, not built | Per-series glow that fades with each film | Plain-word series description |
| Backlash after a loose adaptation | Review-bombing cases | Report | Designed (part-09 §9.4) | Fidelity choice; fans decide | News and audience score |
| Comeback after a long gap | Top Gun: Maverick, 2022; flops include Dial of Destiny, 2023 | Report, list | Designed (legacy sequel) | Memory of the series plus original cast still alive | Offer to return |
| Late reappraisal | Not searched | — | Designed (§9.9) | Library audience over years | News |

### Cast

| Event | Examples | Grade | In game | State, rule and who decides | How the player hears |
|---|---|---|---|---|---|
| Pay dispute leads to a recast | Terrence Howard to Don Cheadle, Iron Man 2 (accounts differ) | Report | Player only | The same holdout rule for every lead; studio decides | Inbox or trades |
| Scandal removes the lead | Jonathan Majors, 2023; Johnny Depp, 2020 | Report | New for franchises | Notoriety and studio protectiveness: keep, recast or rewrite | Trades |
| Lead dies | Furious 7, 2015; Wakanda Forever, 2022 | Report | Silent skip | Studio decides: finish, recast, rewrite or pause | News and tribute |
| Multi-film contract traps an actor | No data found | — | Designed (§9.6) | Locked fee and calendar | Contract screen |

### Creative team

| Event | Examples | Grade | In game | State, rule and who decides | How the player hears |
|---|---|---|---|---|---|
| Director replaced mid-shoot, large reshoots | Solo, 2018; Justice League, 2017 | Report | New (edit reshoot only) | Studio trust and early footage; studio decides | Trades |
| Fans force a change | Sonic redesign, 2019; Snyder Cut, 2021 | Report | New | Fan pressure; owner decides | News |
| Original writer reclaims rights | Friday the 13th, affirmed 2021 (US rights to the first script only) | Report | New | Rights date; writer decides | Trades |
| Star sues over release plan | Black Widow, settled 2021 | Report | New | Contract terms against release choice | Trades |

### Owner

| Event | Examples | Grade | In game | State, rule and who decides | How the player hears |
|---|---|---|---|---|---|
| New owner takes creative control | Amazon MGM and Bond, 2025 | Report | Sales built; control change new | Owner's taste and weights | Trades |
| Owner's money trouble freezes films | MGM, 2010: Bond and The Hobbit | Report | New (studios cannot fail) | Studio cash; shelve, sell or freeze | Delay notice |
| Finished film shelved for a tax write-off | Batgirl, 2022; Coyote vs. Acme | Report | New | Expected release value against write-off | Trades |
| Film made only to keep rights | The Fantastic Four, 1994 (never released) | Report | New | Rights end date | Strange offer |
| Rights sold | Common in the business | — | Built (bounces, see §2) | One value rule for buyer and seller | Trades |

### Market

| Event | Examples | Grade | In game | State, rule and who decides | How the player hears |
|---|---|---|---|---|---|
| A large foreign market closes or shrinks | China and Hollywood films | Report | New (gross is one worldwide figure) | Market access | News |
| A world shock moves or sinks releases | COVID, 2020–2022 | Report | New | World event | News |
| A rival release takes screens | Dead Reckoning against Oppenheimer, 2023 | Report | Not found | Release calendar; studio picks the date | Date announcement |
| Strike delays the next film | 2023 strikes | Report | New | World event stops production | News |
| Toys and goods outlive the films | Cars, Transformers (secondary figures) | Report | Designed (§9.7) | Goods income can justify a weak film | Royalty line |

### Series life

| Event | Examples | Grade | In game | State, rule and who decides | How the player hears |
|---|---|---|---|---|---|
| A flop cancels the planned sequel | Dark Phoenix, 2019; Solo, 2018 | Report, list | Only under audience 40 | Owner decides on expected return | Trades |
| Reboot | Fantastic Four, 2015 and 2025 | Report | Designed, not built | Idle years and memory | Casting call |
| Series moves to video or TV | Direct-to-video sequels | Report | New | Owner picks a cheaper format | Smaller offer |
| Shared universe collapses | Dark Universe after The Mummy, 2017; DCEU replaced | Report | Partly (§9.6): one bad film weakens the others' openings | Linked demand | Trades |
| Spin-off line fails | Sony's Spider-Man villain films, 2022–2024 (reports differ on whether it formally ended) | Report | Spin-offs built; line failure new | Owner reviews the whole line | Trades |
| Series idles for years | Many | — | Hard six-year wall | Gradual fade (part-09 §9.5) | Series description |

## 4. Research findings

- **The opening is where a sequel fails.** Joker: Folie à Deux opened at about $40M, against $96.2M for the first film. Its budget was about $200M, over three times the first. Forecasts said $115–145M. It ended at $58.3M in the US and Canada, about 1.5 times its opening. That multiple is low but above the game's floor of 1.15. The gap is the opening. These are US and Canada figures; the game's gross is worldwide.
- **Forecasts miss.** In 1,184 US wide releases (2006–2025), the median domestic opening was 0.97 times the trade forecast. The typical miss was 19.9%. Franchise films missed by 18.3% and standalone films by 21.1%. The author says this is mostly a size effect.
- **Studios miss more, early.** In 35 Sony greenlight estimates from a 2014 leak, the median miss was 43%. 24 films came in below the estimate. This is a small sample from one studio.
- **Flops are real.** A flop here means US and Canada gross under half of budget. It covered 18.6% of 3,033 wide releases (1999–2018). Only 14 of those flops later reached twice their budget worldwide. This study does not split out sequels. In the test world, no film grossed below its budget worldwide. The game's domestic share is a display split of about half, with noise and a genre tilt. So under this definition, only that display noise could make a film count.
- **Attendance carries over; reviews mostly do not.** Sequel studies find that the earlier film's audience size predicts the next film. Its reviews matter much less. By inference, the last film shapes the next opening, and the new film's quality shapes its legs.
- **Review bombing shows little measured effect.** I found no rigorous study. Captain Marvel and The Last Jedi earned strongly despite low user scores. Part-09 §9.4 is a narrower case, backlash to a loose adaptation. It still lowers the audience score by 6–14, so its size deserves a second look.

These figures show shapes. They are not targets for the game.

## 5. Balancing mechanics

The aim: franchises give a **higher floor with a cost**. Original films give a **wider spread with room to break out**. Neither is always better. Each change fixes a rule that many things share.

### M1. The opening comes from expected audience, with a forecast miss

- **Rule.** Expected audience sets the opening. For a sequel it comes from what the last film did, using the franchise record (`trailing`, `audience`, `last`). For an original it comes from star pull, genre demand and marketing. Budget buys production value and sets the cost to recover. Marketing spend stays a share of budget, so a big film still opens bigger through awareness.
- **Luck.** Draw the studio's estimate before release. Draw the real opening separately. The miss narrows when the forecast has more to go on: a prior film's attendance and a larger release. Sequels then miss less through this rule, with no franchise flag.
- **What balances.** A loved last film gives a big, safer opening. An expensive follow-up to a modest film can lose badly. A weak sequel draws fewer people, so the next one opens lower. Originals can miss in both directions.
- **Player sees.** Forecast, opening and the gap, in the trades. The player can take a risky project knowing the forecast.
- **Open point.** Part-09 §9.5 has a sequel bonus table. M1 and that table both set sequel pull. Keep one. I suggest M1, with the table's shape handled by M2.

### M2. Each series has its own glow, fade and rhythm (already designed)

- **Rule.** Build part-09 §9.5: each series draws a fixed personality. It covers sequel pull, fade per film, ideal gap, rush penalty, studio memory and revival strength.
- **Expectation bar (new idea, optional).** Audiences judge a sequel partly against the series' own record. A great series raises the bar. An original has no bar.
- **What balances.** Fast releases earn sooner but spend the glow. Waiting restores anticipation, but a long wait loses studio interest. Fresh talent can restore a tired series, with more risk. The six-year wall becomes a fade.
- **Player sees.** The series personality in plain words. The choice to return now, wait or leave.

### M3. The owner decides the next film and its budget from expected return

- **Rule.** The owner forecasts the next film with M1. It compares that with the cost, weighted by studio cash and protectiveness. It then picks: make it, make it cheaper, rest it, reboot it, sell it or shelve it.
- **What balances.** A flop can end a series even with a fair audience score. A loved series with weak returns can come back smaller. A studio short of cash takes different risks. This replaces the random budget plus 8% per film.
- **Player sees.** Greenlight, delay and cancel news, with the reason.

### M4. A buyer pays only for films it expects to make

- **Rule.** Seller and buyer value a series with the same forecast. A sale happens only when the buyer expects more from it than the seller does, for example through a better fit with its film types.
- **What balances.** A faded series is worth little. Equal buyers do not trade, so the back-and-forth sales stop without a cap.
- **Player sees.** Fewer, meaningful sales. The player can buy a faded series cheaply and try to revive it.

### M5. Shocks to people become studio decisions

- **Rule.** Death, retirement, scandal or a pay dispute opens one decision: pay, recast, rewrite, pause or end. The lead's hold on the series and the studio's protectiveness weigh it. Apply the holdout rule to every lead.
- **What balances.** A series built on one star earns that star more power, and carries more risk. An ensemble series survives losses more easily.
- **Player sees.** Inbox decisions when involved, trades otherwise. A recast can open a part for the player.

### How the loops fit

| Pushes a series up | Pulls it back |
|---|---|
| Loved last film raises the next opening (M1) | Weak film lowers the next opening (M1) |
| Strong glow and good timing (M2) | Each film spends glow; rushing costs more (M2) |
| High forecast earns a bigger budget (M3) | A bigger budget needs a bigger audience (M1, M3) |
| The star's draw (M1) | The star's price and personal risk (M5) |

Original films gain no bonus. They gain a wider forecast miss, no expectation bar and the chance to start a series.

### Build order and constraints

1. **M1 first.** Every other change reads its forecast.
2. M3, then M4, which reuse that forecast.
3. M2, then M5.

- **Python parity.** `parity.test.ts` and `open_cast.test.ts` call `resolveReception`. Like the marketing factor, a new optional input can stay neutral when omitted. Then the old test values still hold. Dropping parity instead is a design decision.
- **Saved games.** New franchise fields must join `saveParts`, with defaults for old saves.
- **Local edits.** `market.ts`, `production.ts` and `yearly.ts` have uncommitted changes. Settle those before building.
- **Constants.** M1 and M2 need new constants. Each needs a design-doc line and a reason. Do not tune them to hit a research figure.

### How to check the result

Run several seeds and compare shapes, not fixed rates:

- Some expensive films lose badly, sequels included.
- Sequels keep a higher floor than originals of similar budget.
- Originals show a wider spread and a real chance to break out.
- Some long series stay strong, some fade and some return.
- Studio estimates miss in both directions.
- Franchise sales rarely reverse at once.

## 6. Gaps

- No data found on sequel budget growth or multi-film contract traps.
- Late reappraisal was not searched.
- One search summary gave a 23% flop rate for big sequels. I could not confirm its page, so I do not use it.
- I did not measure how much star power and genre demand each add to sequels.

## Sources

**Data**

- [Which films are hardest to predict at the box office](https://stephenfollows.com/p/which-films-are-hardest-to-predict-at-the-box-office)
- [How accurate are the numbers studios use](https://stephenfollows.com/p/how-accurate-are-the-numbers-studios)
- [Movie flops](https://stephenfollows.com/p/movie-flops)
- [Sequel forecasting study (ScienceDirect)](https://www.sciencedirect.com/science/article/am/pii/S014829632100165X)
- [Belvaux and Mencarelli, sequel prevision model](https://ube.hal.science/hal-03200091/file/Bertrand%20Belvaux,%20R%C3%A9mi%20Mencarelli%20_%20Prevision%20model%20and%20empirical%20test%20of%20box%20office%20results%20for%20sequels.pdf)
- [Cultural economics working paper on sequels](https://culturaleconomics.org/wp-content/uploads/awp/AWP-03-2016.pdf)

**Reports and lists**

- [Joker: Folie à Deux opening weekend](https://www.boxofficepro.com/weekend-box-office-folie-a-deux-bombs-in-major-franchise-upset/)
- [Joker franchise grosses](https://www.boxofficemojo.com/franchise/fr2487586565)
- [Films that cancelled their sequels](https://watchmojo.com/articles/top-30-movies-that-bombed-so-hard-they-had-to-cancel-the-sequel)
- [Why The Flash bombed](https://www.yahoo.com/lifestyle/why-flash-box-office-bust-162429926.html)
- [Famous franchise recasts](https://uk.news.yahoo.com/am-devastated-furious-12-actors-063000566.html)
- [Marvel drops Jonathan Majors](https://deadline.com/2023/12/jonathan-majors-marvel-fired-guilty-verdict-1235671790)
- [Furious 7 without Paul Walker](https://www.buzzfeednews.com/article/adambvary/the-daunting-task-of-making-furious-7-without-paul-walker)
- [Why Marvel did not recast Chadwick Boseman](https://www.cnbc.com/2022/11/18/this-is-why-marvel-didnt-recast-chadwick-boseman-in-wakanda-forever.html)
- [Why Solo's directors were fired](https://screenrant.com/star-wars-han-solo-directors-fired-reason/)
- [Justice League and extensive reshoots](https://www.denofgeek.com/movies/justice-league-and-the-dangers-of-extensive-reshoots)
- [Amazon takes control of Bond](https://www.nbcnews.com/pop-culture/movies/amazon-taking-control-james-bond-movie-franchise-rcna192967)
- [MGM's trouble and frozen films](https://www.npr.org/2010/06/03/127374020/in-limbo-hollywoods-box-office-drama)
- [Coyote vs. Acme shelved](https://www.npr.org/2024/03/07/1236257122/coyote-acme-warner-bros-movie-studios-mothball-films)
- [The unreleased 1994 Fantastic Four](https://www.avclub.com/the-fantastic-four-roger-corman-1994-oral-history-1851489671)
- [Friday the 13th copyright appeal](https://www.hollywoodreporter.com/business/business-news/friday-the-13th-copyright-termination-appeal-1235023236/)
- [Black Widow lawsuit settlement](https://www.bloomberg.com/news/articles/2021-10-01/scarlett-johansson-and-disney-settle-black-widow-pay-lawsuit)
- [The Conjuring Universe: spin-offs grown from characters audiences took to](https://en.wikipedia.org/wiki/The_Conjuring_Universe)
- [The Avengers (2012): five films came first](https://en.wikipedia.org/wiki/The_Avengers_(2012_film))
- [Justice League opened below Batman v Superman](https://en.wikipedia.org/wiki/Justice_League_(film))
- [A 250-film study: a universe brand mostly lifts openings](https://econpapers.repec.org/article/tafapplec/v_3a54_3ay_3a2022_3ai_3a42_3ap_3a4886-4899.htm)
- [The making of Infinity War and Endgame: cast pay and scripts built around availability](https://en.wikipedia.org/wiki/Production_of_Avengers:_Infinity_War_and_Avengers:_Endgame)
- [Iger: too many releases diluted Marvel](https://www.nbcnews.com/pop-culture/pop-culture-news/disney-ceo-bob-iger-thinks-marvels-bombed-box-office-rcna127254)
- [Sony's rights to Spider-Man and its characters](https://en.wikipedia.org/wiki/Sony%27s_Spider-Man_Universe)
- [Dark Universe announced its slate first and collapsed](https://www.denofgeek.com/movies/dark-universe-the-undignified-death-of-a-cinematic-universe/)
- [Why the DC universe failed](https://slashfilm.com/1797910/why-dc-universe-failed-dc-studios-heads-james-gunn-peter-safran)
- [Kraven and Sony's spin-off line](https://www.thewrap.com/kraven-the-hunter-sony-marvel-universe-spider-man-box-office)
- [Top Gun franchise grosses](https://www.boxofficemojo.com/franchise/fr2219216645)
- [Legacy sequels that flopped](https://www.looper.com/1988330/legacy-sequels-flopped-box-office)
- [Franchise fatigue commentary](https://portalhollywood.com/hollywood/franchise-fatigue-box-office-analysis/)
- [Hollywood and China](https://variety.com/2023/film/asia/hollywood-china-meltdown-opportunity-1235848495)
- [Avatar sequel and China during COVID](https://fortune.com/2022/12/19/avatar-sequel-way-of-water-global-box-office-china-covid-surge/)
- [Mission: Impossible delayed by strikes](https://www.nbcnews.com/pop-culture/movies/new-mission-impossible-movie-delayed-2025-ongoing-actors-strike-rcna121867)
- [Review bombing](https://medium.com/itsfullofstars/review-bombing-the-toxic-tactic-that-doesnt-work-4c75fd269004)
- [Merchandise above box office](https://faroutmagazine.co.uk/10-movies-that-made-more-money-through-merchandising-than-the-box-office/)
- [Direct-to-video sequels](https://www.awn.com/animationworld/direct-video-sequels-franchised-and-fancy-free)

## Idea: old series swing wide (planned, not built; theory until tested)

The user's idea: an old series tends to swing far up or down, with few films in the middle, "like the bottom half of a circle".

**Verdict:** worth building, if the side it swings to leans on what the world knows. A plain either-or draw would be a coin flip.

**Why it fills a gap.** At 10 to 15 years idle the series record counts for almost nothing. The returning lead and the audience's love stop mattering, and the opening is spread like a fresh film's. An old series is only a fresh film with an old name.

**Evidence (thin).** A [2008 study](https://discovere.binghamton.edu/news/research-on-sequels-offers-insight-on-film-franchises-941.html) found quick sequels do better than late ones on average, though long gaps do not doom them. A [2017 analysis](https://www.bloomberg.com/news/articles/2017-10-09/how-hollywood-s-decades-later-sequels-stack-up) found most decades-later sequels fall short of the original. Some [flop](https://www.looper.com/1988330/legacy-sequels-flopped-box-office), a few break out. No study found measures the two-humped shape itself, so that part is design, not data.

**Rules**
1. *Age*, 0 to 1: a smooth fade on years idle, using the series' staying power. At 0 nothing changes. No cut-off year.
2. *Swing*: the opening's miss splits toward two sides, further apart as age rises. First guess at full age: about 1.6 times or 0.6 times the middle, before the ordinary miss. It replaces nothing for recent sequels.
3. *Lean*, which side is likelier: up for the original lead returning (more the more the series needed them), a series its audience loved, and a hot genre. Down for a recast, a series nobody loved, or a cold genre.
4. *Average*: with no lean either way, an old series lands a little under what its budget reaches. With a strong lean it lands a little over. First guess: up side 40% before the lean, 10% to 90% with it.
5. This takes the place of the flat +25 in the legacy sequel row of part-09 §9.5.

**One rule per outcome.** The studio's "old is risky" rule decides whether it gets made. The swing decides how it does.

**What the player sees.** When asked back to an old series, and before paying for one: the town says it will come back big or go quietly, and says what is for it and against it. After release, the existing opening-against-forecast line shows which happened.

**Exploits to test.** A dormant series sells for as little as half. A flop must hurt: it becomes the record the next film opens on, and lowers the sale value. A cheap self-paid revival stays a small film (the size rule). Check that repeated cheap tries do not pay on average.

**How to check.** Extend `scripts/diag.ts`: opening divided by the average expected, grouped by years idle. Old films should show two humps and fatter tails. Old films with the returning lead should do better than recast ones. Recent sequels should not move.

**Not covered.** This does not fix the open problem that recent sequels almost never lose badly.

**Option, not recommended:** a true U with nearly nothing in the middle, if "never middling" is wanted.

## MCU notes: what a rising or falling margin does (researched 2026-11-26)

**The user's rule:** a sequel is judged by margin. A rising and a falling margin each have good and bad effects. The size of the hit or bust scales them.

**How to read the numbers.** "×" is worldwide gross ÷ production budget. It is not studio profit: it leaves out marketing and the cinemas' share. Budgets and grosses come from one table, [The Numbers](https://www.the-numbers.com/movies/franchise/Marvel-Cinematic-Universe). Other sources disagree on budgets. Its Deadpool & Wolverine budget ($557M) is far above other reports, so no pattern rests on it.

### Series chains (budget in $M, then ×)

| Series | Chain |
|---|---|
| Iron Man | 186, 3.1× → 170, 3.7× → 200, 6.1× (after The Avengers) |
| Thor | 150, 3.0× → 150, 4.3× → 180, 4.7× → 250, 3.0× |
| Captain America | 140, 2.6× → 170, 4.2× → 250, 4.6× → 180, 2.3× (new lead) |
| Avengers | 225, 6.7× → 365, 3.8× → 300, 6.8× → 400, 7.4× |
| Guardians | 170, 4.5× → 200, 4.3× → 250, 3.4× |
| Ant-Man | 130, 4.0× → 130, 4.8× → 200, 2.4× |
| Spider-Man | 175, 5.1× → 160, 7.1× → 200, 9.6× → 225, 11.2× |
| Doctor Strange | 165, 4.1× → 200, 4.8× |
| Black Panther | 200, 6.7× → 250, 3.4× |
| Captain Marvel | 175, 6.5× → 270, 0.76× |

### Observed

- **A rise usually brought a bigger budget.** 9 films with a higher × than the one before had a follow-up. 8 of the 9 follow-ups cost more.
- **Big budget jumps mostly lost margin.** Of 5 follow-ups that cost 39% or more extra, 1 raised its ×. Of 16 that cost at most 33% extra (or less than before), 12 raised it. The sample is small, and other things changed too, so this shows a link, not a cause.
- **Size changed what a fall meant.** Avengers 2 fell from 6.7× to 3.8× but still grossed $1.4B. The next one cost less (365 to 300) and rose to 6.8×. The Marvels fell to 0.76×. After it and Quantumania, Disney [cut Marvel to at most three films and about two series a year](https://www.yahoo.com/entertainment/bob-iger-details-reduced-marvel-131459340.html).
- **A fall can still be a big film.** Black Panther went from 6.7× to 3.4× and still grossed $859M.
- **Hits raised the cast's price.** Press estimates for Robert Downey Jr. rise from about $2.5M (one outlet says $0.5M) to $10M, about $50M and about $75M ([report](https://www.cbr.com/robert-downey-jr-paid-mcu-films/amp/)). No contract is public.
- **A hit brought a rushed follow-up.** Iron Man 2's date was set three days after Iron Man opened. The director later [blamed the schedule](https://www.slashfilm.com/1464488/marvel-mcu-iron-man-2-why-jon-favreau-quit-directing). It still grossed slightly more, with weaker reception.
- **Overexpansion.** Disney's chief later said [more output did not mean quality](https://drupal-cloudfront.benzinga.com/25/05/45275079/bob-iger-admits-marvel-lost-focus-by-making-too-much-content-saying-quantity-does-not-necessarily-beget-quality-h) (secondary source; check the transcript).
- **A weak film, then a new approach.** Thor: The Dark World reviewed poorly. Thor: Ragnarok [changed the tone](https://screenrant.com/mcu-thor-franchise-disappointing-before-ragnarok-improved/), reviewed far better and grossed more. The next film, on a 39% bigger budget, fell to 3.0×.
- **Damage lingered.** Two well-reviewed 2025 films grossed little ([report](https://www.pajiba.com/film_reviews/did-all-three-of-marvel-studios-2025-releases-flop-at-the-box-office.php)). Some analysts blame the recent record, not the films.
- **A breakout during a slump.** Deadpool & Wolverine had its own series record and a star pairing. Commentators [doubted it could be repeated](https://deccanherald.com/entertainment/deadpool-wolverine-reverses-marvels-box-office-slump-3126759).
- **A talent shock forced a rewrite.** After the Kang actor's conviction, Marvel [dropped that villain, retitled the film and brought Downey back as someone else](https://dexerto.com/tv-movies/robert-downey-jr-mcu-return-explained-doctor-doom-2843765). The cost is not public. The film is not out yet.

### Inferred (not sourced)

- Winter Soldier's jump came partly from a new creative team.
- Black Panther's fall came partly from the lead actor's death (known background, not searched here).
- The 2025 budgets (180–200) reflect the pull-back after the busts.

### What the game has, and what is missing

| Behaviour | Game today |
|---|---|
| A weak film lowers the next opening; a loved one raises it | Exists: the series record |
| Rushing costs, waiting helps | Exists: spacing curve |
| An expected hit gets a bigger budget | Partly: budget follows the forecast opening (√edge), not the margin trend |
| Short money or a protective studio holds back | Exists |
| The margin trend (last film against the one before) changes what happens next | Built 2026-11: it sizes the next budget |
| Returning cast ask more after a rise | Built for the series lead. Supporting players have no measure of need |
| **A fall makes the studio change director or tone, with a wider result** | **Gap. It first needs a rule that brings a director back. Same mechanism as the wide swing above: change widens the spread. Build it once.** |
| One bad film hurts other series in a shared universe | Built 2026-11 for universes grown from spin-offs (part-09 §9.6). The size of the effect is a design choice: sources disagree on how far a bad film spreads |

### Plan (built 2026-11 except the change of director or tone; the rules as built are in part-09 §9.5)

**Two measures.** *Trend* = this film's margin against the previous one in the series. *Size* = this film's profit or loss against what the studio's films usually make in this world. A big result makes the trend count for more. No tiers and no pass mark.

| Margin | Good effect | Bad effect |
|---|---|---|
| Rises | Studio backs it: more budget | Cast ask more, by how much the series needs them. The bigger budget needs a bigger audience |
| Falls | Cheaper next film. A change of director or tone is more likely, which can break out. Cast may accept less (inferred, no MCU source) | Smaller budget, and with a big bust the studio rests, sells or ends it. The change can also bomb |

- **One rule per outcome.** The trend alone sets the budget. It replaces both √edge and the fixed 65% cheaper option (which has no in-world cause). The forecast return keeps deciding whether a film gets made, so the trend is not counted twice there.
- **Rush** needs no new rule: a studio that wants the next film sooner already pays the spacing cost.
- **My earlier probe** showed cheaper sequels forecast better margins. In the MCU, hits pulled budgets up, which raises the bar again. The budget rule above carries that.
- **A cheap sequel.** Its margin can rise, but its profit is small, so the trend backs it only a little. It is not in danger just for being cheap. It is in danger when its margin falls or the result is too small to interest the studio. This replaces the earlier worry that a cheaper sequel is at risk by itself.
- **First sequel (settled):** with no earlier series film, the original is compared against the studio's usual margin.
- **Not built:** a change of director or tone after a fall. `castFilm` picks a new director for every sequel, so a fall has no continuity to break.
- **"Too small to interest the studio"** has no separate rule. The forecast decides, and a small result only backs the budget little.
- **Test:** extend `scripts/diag.ts`: budget change and margin after a rise and after a fall, split by size, and the share of series that recover after a fall.

## Team-ups: real-world pros and cons (researched 2026-11-27)

Trade press and estimates, not audited accounts. No academic study turned up.

| | Real case | In the game today |
|---|---|---|
| Pro: a hit team-up draws huge crowds | The Avengers films | Yes: the other series' records lift the opening |
| Pro: back-to-back shoots can save on cast pay | Infinity War and Endgame | No |
| Con: stars cost far more | Downey reportedly took at least $75M from Infinity War with a share of the gross; Evans, Hemsworth and Ruffalo about $15–20M a film. Feige said cast took a heavy share of the Avengers budgets | Weak: a visitor's fee is a share of the budget, and low pay barely stops a yes |
| Con: very large budgets set a high break-even | Justice League: about $300M budget, about $658M worldwide, reported loss about $50–100M | Partly: the cost counts, but nothing grows the budget because it is a team-up |
| Con: it can open below its strongest member | Justice League earned less than Batman v Superman ($874M) | Yes: some openings fall below the best member |
| Con: viewers must have seen other works | The Marvels leaned on TV shows; critics blamed this among other things | No |
| Con: announcing a universe early can collapse | Universal's Dark Universe ended after The Mummy | Not possible: a universe is only grown from spin-offs |

Slate margins: S&P Global estimated a 24.6% net margin over 104 major-studio films of 2019
(lifetime revenue and costs). One search result put studio overhead near 15% of production cost,
from Wikipedia; treat it as weak. No source found for what a parent company takes out.

- https://www.hollywoodreporter.com/heat-vision/robert-downey-jrs-massive-payday-tops-avengers-endgame-star-deals-1205835
- https://comicbook.com/marvel/news/avengers-endgame-cast-actor-salaries-cost
- https://www.cbr.com/justice-league-financial-loss/
- https://comicbook.com/dc/amp/news/justice-league-final-worldwide-box-office/
- https://www.thewrap.com/the-marvels-box-office-bomb-explained
- https://www.avclub.com/how-universal-fumbled-monsters-universe-dracula-mummy-1850937724
- https://www.spglobal.com/market-intelligence/en/news-insights/research/2026/05/major-studios-shave-film-slate-costs-by-2-8-to-help-boost-profit-by-36-8
- https://EN.wikipedia.com/wiki/Hollywood_accounting

## Plan: slow audience fatigue per series, and the team-up gap (2026-11-27; fatigue built, team-up fix not built)

Extends M2. The designer's rule: a series tires its audience when it does not keep releasing liked
films. It builds slowly. A series that stays liked can run as long as it likes.

### What research says

Search snippets and trade press, not full papers. No study found tests whether the last film's
audience score predicts the next opening.

- Sequels earn less than their parents but more than other films of their time, more so when
  released sooner. Their weekly takings fall faster (Basuroy & Chatterjee 2008).
- Sameness tires audiences, except for book adaptations (Joshi & Mao 2012).
- Small changes work better early in a series, big ones later (Heath et al. 2015).
- MCU: since 2021 the average gross fell to $773.6M, about half the six films before (a figure
  that includes the Avengers peaks and the pandemic years). Critic approval 88.5% → 75%. Iger:
  quantity diluted quality. Analysts disagree on whether it is fatigue.
- Transformers: weak reviews did little for years, then The Last Knight earned about $500M less
  than the film before. The well-reviewed Transformers One still disappointed: trust comes back late.
- Casino Royale, Batman Begins and Fast Five are credited with revivals. Each changed something.
- Mission: Impossible did not grow with every film (Dead Reckoning flattened).

https://core.ac.uk/works/3127983 · https://link.springer.com/article/10.1007/s11747-026-01148-2 ·
https://travisclark.substack.com/p/marvel-cinematic-universe-captain-america-brave-new-world-box-office-reviews-cinemascore-comic-sales ·
https://www.foxbusiness.com/markets/disney-bob-iger-talks-recent-box-office-outcomes-studio-output ·
https://variety.com/2017/film/news/transformers-the-last-knight-box-office-analysis-1202477930 ·
https://puck.news/hollywood/2024/9/transformers-one-the-limits-of-ip-exploitation

### Today

`ownPull` scales a series record by `exp(0.018 × (last film's audience − typical + trust))`. Only
the last film counts. In a replay of three small 60-year worlds, openings per budget dollar did not
fall after a bad older run (confounded by budget and by which series survive).

### Rule

- Keep today's term: the newest film counts in full, so one weak film acts as it does now.
- Add one memory per series of the older films' audience against typical, each step older counting
  `KEEP` times less. Only a shortfall counts (`min(0, memory)`): good history cancels dips and never
  adds lift. It uses the same 0.018. `KEEP = 0.8` is the one new number, and it is theory.
- A liked film does not wipe the memory at once, so trust returns late.
- Time heals through the existing record weight, which fades with idle years.
- One door: `seriesPull`. Studios' forecasts read it, so a tired series gets made less often.
- Universe (as built): the whole universe tires, and the weak series most. Each other series' own
  shortfall counts at the `FAMILY_TRUST` share, clamped on its own.
- New franchise column `goodwill`; old saves load 0 (no wear).
- Dropped the `audience < 40 && installments >= 3` series ending. It was the only ending, and it had
  closed about 7% of series (33 of 445 and 34 of 608 in two worlds). The forecast now fades a worn
  series. `franchises_alive` therefore counts every series ever made; `franchises_active` still means
  something.

### Replay (sizes the rule; cannot show how worlds would change)

Films 6 points under typical in a row: today the record is cut 10% each time. The memory adds
0, 8, 14, 19, 23, 25% for runs of 1 to 6. The record is blended with the budget's own pull, so the
opening falls by less than the record does. At the record's top weight (0.6), six weak films in a
row open about 21% lower in all: 6% from today's term and about 16% more from the memory (the two
multiply). That is far milder than the MCU's halving, which has other causes too.

| Series (520 with 5+ films) | Added cut under 5% | 5–15% | Over 15% |
|---|---|---|---|
| All 5+ films, at the latest film | 80% | 13% | 7% |
| 8+ films | 87% | 9% | 4% |
| At least 80% of films liked (177) | 100% | 0% | 0% |

In that last group, 2% of liked films still carried more than 5% from earlier dips.

**Correction (worked through film by film).** The 21% above, and "only the last film counts", are
wrong: each record starts from the last film's opening, so today's cuts already carry forward. With
a $100M budget, a film every 2 years and all else fixed: after 8 liked films, 4 films 6 under
typical take the next opening from $138M to $112M today ($109M with the plan), and the yearly
greenlight odds from 36% to 10% (7%). The plan's real change is the way back: after one liked film
(+5) the next opens $124M today and $113M with the plan (odds 22% against 11%). With three great
films (+10) the gap shrinks to 3%. A series that stays liked is unchanged.

### Universes (made-up head and one sub-series, taking turns)

Next openings, old rule → built rule:

| Case | Weak or first series | Other series |
|---|---|---|
| Both liked | $142M → $142M | $142M → $142M |
| Sub-series: 4 weak films (sub, then head) | $114M → $107M | $133M → $131M |
| Head: 4 weak films (head, then sub) | $114M → $107M | $133M → $129M |
| Both: 4 weak films | $106M → $98M | $106M → $97M |
| Sub: 3 liked films after the slump (sub, then head) | $140M → $132M | $143M → $141M |

The first try added both series' films into one memory. A liked series then cancelled a slump.

### Real worlds (4 small worlds, 60 years, old rule against built rule)

Of series with 5+ films, the wear cuts the record by under 5% in 70–79%, by 5–15% in 11–18% and
by over 15% in 6–15%. Mostly liked series (4 in 5 films above typical) lose 5% or more in 0–3% of
cases; mostly weak ones (3 in 10 or fewer) in 79–88%. The number of later films, runs of 10+ films
and the longest runs stayed about the same. Studio cash moved both ways between seeds: no steady
direction. Team-ups rose from 299 to 371 in all.

**Left open:** a team-up still hides a tired head (made-up case: $107M alone, $153M with a liked
sub-series, costs not included). A hit spin-off that starts its own series begins with no wear of its
own, though it feels its universe's.

### Not covered

Sameness (the engine has no measure of it), shorter legs, and a reboot or change of director after
a fall.

### Team-ups (fatigue does not fix this: they score higher with audiences)

See the paired test in part-09 §9.6. Options: price a visitor by what they bring (their usual price
or their series' pull), not a share of this budget; and give a real downside, such as viewers who
have not seen the other series staying away.
