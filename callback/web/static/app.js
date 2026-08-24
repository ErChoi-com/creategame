// Callback — front-end for simulation.session.Session, built from design/ux/01-05.
// This file imports nothing from the engine — every value it touches is plain data (a string,
// number, or list of tuples) Session already handed it, same UI/engine boundary cli.py keeps.

const app = document.getElementById("app");

// ---------------------------------------------------------------- API -----

async function api(method, args = [], kwargs = {}) {
  const res = await fetch("/api/call", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ method, args, kwargs }),
  });
  const data = await res.json();
  if (data.error) throw new Error(`${method}: ${data.error}`);
  return data.result;
}

// A click handler that half-completes — the server-side call lands but a later step in the
// handler throws — leaves the client's local state (e.g. a listing's can_audition flag)
// permanently out of sync with the server, and every retry of the same stale action fails the
// same way forever. Routing every on* handler's errors through here instead surfaces the
// failure, and returning to the hub forces a fresh fetch of server-truth on the next screen —
// which also unsticks autoplay, since mount() always resets AUTO.busy and hands it a new target.
function handleActionError(err) {
  console.error(err);
  // A failure during character creation (before start() has ever run) leaves S.started false
  // and _session.state None server-side — routing "back to the hub" in that case would just
  // crash again on the next api() call, forever. Recover to wherever is actually safe to land:
  // the hub once a career exists, the beginning of character creation before that.
  const recover = S.started ? screenHub : screenPitch;
  mount(
    el(
      "div",
      { class: "screen pitch-screen" },
      el(
        "div",
        { style: "max-width:400px;" },
        el("h1", {}, "Something went wrong."),
        el("p", {}, String((err && err.message) || err)),
        el(
          "div",
          { class: "btn-row", style: "justify-content:center;" },
          btn(S.started ? "Back to the hub" : "Start over", { primary: true, onClick: recover })
        )
      )
    )
  );
}

async function newGame(seed) {
  await fetch("/api/new_game", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ seed: seed ?? null }),
  });
}

// -------------------------------------------------------------- state -----

// S.started gates the persistent header/nav bar (nothing to show before a career exists).
// S.summary is a cheap cache of "where am I right now" — refreshed whenever the hub loads — so
// the header doesn't need its own network round trip on every single screen.
const S = { name: "", started: false, summary: { age: null, standing: "", directing: false } };

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === "class") node.className = v;
    else if (k.startsWith("on") && typeof v === "function") {
      node.addEventListener(k.slice(2), (...evArgs) => {
        let result;
        try {
          result = v(...evArgs);
        } catch (err) {
          handleActionError(err);
          return;
        }
        if (result && typeof result.then === "function") result.catch(handleActionError);
      });
    }
    else if (v !== null && v !== undefined) node.setAttribute(k, v);
  }
  for (const c of children.flat()) {
    if (c === null || c === undefined) continue;
    node.appendChild(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return node;
}

// ---------------------------------------------------- persistent chrome ---
// A conventional, always-in-the-same-place header + bottom nav bar (BitLife's own "New Life /
// Cemetery / Settings" top level, and the standard 3-5-icon mobile bottom-nav pattern) — the
// player should never have to remember where the Rolodex or Leverage screens live.

const NAV_ITEMS = [
  { id: "home", icon: "⌂", label: "Home", go: () => screenHub() },
  { id: "rolodex", icon: "☎", label: "Rolodex", go: () => screenRolodex() },
  { id: "leverage", icon: "⚖", label: "Leverage", go: () => screenLeverage() },
  { id: "trades", icon: "\u{1F4F0}", label: "Trades", go: () => screenTrades() },
  { id: "directing", icon: "\u{1F3AC}", label: "Directing", go: () => screenDirecting() },
];

function renderTopBar() {
  const s = S.summary;
  return el(
    "div",
    { class: "top-bar" },
    el(
      "div",
      { class: "top-bar-identity", onclick: screenFilmography, role: "button", tabindex: "0" },
      el("div", { class: "top-bar-avatar" }, S.name ? S.name[0].toUpperCase() : "?"),
      el(
        "div",
        { class: "top-bar-text" },
        el("div", { class: "top-bar-name" }, S.name || "You"),
        el("div", { class: "top-bar-sub" }, s.age != null ? `Age ${s.age} · ${s.standing} · ${formatMoney(s.netWorth)}` : "")
      ),
      el("div", { class: "top-bar-hint" }, "My films ›")
    ),
    el(
      "button",
      {
        class: "autoplay-toggle" + (AUTO.on ? " on" : ""),
        onclick: () => { setAutoplay(!AUTO.on); refreshChromeOnly(); },
        title: AUTO.on ? "Autoplay is on — tap to stop" : "Let the game play itself",
      },
      AUTO.on ? "⏸ Auto" : "▶ Auto"
    )
  );
}

// Swaps just the chrome (top bar/nav) in place so toggling autoplay doesn't re-fetch or re-render
// whatever screen happens to be showing.
function refreshChromeOnly() {
  const oldTop = app.querySelector(".top-bar");
  const oldNav = app.querySelector(".bottom-nav");
  if (oldTop) app.replaceChild(renderTopBar(), oldTop);
  if (oldNav) app.replaceChild(renderBottomNav(), oldNav);
}

function renderBottomNav() {
  const items = S.summary.directing ? NAV_ITEMS : NAV_ITEMS.filter((i) => i.id !== "directing");
  return el(
    "nav",
    { class: "bottom-nav" },
    items.map((item) =>
      el(
        "button",
        { class: "nav-btn", onclick: item.go, "aria-label": item.label },
        el("div", { class: "nav-icon" }, item.icon),
        el("div", { class: "nav-label" }, item.label)
      )
    )
  );
}

function mount(...nodes) {
  app.innerHTML = "";
  if (S.started) app.appendChild(renderTopBar());
  app.appendChild(el("div", { class: "content-area" }, ...nodes.flat()));
  if (S.started) app.appendChild(renderBottomNav());
  window.scrollTo(0, 0);
  // A real screen transition completed — release the busy guard now rather than waiting out the
  // fallback timeout in autoStep()'s own finally block, so autoplay reacts as soon as work is
  // actually done instead of always waiting a full tick.
  AUTO.busy = false;
}

// ------------------------------------------------------------ autoplay ----
// Lets the game play itself — always takes the same "shown default" a player pressing Enter at
// every CLI prompt would get: the first real choice on screen, or the primary button if there's
// no card to pick. Mirrors simulation/cli.py's own --auto mode, just driven by clicking through
// the real UI instead of a second code path, so it exercises exactly what a player would.

// Interval-driven, not chained through mount() — deliberately. An earlier version had mount()
// itself schedule the next tick, which meant a single failed API call (a dropped request, a
// thrown exception inside an async onClick) silently ended autoplay forever, since nothing else
// would ever call mount() again to restart the chain. A free-running interval is self-healing:
// if one tick's click doesn't lead anywhere, the next tick just tries again against whatever's
// actually on screen. AUTO.busy is the only thing standing between this and double-clicking
// mid-transition — released on a plain timer rather than tied to mount(), for the same reason.
const AUTO = { on: false, timer: null, delayMs: 220, busy: false, tickStreak: 0 };
// A big offer board's interactive cards (audition/negotiate/deal) always outrank the ghost "Pass
// on everything" button — a large enough board can cycle auditions indefinitely (audition ->
// miss -> more listings -> audition again) without ever landing a role, so autoplay never
// actually advances the year. tickStreak counts ticks since the last real checkpoint (reaching
// the Hub, or actually accept()-ing a role — see screenHub()/afterDeal()) and forces the pass
// button once it's run long enough without one, rather than trusting card-priority to ever
// naturally bottom out.
const AUTO_TICK_STREAK_LIMIT = 60;

function setAutoplay(on) {
  AUTO.on = on;
  AUTO.busy = false;
  AUTO.tickStreak = 0;
  clearInterval(AUTO.timer);
  if (on) AUTO.timer = setInterval(autoStep, AUTO.delayMs);
}

function pickAutoTarget(root) {
  const tap = root.querySelector(".pitch-tap");
  if (tap) return tap;
  const input = root.querySelector('input[type="text"]');
  if (input) {
    if (!input.value.trim()) input.value = "Auto Player";
    const goBtn = root.querySelector("button.btn.primary");
    if (goBtn) return goBtn;
  }
  AUTO.tickStreak++;
  const passButton = root.querySelector("[data-pass-year]");
  if (passButton && AUTO.tickStreak >= AUTO_TICK_STREAK_LIMIT) { AUTO.tickStreak = 0; return passButton; }
  const primary = root.querySelector("button.btn.primary:not(:disabled)");
  // A screen with an already-selected card AND its own primary button (the Deal's toggle-then-
  // Confirm pattern) needs the button pressed to actually move on — re-clicking the already-
  // selected card just re-renders the same screen forever. Screens where cards navigate
  // immediately on click (no separate confirm) never have both at once, so this only fires where
  // it should.
  const alreadySelected = root.querySelector(".card.selected");
  if (alreadySelected && primary) return primary;
  const card = root.querySelector('.card:not([aria-disabled="true"])');
  if (card) return card;
  if (primary) return primary;
  const any = root.querySelector("button.btn:not(:disabled)");
  if (any) return any;
  return null;
}

function autoStep() {
  if (!AUTO.on || AUTO.busy) return;
  const root = document.querySelector(".content-area") || document.getElementById("app");
  const target = pickAutoTarget(root);
  if (!target) {
    // Nothing clickable rendered — stop rather than spin forever on a screen autoplay can't drive.
    setAutoplay(false);
    return;
  }
  AUTO.busy = true;
  try {
    target.click();
  } finally {
    setTimeout(() => { AUTO.busy = false; }, AUTO.delayMs);
  }
}

function card(opts, ...children) {
  const { onClick, selected, disabled, ...rest } = opts;
  const attrs = { class: "card" + (selected ? " selected" : ""), tabindex: "0", ...rest };
  if (disabled) attrs["aria-disabled"] = "true";
  else attrs.onclick = onClick;
  return el("div", attrs, ...children);
}

function btn(label, opts = {}) {
  const cls = "btn" + (opts.primary ? " primary" : "") + (opts.ghost ? " ghost" : "");
  return el("button", { class: cls, onclick: opts.onClick, disabled: opts.disabled, ...(opts.attrs || {}) }, label);
}

// A real Session call result (a negotiated fee, a signed deal's terms, "you become a director")
// used to just get awaited and thrown away in a dozen places — the engine did the work, the
// player never saw it. One shared "here's what just happened" beat instead of duplicating the
// same mount() by hand at every call site.
function screenReveal(title, onContinue, opts = {}) {
  mount(
    el(
      "div",
      { class: "screen pitch-screen" },
      el(
        "div",
        { style: "max-width:400px;" },
        el("h1", {}, title),
        ...(opts.lines || []).map((l) => el("p", {}, l)),
        el("div", { class: "btn-row", style: "justify-content:center;" }, btn(opts.buttonLabel || "Continue", { primary: true, onClick: onContinue }))
      )
    )
  );
}

// ---------------------------------------------------------- 1. THE PITCH ---

function screenPitch() {
  mount(
    el(
      "div",
      { class: "pitch-screen" },
      el(
        "div",
        {},
        el("div", { class: "pitch-line" }, "You do not control whether the film is good."),
        el("div", { class: "pitch-tap", onclick: screenBackground }, "Tap to continue"),
        el(
          "div",
          { class: "btn-row", style: "justify-content:center;margin-top:22px;" },
          btn("Watch it play itself", { ghost: true, onClick: () => { setAutoplay(true); screenBackground(); } })
        )
      )
    )
  );
}

// ------------------------------------------------------ 2/3. CREATION -----

async function screenBackground() {
  await newGame(null);
  const options = await api("background_options");
  mount(
    el(
      "div",
      { class: "screen" },
      el("div", { class: "eyebrow" }, "Background"),
      el("h1", {}, "Where are you starting from?"),
      el(
        "div",
        { class: "card-grid" },
        options.map(([key, name, tagline]) =>
          card({ onClick: () => { S.bg = key; screenAmbition(); } }, el("div", { class: "card-title" }, name), el("div", { class: "card-sub" }, tagline))
        )
      )
    )
  );
}

async function screenAmbition() {
  const options = await api("ambition_options");
  mount(
    el(
      "div",
      { class: "screen" },
      el("div", { class: "eyebrow" }, "Ambition"),
      el("h1", {}, "What are you chasing?"),
      el("p", {}, "This decides what your obituary measures you against. It gates nothing, and it can change later."),
      el(
        "div",
        { class: "card-grid" },
        options.map(([key, name]) => card({ onClick: () => { S.amb = key; screenName(); } }, el("div", { class: "card-title" }, name)))
      )
    )
  );
}

function screenName() {
  const input = el("input", {
    type: "text", placeholder: "Your name", autofocus: "true",
    style: "width:100%;font-family:var(--serif);font-size:20px;background:var(--card);border:1px solid var(--card-border);border-radius:8px;padding:14px 16px;color:var(--ink);margin-bottom:18px;",
  });
  const go = async () => {
    S.name = input.value.trim() || "Your actor";
    const intro = await api("start", [S.bg, S.amb]);
    S.intro = intro;
    S.started = true;
    await screenHub();
  };
  input.addEventListener("keydown", (e) => { if (e.key === "Enter") go(); });
  mount(
    el(
      "div",
      { class: "screen" },
      el("div", { class: "eyebrow" }, "One last thing"),
      el("h1", {}, "What's your name?"),
      input,
      el("div", { class: "btn-row" }, btn("Begin", { primary: true, onClick: go }))
    )
  );
}

// -------------------------------------------------------------- HUB -------

async function screenHub() {
  AUTO.tickStreak = 0;
  if (await api("is_over")) return screenObituary();
  const age = await api("age");
  const standing = await api("standing_summary");
  const quartersLeft = await api("actor_quarters_remaining_this_year");
  const directing = await api("is_directing");
  const directingQuartersLeft = directing ? await api("quarters_remaining_this_year") : null;
  const money = await api("money_status");
  const totalQ = 4;
  const filled = totalQ - quartersLeft;
  S.summary = { age, standing, directing, netWorth: money.net_worth_millions };

  const dots = [];
  for (let i = 0; i < totalQ; i++) dots.push(el("div", { class: "dot" + (i < filled ? " filled" : "") }));

  const actionCards = [];
  if (quartersLeft > 0) {
    actionCards.push(
      el(
        "div",
        { class: "whats-happening" },
        el("div", { class: "eyebrow" }, "Acting career"),
        el("h2", {}, "You have a role offer to review."),
        el("p", {}, "Tap below to see this year's film and TV offers."),
        el("div", { class: "btn-row" }, btn("View offers", { primary: true, onClick: screenOfferBoard }))
      )
    );
  }
  if (!directing) {
    actionCards.push(
      el(
        "div",
        { class: "whats-happening" },
        el("div", { class: "eyebrow" }, "Directing career"),
        el("h2", {}, "Want to try directing?"),
        el("p", {}, "A second, separate career path — it doesn't affect your acting career at all."),
        el("div", { class: "btn-row" }, btn("Start directing", { onClick: async () => {
          const intro = await api("become_director");
          S.summary.directing = true;
          screenReveal(intro, screenDirecting);
        } }))
      )
    );
  } else if (directingQuartersLeft > 0) {
    actionCards.push(
      el(
        "div",
        { class: "whats-happening" },
        el("div", { class: "eyebrow" }, "Directing career"),
        el("h2", {}, `You have ${directingQuartersLeft} directing turn(s) left this year.`),
        el("p", {}, "Check on your projects in development."),
        el("div", { class: "btn-row" }, btn("Go to directing", { onClick: screenDirecting }))
      )
    );
  }
  if (!actionCards.length) {
    actionCards.push(
      el(
        "div",
        { class: "whats-happening" },
        el("div", { class: "eyebrow" }, "This year"),
        el("h2", {}, "Nothing left to do this year."),
        el("p", {}, "You've used up all your time. Ready to move on?"),
        el("div", { class: "btn-row" }, btn("Finish this year", { primary: true, onClick: closeOutYear }))
      )
    );
  } else {
    actionCards.push(el("div", { class: "btn-row" }, btn("Skip ahead to next year", { ghost: true, onClick: closeOutYear })));
  }

  mount(
    el(
      "div",
      { class: "screen" },
      el("div", { class: "calendar" }, el("div", { class: "calendar-dots" }, dots), el("div", { class: "calendar-label" }, `${filled} of ${totalQ} quarters used this year`)),
      actionCards
    )
  );
}

async function closeOutYear() {
  // §7.4 v12 — a directed film no longer resolves the instant it's greenlit; it wraps whenever
  // its own real shoot calendar finishes, which can land here, at year's end, well after you
  // last touched it. Each one (and any festival sale that finally opened) gets its own real
  // reveal card before the year-end summary — never just a passing mention.
  const resolved = await api("end_year");
  await revealResolvedItem(resolved, 0);
}

function revealResolvedItem(resolved, i) {
  if (i >= resolved.length) return checkStrike();
  const item = resolved[i];
  const onward = () => revealResolvedItem(resolved, i + 1);

  if (item.kind === "festival_sale_resolved") {
    const lines = [
      attrLine("What happened", "A festival sale from a year ago finally opened"),
      attrLine("Critics", item.critic_band),
      attrLine("Audience", item.audience_band),
      attrLine("Box office", `$${item.gross_millions.toFixed(1)}M gross`, item.roi >= 1 ? "good" : "bad"),
      attrLine("ROI", `${item.roi.toFixed(2)}x`, item.roi >= 1 ? "good" : "bad"),
    ];
    if (item.box_office_bonus_millions) lines.push(attrLine("Your bonus", `$${item.box_office_bonus_millions.toFixed(2)}M`, "good"));
    mount(
      el(
        "div",
        { class: "screen" },
        el("div", { class: "eyebrow" }, "Festival Sale Opens"),
        el("h1", {}, cap(item.genre)),
        el("div", { class: "info-box attribution-card" }, lines),
        el("div", { class: "btn-row" }, btn("Continue", { primary: true, onClick: onward }))
      )
    );
    return;
  }

  mount(
    el(
      "div",
      { class: "screen" },
      el("div", { class: "eyebrow" }, "A Directed Film Wraps"),
      el("h1", {}, cap(item.genre)),
      el("div", { class: "info-box attribution-card" }, directingResultLines(item)),
      el("div", { class: "btn-row" }, btn("Continue", { primary: true, onClick: () => checkDirectorAwards(onward) }))
    )
  );
}

// A director's own awards campaign (Session.run_director_awards_campaign) — real, tested, and
// already wired into the CLI right after a directed film wraps; the web app never called it at
// all, so a directed credit noticed enough to campaign just... never got the option.
async function checkDirectorAwards(onward) {
  const available = await api("director_awards_campaign_available");
  if (!available) return onward();
  mount(
    el(
      "div",
      { class: "screen pitch-screen" },
      el(
        "div",
        { style: "max-width:400px;" },
        el("h1", {}, "The film was noticed."),
        el("p", {}, "Run an awards campaign for Director?"),
        el(
          "div",
          { class: "btn-row", style: "justify-content:center;" },
          btn("Run it", { primary: true, onClick: () => screenDirectorCampaignSpend(onward) }),
          btn("Skip", { ghost: true, onClick: onward })
        )
      )
    )
  );
}

async function screenDirectorCampaignSpend(onward) {
  const options = await api("campaign_spend_options");
  mount(
    el(
      "div",
      { class: "screen" },
      el("div", { class: "eyebrow" }, "The Campaign"),
      el("h1", {}, "How much do you spend?"),
      el("div", { class: "card-grid" }, options.map(([spend, label]) =>
        card({ onClick: async () => {
          const outcome = await api("run_director_awards_campaign", [], { spend_millions: spend });
          const title = outcome.won ? "You won." : outcome.nominated ? "Nominated." : "No nomination this time.";
          const lines = ["Director", `You spend $${outcome.spend_millions.toFixed(1)}M on the campaign.`];
          // awards.award_win_bonus — same real, one-time Standing bump the actor track's own
          // campaign screen shows, silently dropped here until now.
          if (outcome.won) lines.push(`${cap(outcome.win_bonus_meter)} +${outcome.win_bonus_delta.toFixed(1)}.`);
          screenReveal(title, onward, { lines });
        } }, el("div", { class: "card-title" }, label))
      ))
    )
  );
}

// design/part-10-the-world.md §10.2 — accumulated industry grievance (world.strikes.
// advance_grievance) already ticks every year server-side with zero player-facing presence
// until this: a real, once-per-strike fork with lasting Rolodex consequences either way.
async function checkStrike() {
  const strike = await api("strike_status");
  if (!strike) return screenReckoning();
  const options = await api("strike_choice_options");
  mount(
    el(
      "div",
      { class: "screen pitch-screen" },
      el(
        "div",
        { style: "max-width:420px;" },
        el("div", { class: "eyebrow" }, "Industry-Wide"),
        el("h1", {}, "A strike hits the industry."),
        el("p", {}, `${strike.quarters_remaining} quarter(s), guild-wide. Where do you stand?`),
        el(
          "div",
          { class: "btn-row", style: "justify-content:center;flex-direction:column;align-items:stretch;gap:10px;" },
          options.map(([key, label]) =>
            btn(label, { primary: key === "hold_the_line", onClick: async () => {
              await api("resolve_strike", [key]);
              screenReckoning();
            } })
          )
        )
      )
    )
  );
}

async function screenReckoning() {
  const standing = await api("standing_summary");
  mount(
    el(
      "div",
      { class: "screen pitch-screen" },
      el(
        "div",
        { style: "max-width:420px;" },
        el("div", { class: "eyebrow" }, "Year end"),
        el("h1", {}, `Your reputation now: ${standing}.`),
        el("div", { class: "btn-row", style: "justify-content:center;" }, btn("Continue to next year", { primary: true, onClick: screenHub }))
      )
    )
  );
}

// -------------------------------------------------------- OFFER BOARD -----

let _board = [];

function genreLabel(o) {
  return o.secondary_genre ? `${cap(o.genre)}-${cap(o.secondary_genre)}` : cap(o.genre);
}
function cap(s) { return s ? s[0].toUpperCase() + s.slice(1) : s; }

function formatMoney(millions) {
  if (millions == null) return "";
  return millions < 0 ? `-$${Math.abs(millions).toFixed(1)}M (in debt)` : `$${millions.toFixed(1)}M`;
}
function titleCase(s) { return s ? s.split("_").map(cap).join(" ") : s; }

function listingTags(o) {
  const tags = [];
  if (o.installment_number >= 2) tags.push(el("span", { class: "tag franchise" }, `Sequel · Part ${o.installment_number}`));
  else if (o.installment_number === 1) tags.push(el("span", { class: "tag franchise" }, "New Franchise"));
  if (o.is_animation) tags.push(el("span", { class: "tag" }, "Animated"));
  if (o.project_type === "series") tags.push(el("span", { class: "tag" }, `Series · ${o.n_episodes} ep`));
  if (o.source_material) tags.push(el("span", { class: "tag" }, `From a ${o.source_material.replace("_", " ")}`));
  // Every listing already carries this — Session.director_info's own real relationship/trust
  // data for a director you actually know, silently ignored by the web app until now. An
  // unfamiliar director stays genuinely unfamiliar (no tag), same honest-uncertainty rule every
  // other unknown NPC in this design already follows.
  if (o.director && o.director.known) tags.push(el("span", { class: "tag" }, `Directed by ${o.director.id} (${o.director.relationship})`));
  return tags;
}

async function screenOfferBoard() {
  const board = await api("offer_board");
  _board = board;
  renderOfferBoard();
}

function renderOfferBoard() {
  const actionable = _board.filter((o) => o.available || o.can_audition);
  const deadCount = _board.length - actionable.length;

  mount(
    el(
      "div",
      { class: "screen" },
      el("div", { class: "eyebrow" }, "The Offer Board"),
      el("h1", {}, "This year's offers"),
      deadCount ? el("p", {}, `+${deadCount} more that already came up empty this year.`) : null,
      el(
        "div",
        { class: "card-grid" },
        actionable.map((o) =>
          card(
            { onClick: () => (o.can_audition ? screenAuditionApproach(o) : (o.guaranteed ? screenDeal(o) : screenNegotiateFee(o))) },
            el("div", { class: "card-title" }, `${genreLabel(o)} · ${cap(o.billing)}`),
            el("div", { class: "card-sub" }, o.studio_tagline),
            el("div", { class: "card-meta" },
              el("span", {}, `$${o.budget_millions.toFixed(1)}M budget`),
              o.fee_millions !== undefined ? el("span", {}, `$${o.fee_millions.toFixed(2)}M fee`) : null,
              el("span", {}, `${o.quarters_required}/4 quarters`),
              el("span", {}, o.demand_band + " demand")
            ),
            el("div", { style: "margin-top:8px;" }, ...listingTags(o), o.can_audition ? el("span", { class: "tag audition" }, "Audition") : null)
          )
        )
      ),
      el(
        "div",
        { class: "btn-row" },
        btn("Keep looking", { onClick: async () => { const more = await api("generate_more_listings"); _board = _board.concat(more); renderOfferBoard(); } }),
        _board.some((o) => o.can_audition)
          ? btn("Can't find one? Have your agent make the calls", { onClick: agentFindsRole })
          : null,
        btn("Pass on everything this year", { ghost: true, attrs: { "data-pass-year": "true" }, onClick: async () => {
          const declined = await api("decline_board");
          // Every unaccepted listing quietly resolves through the background industry — most were
          // never real offers and saying so would just bury the player in noise (design/ux's own
          // "silence is a valid screen state"). The one thing worth a beat: a project you actually
          // had a shot at that went on to do real business without you.
          const gutPunch = declined.find((d) => d.roi_band === "a runaway hit" || d.roi_band === "a hit");
          if (gutPunch) {
            screenReveal("One got away.", closeOutYear, {
              lines: [`The ${genreLabel(gutPunch).toLowerCase()} you passed on turned out to be ${gutPunch.roi_band} with critics calling it ${gutPunch.critic_band}.`],
            });
          } else {
            await closeOutYear();
          }
        } }),
        btn("Back to the hub", { ghost: true, onClick: screenHub })
      )
    )
  );
}

async function agentFindsRole() {
  // The "I can't find one myself" fallback: your agent makes ONE call on your behalf — the same
  // "agent" approach a player picking one listing themselves already has. This used to work the
  // WHOLE board in sequence until something landed, silently burning every other open audition
  // (attempted-and-failed) even on a successful outcome — a real design bug: asking your agent to
  // find you one role shouldn't cost you your own shot at every other listing on the board.
  // Always the median-fee option, regardless of agent tier — the safe, ordinary role your guy
  // could realistically land, not the flashiest deal on the board and not a gamble either way.
  const candidates = _board.filter((o) => o.can_audition);
  if (!candidates.length) return renderOfferBoard();
  const sorted = [...candidates].sort((a, b) => a.fee_millions - b.fee_millions);
  const pick = sorted[Math.floor((sorted.length - 1) / 2)];
  mount(el("div", { class: "screen pitch-screen" }, el("div", {}, el("div", { class: "spinner-line" }, "Your agent is making a call…"))));
  const landed = await api("audition", [pick.index, "agent"]);
  pick.can_audition = false;
  pick.available = landed;
  if (landed) return screenAuditionResult(pick, true);
  mount(
    el(
      "div",
      { class: "screen pitch-screen" },
      el(
        "div",
        { style: "max-width:400px;" },
        el("h1", {}, "Nothing came of it."),
        el("p", {}, `${pick.studio_name} passed. Still time to try the rest of the board yourself.`),
        el("div", { class: "btn-row", style: "justify-content:center;" }, btn("Continue", { primary: true, onClick: renderOfferBoard }))
      )
    )
  );
}

async function screenAuditionApproach(listing) {
  const approaches = await api("audition_approach_options");
  mount(
    el(
      "div",
      { class: "screen" },
      el("div", { class: "eyebrow" }, "Audition") ,
      el("h1", {}, `How do you play the ${genreLabel(listing)} audition?`),
      el(
        "div",
        { class: "card-grid" },
        approaches.map(([key, label]) =>
          card({ onClick: async () => {
            const landed = await api("audition", [listing.index, key]);
            listing.can_audition = false;
            listing.available = landed;
            await screenAuditionResult(listing, landed);
          } }, el("div", { class: "card-title" }, label.split("—")[0].trim()), el("div", { class: "card-sub" }, label.split("—")[1] || ""))
        )
      ),
      el("div", { class: "btn-row" }, btn("Back", { ghost: true, onClick: renderOfferBoard }))
    )
  );
}

async function screenAuditionResult(listing, landed) {
  mount(
    el(
      "div",
      { class: "screen pitch-screen" },
      el(
        "div",
        { style: "max-width:400px;" },
        el("h1", {}, landed ? "You got it." : "Didn't land it."),
        el("p", {}, landed
          ? `${listing.studio_name} wants you for the ${genreLabel(listing).toLowerCase()} part.`
          : `${listing.studio_name} went with someone else.`),
        el("div", { class: "btn-row", style: "justify-content:center;" }, btn("Continue", { primary: true, onClick: renderOfferBoard }))
      )
    )
  );
}

// design/part-16-the-team.md §16.8 — the real ask behind negotiated_fee_share()'s own automatic
// roll: one once-only stance, before the Deal screen locks anything in.
async function screenNegotiateFee(listing) {
  const options = await api("negotiation_stance_options");
  mount(
    el(
      "div",
      { class: "screen" },
      el("div", { class: "eyebrow" }, "Before You Sign"),
      el("h1", {}, `$${listing.fee_millions.toFixed(2)}M on the table.`),
      el("p", {}, "Take it, or ask for more?"),
      el(
        "div",
        { class: "card-grid" },
        options.map(([key, label]) =>
          card({ onClick: async () => {
            const result = await api("negotiate_fee", [listing.index, key]);
            if (!result.landed) {
              listing.available = false;
              screenReveal("They pull the offer.", renderOfferBoard, { lines: [result.message] });
              return;
            }
            listing.fee_millions = result.fee_millions;
            if (key === "accept") return screenDeal(listing);
            screenReveal(result.message, () => screenDeal(listing), { lines: [`New number: $${result.fee_millions.toFixed(2)}M.`] });
          } }, el("div", { class: "card-title" }, label))
        )
      ),
      el("div", { class: "btn-row" }, btn("Back", { ghost: true, onClick: renderOfferBoard }))
    )
  );
}

// -------------------------------------------------------------- DEAL ------

async function screenDeal(listing) {
  const approvalsOk = await api("approvals_available");
  const netOk = await api("box_office_bonus_available", ["net_points"]);
  const grossOk = await api("box_office_bonus_available", ["first_dollar_gross"]);
  const merchOk = await api("merchandising_available");
  // A JSON RPC can't pass live callbacks, so screen streaming/festival bid selection isn't wired
  // yet — choose_release() auto-accepts the best bid on its own when no selector is given.
  const state = { approvals: false, bonusType: netOk ? "net_points" : (grossOk ? "first_dollar_gross" : null), wantBonus: false, wantMerch: false };

  function render() {
    const rows = [];
    rows.push(
      card(
        { selected: !state.approvals, onClick: () => { state.approvals = false; render(); } },
        el("div", { class: "card-title" }, "Take the money"),
        el("div", { class: "card-sub" }, `$${listing.fee_millions.toFixed(2)}M, standard billing`)
      )
    );
    if (approvalsOk) {
      rows.push(
        card(
          { selected: state.approvals, onClick: () => { state.approvals = true; render(); } },
          el("div", { class: "card-title" }, "Take less, get more say"),
          el("div", { class: "card-sub" }, "A real cut in fee, script + co-star approval yours")
        )
      );
    }
    const extras = [];
    if (netOk || grossOk) {
      extras.push(
        card(
          { selected: state.wantBonus, onClick: () => { state.wantBonus = !state.wantBonus; render(); } },
          el("div", { class: "card-title" }, "Push for a box-office bonus"),
          el("div", { class: "card-sub" }, grossOk ? "First-dollar gross available — the rarer, bigger ask" : "Net points — once the studio's made whole")
        )
      );
    }
    if (merchOk) {
      extras.push(
        card(
          { selected: state.wantMerch, onClick: () => { state.wantMerch = !state.wantMerch; render(); } },
          el("div", { class: "card-title" }, "Ask for merchandising"),
          el("div", { class: "card-sub" }, "A real royalty share on an animated franchise part")
        )
      );
    }
    mount(
      el(
        "div",
        { class: "screen" },
        el("div", { class: "eyebrow" }, "The Deal"),
        el("h1", {}, `${genreLabel(listing)} — the terms`),
        el("div", { class: "card-grid" }, rows),
        extras.length ? el("div", { class: "divider" }) : null,
        extras.length ? el("div", { class: "card-grid" }, extras) : null,
        el(
          "div",
          { class: "btn-row" },
          btn("Confirm", { primary: true, onClick: async () => {
            const negotiatedFee = await api("choose_deal", [state.approvals], { want_box_office_bonus: state.wantBonus, bonus_type: state.bonusType || "net_points", want_merchandising: state.wantMerch });
            const lines = [state.approvals
              ? `You take $${negotiatedFee.toFixed(2)}M, and script + co-star approval.`
              : `You take the standard $${listing.fee_millions.toFixed(2)}M.`];
            if (state.wantBonus) lines.push("A box-office bonus is on the table too — it pays out if the film earns it.");
            if (state.wantMerch) lines.push("You've secured a merchandising royalty as well.");
            screenReveal("The deal is done.", () => afterDeal(listing), { lines });
          } })
        )
      )
    );
  }
  render();
}

async function afterDeal(listing) {
  await api("accept", [listing.index]);
  AUTO.tickStreak = 0;
  const holdoutOk = await api("holdout_available");
  if (holdoutOk) return screenHoldout();
  await afterHoldout();
}

async function afterHoldout() {
  const mpAvailable = await api("multi_picture_deal_available");
  if (mpAvailable) return screenMultiPictureDeal();
  await screenMarketingPush();
}

// Session.request_marketing_push — a real, tested lever (the studio honors it with the same
// steeply fame-gated influence curve a release-strategy request already carries) already wired
// into the CLI right after the multi-picture deal beat; the web app never called it at all.
function screenMarketingPush() {
  mount(
    el(
      "div",
      { class: "screen pitch-screen" },
      el(
        "div",
        { style: "max-width:400px;" },
        el("h1", {}, "Lobby for a bigger campaign?"),
        el("p", {}, "A real ask, not a guarantee — how far it goes depends on how big a name you already are."),
        el(
          "div",
          { class: "btn-row", style: "justify-content:center;" },
          btn("Push for it", { primary: true, onClick: async () => { await api("request_marketing_push"); await screenScriptNotesOrNext(); } }),
          btn("Leave it", { ghost: true, onClick: screenScriptNotesOrNext })
        )
      )
    )
  );
}

// design/part-06-leverage.md §6.5 — only reachable right after accept()-ing a sequel to a
// franchise you've built real Indispensability in. A real fork, not a forced prompt: passing
// costs nothing (the CLI's own default), holding out risks the part entirely.
async function screenHoldout() {
  mount(
    el(
      "div",
      { class: "screen pitch-screen" },
      el(
        "div",
        { style: "max-width:420px;" },
        el("div", { class: "eyebrow" }, "Leverage"),
        el("h1", {}, "You're indispensable to this franchise now."),
        el("p", {}, "Hold out for more money, or let it go and proceed at the original terms?"),
        el(
          "div",
          { class: "btn-row", style: "justify-content:center;" },
          btn("Hold out", { primary: true, onClick: screenHoldoutPosture }),
          btn("Let it go", { ghost: true, onClick: afterHoldout })
        )
      )
    )
  );
}

async function screenHoldoutPosture() {
  const postures = await api("holdout_posture_options");
  mount(
    el(
      "div",
      { class: "screen" },
      el("div", { class: "eyebrow" }, "The Holdout"),
      el("h1", {}, "How do you make the ask?"),
      el(
        "div",
        { class: "card-grid" },
        postures.map(([key, label]) =>
          card({ onClick: async () => {
            const result = await api("request_holdout", [key]);
            const title = result.paid ? "They paid." : result.recast ? "They called your bluff." : "No movement.";
            const verb = result.exit_type === "recast" ? "recast" : "wrote out";
            const lines = [
              result.paid ? `Your fee just went up ${result.raise_multiplier.toFixed(2)}x.`
                // notoriety_delta is a real Standing hit applied on every recast/write-out — it
                // used to land silently, with only the plain-text message hinting anything happened.
                : result.recast ? `They ${verb} the part out from under you — you're out of the franchise. No project this year. `
                  + `(Notoriety ${result.notoriety_delta >= 0 ? "+" : ""}${result.notoriety_delta.toFixed(1)}.)`
                : "They didn't budge, but you're still in — proceeding at the original terms.",
            ];
            screenReveal(title, result.proceeds ? afterHoldout : closeOutYear, { lines });
          } }, el("div", { class: "card-title" }, label))
        )
      )
    )
  );
}

function screenMultiPictureDeal() {
  mount(
    el(
      "div",
      { class: "screen pitch-screen" },
      el(
        "div",
        { style: "max-width:420px;" },
        el("div", { class: "eyebrow" }, "Future Terms"),
        el("h1", {}, "This studio wants you locked in."),
        el("p", {}, "Several films, at a premium over your quote — right now, before this one even shoots."),
        el(
          "div",
          { class: "btn-row", style: "justify-content:center;" },
          btn("Hear the terms", { primary: true, onClick: screenMultiPictureFilmCount }),
          btn("Not now", { ghost: true, onClick: screenMarketingPush })
        )
      )
    )
  );
}

// leverage/multi_picture_deal.py's own deal_terms — every film pays the same guaranteed floor,
// so the real trade is how long the commitment runs (2-5 films), not the per-film number. The
// web app used to just hardcode 3 and never ask, same gap the CLI had until this pass.
async function screenMultiPictureFilmCount() {
  const previews = await Promise.all([2, 3, 4, 5].map((n) => api("multi_picture_deal_terms", [n])));
  mount(
    el(
      "div",
      { class: "screen" },
      el("div", { class: "eyebrow" }, "Future Terms"),
      el("h1", {}, "How many films?"),
      el("p", {}, "More films means more guaranteed total value, but a longer lock-in before you can renegotiate."),
      el("div", { class: "card-grid" }, previews.map((terms, i) =>
        card({ onClick: async () => {
          await api("sign_multi_picture_deal", [terms.films]);
          await screenMarketingPush();
        } },
          el("div", { class: "card-title" }, `${terms.films} films`),
          el("div", { class: "card-sub" }, `$${terms.per_film_budget_millions.toFixed(1)}M each — $${terms.total_value_millions.toFixed(1)}M total`)
        )
      )),
      el("div", { class: "btn-row" }, btn("Pass", { ghost: true, onClick: screenMarketingPush }))
    )
  );
}

async function screenScriptNotesOrNext() {
  const avail = await api("script_notes_available");
  if (!avail) return screenPrepPalette();
  const options = await api("script_note_options");
  mount(
    el(
      "div",
      { class: "screen" },
      el("div", { class: "eyebrow" }, "Script Notes"),
      el("h1", {}, "You earned a say."),
      el("div", { class: "card-grid" }, options.map(([key, label]) =>
        card({ onClick: async () => { await api("choose_script_note", [key]); screenPrepPalette(); } }, el("div", { class: "card-title" }, label))
      )),
      el("div", { class: "btn-row" }, btn("Skip", { ghost: true, onClick: screenPrepPalette }))
    )
  );
}

// -------------------------------------------------------------- PREP ------

async function screenPrepPalette() {
  // design/ux/03 §3a — six dials, each a slider between two plain-language poles. The engine's
  // own generate_palette() runs inside accept()/choose_deal() already, so this pass shows Prep's
  // METHOD choice (§3b) as the real decision — the palette dial screen itself is a documented
  // future add once Session exposes a player-settable palette, not simulated here with fake data.
  screenPrepMethod();
}

async function screenPrepMethod() {
  const options = await api("prep_options");
  mount(
    el(
      "div",
      { class: "screen" },
      el("div", { class: "eyebrow" }, "Prep"),
      el("h1", {}, "How do you get ready?"),
      el("div", { class: "card-grid" }, options.map(([key, label]) =>
        card({ onClick: async () => { await api("choose_prep", [key]); await screenDirectorRequest(); } }, el("div", { class: "card-title" }, cap(label.replace(/_/g, " "))))
      ))
    )
  );
}

async function screenDirectorRequest() {
  const directors = await api("available_directors");
  if (!directors || directors.length === 0) return screenCostar();
  mount(
    el(
      "div",
      { class: "screen" },
      el("div", { class: "eyebrow" }, "Who's Directing"),
      el("h1", {}, "Call in a favour for someone specific?"),
      el("div", { class: "card-grid" },
        card({ onClick: () => screenCostar() }, el("div", { class: "card-title" }, "Let them assign whoever")),
        ...directors.map((d) =>
          // favour_balance/trust are the same real data the CLI's director_screen already shows —
          // the web version used to drop everything but the relationship band.
          card({ onClick: async () => {
            const message = await api("request_director", [d.id]);
            screenReveal(message, screenCostar);
          } },
            el("div", { class: "card-title" }, `${d.id} (${d.relationship})`),
            el("div", { class: "card-sub" }, `Owes you ${d.favour_balance}, costs ${d.cost}`
              + (d.trust ? ` · ${d.trust.trust_band} (${d.trust.projects_together} film(s) together)` : ""))
          )
        )
      )
    )
  );
}

async function screenCostar() {
  const costars = await api("costar_options");
  if (!costars || costars.length === 0) { await api("choose_orientation", [null, "neutral"]); return screenShoot(); }
  const options = [["__none__", "No one worth centring on this time"], ...costars.map((c) => [c.id, `${c.id} (${c.relationship})`])];
  mount(
    el(
      "div",
      { class: "screen" },
      el("div", { class: "eyebrow" }, "Scene Partner"),
      el("h1", {}, "Who are you playing off of?"),
      el("div", { class: "card-grid" }, options.map(([key, label]) =>
        card({ onClick: async () => {
          if (key === "__none__") { await api("choose_orientation", [null, "neutral"]); return screenShoot(); }
          const orientOptions = await api("orientation_options");
          mount(
            el("div", { class: "screen" },
              el("div", { class: "eyebrow" }, "Scene Partner"),
              el("h1", {}, "How do you play it toward them?"),
              el("div", { class: "card-grid" }, orientOptions.map(([ok, ol]) =>
                card({ onClick: async () => { await api("choose_orientation", [key, ok]); screenShoot(); } }, el("div", { class: "card-title" }, ol))
              ))
            )
          );
        } }, el("div", { class: "card-title" }, label))
      ))
    )
  );
}

// ------------------------------------------------------------- SHOOT ------

async function screenShoot() {
  const positions = await api("position_options");
  const dials = await api("dial_options");
  const episodeLabels = await api("episode_labels");
  const sceneNames = await api("scene_names");
  const steps = [];
  const labels = episodeLabels.length ? episodeLabels : [""];
  for (const epLabel of labels) for (const sceneName of sceneNames) steps.push({ epLabel, sceneName });

  let i = 0;
  async function next() {
    if (i >= steps.length) return afterShoot();
    const { epLabel, sceneName } = steps[i];
    const contrastFilled = i % sceneNames.length;
    mount(
      el(
        "div",
        { class: "screen" },
        el("div", { class: "eyebrow" }, epLabel ? `The Shoot — ${epLabel}` : "The Shoot"),
        el("h1", {}, `Scene — ${sceneName}`),
        el("p", {}, "How do you play it?"),
        el(
          "div",
          { class: "position-choices" },
          positions.map(([key, label]) =>
            card({ onClick: async () => {
              const choices = {};
              for (const [dk] of dials) choices[dk] = key;
              await api("play_scene", [choices]);
              i++;
              next();
            } }, el("div", { class: "card-title" }, label))
          )
        ),
        el("div", { class: "contrast-bar" }, sceneNames.map((_, idx) => el("div", { class: "seg" + (idx < contrastFilled ? " on" : "") })))
      )
    );
  }
  next();
}

async function afterShoot() {
  const preview = await api("rating_preview");
  if (preview.cut_available) return screenRating(preview);
  return screenRelease();
}

async function screenRating(preview) {
  const options = await api("rating_cut_options");
  mount(
    el(
      "div",
      { class: "screen" },
      el("div", { class: "eyebrow" }, "Rating"),
      el("h1", {}, `This one's landing right on the line (${preview.band}).`),
      el("div", { class: "card-grid" }, options.map(([key, label]) =>
        card({ onClick: async () => { await api("choose_rating_stance", [key]); screenRelease(); } }, el("div", { class: "card-title" }, label))
      ))
    )
  );
}

async function screenRelease() {
  // A season's own distribution is already fixed at offer time (role.studio) — there's no real
  // release-strategy request to make, same reason choose_deal()'s box-office bonus is off the
  // table for a series. The CLI already skips straight past this question; the web app used to
  // still ask it every time, a real decision-tree dead end matching nothing the choice affects.
  if (await api("is_series")) {
    const summary = await api("choose_release", ["wide"]);
    return screenSeriesRelease(summary);
  }
  const options = await api("release_options");
  // A rough, budget-only preview of who'd plausibly bid on streaming/festival rights — real
  // numbers (session.py's own streaming_bid_options/festival_bid_options), just not yet
  // quality-adjusted since nobody's seen the film. choose_release() resolves the real offer
  // itself; this is only ever a "here's roughly what's on the table" read before asking.
  const [streamingBids, festivalBids] = await Promise.all([
    api("streaming_bid_options"), api("festival_bid_options"),
  ]);
  const previews = {
    streaming: streamingBids.length
      ? `Roughly $${Math.min(...streamingBids.map((b) => b.payout_millions)).toFixed(1)}M–$${Math.max(...streamingBids.map((b) => b.payout_millions)).toFixed(1)}M, before anyone's seen it.`
      : null,
    festival: festivalBids.length
      ? `${festivalBids.length} plausible buyer(s), up to $${Math.max(...festivalBids.map((b) => b.payout_millions)).toFixed(1)}M — if it's acquired at all.`
      : "No real buyers likely — a real risk this one goes unsold.",
  };
  mount(
    el(
      "div",
      { class: "screen" },
      el("div", { class: "eyebrow" }, "Release Strategy"),
      el("h1", {}, "Your request to the studio"),
      el("p", {}, "It's a request, not a choice — the studio has the final say."),
      el("div", { class: "card-grid" }, options.map(([key, label]) =>
        card({ onClick: async () => { const summary = await api("choose_release", [key]); screenPostRelease(summary); } },
          el("div", { class: "card-title" }, label),
          previews[key] ? el("div", { class: "card-sub" }, previews[key]) : null
        )
      ))
    )
  );
}

function attrLine(label, value, cls) {
  return el("div", { class: "attr-line" }, el("div", { class: "attr-label" }, label), el("div", { class: "attr-value" + (cls ? " " + cls : "") }, value));
}

// A season's own summary dict (Session._choose_release_series) uses different field names than
// a film's (license_value_millions not gross_millions, no release_label, plus n_episodes/
// retention/renewal fields the film path doesn't have) — feeding it through the film-shaped
// screens meant most of this silently failed to render. The CLI's own _print_series_release
// already had a dedicated display; the web app never did.
function screenSeriesRelease(summary) {
  const lines = [
    attrLine("Your work", summary.performance_band),
    attrLine("Critics", summary.critic_band),
    attrLine("Audience", summary.audience_band),
  ];
  if (summary.rating_band) {
    let ratingNote = "";
    if (summary.rating_cut_forced) ratingNote = " — the studio forced a cut for it";
    else if (summary.rating_studio_pressure) ratingNote = " — you held the line against the studio's own push for a cut";
    lines.push(attrLine("Rated", `${summary.rating_band}${ratingNote}`));
  }
  lines.push(attrLine("Budget", `$${summary.budget_millions.toFixed(1)}M`));
  lines.push(attrLine("Marketing", `$${summary.marketing_millions.toFixed(1)}M`));
  if (summary.marketing_push_requested) {
    lines.push(attrLine("Your lobbying", summary.marketing_push_honored ? "Honored" : "Ignored"));
  }
  lines.push(attrLine("License value", `$${summary.license_value_millions.toFixed(1)}M`, summary.roi >= 1 ? "good" : "bad"));
  lines.push(attrLine("ROI", `${summary.roi.toFixed(2)}x`, summary.roi >= 1 ? "good" : "bad"));
  lines.push(attrLine("Retention", `${summary.average_retention_pct.toFixed(0)}% average, ${summary.final_retention_pct.toFixed(0)}% by the finale`));
  if (summary.merchandising_negotiated) {
    lines.push(attrLine("Merchandising", `${summary.merchandising_share_pct}% royalty`));
  }
  if (summary.renewable) {
    const odds = summary.renewal_chance !== null ? `${(summary.renewal_chance * 100).toFixed(0)}%` : "?";
    lines.push(summary.renewed
      ? attrLine("Renewal", `RENEWED — ${odds} odds, and it came through. Locked in for next year.`, "good")
      : attrLine("Renewal", `Not renewed (${odds} odds this time).`));
  }
  mount(
    el(
      "div",
      { class: "screen" },
      el("div", { class: "eyebrow" }, `${summary.studio_name} · ${summary.n_episodes}-Episode Season`),
      el("h1", {}, "Post & Release"),
      el("div", { class: "info-box attribution-card" }, lines),
      el("div", { class: "btn-row" }, btn("Continue", { primary: true, onClick: () => afterRelease(summary) }))
    )
  );
}

function screenPostRelease(summary) {
  const lines = [
    attrLine("Your work", summary.performance_band),
    attrLine("Critics", summary.critic_band),
    attrLine("Audience", summary.audience_band),
    attrLine("Release", summary.release_label),
  ];
  // director_note_choice — whose read on the script actually won this project, shown by the CLI
  // right at the top of its own Post & Release screen; this screen dropped it entirely.
  if (summary.director_note_choice) {
    lines.push(attrLine("Notes", `The director pushed for ${summary.director_note_choice.replace(/_/g, " ")} — it's their film to call`));
  }
  if (summary.studio_overruled) lines.push(attrLine("Studio", `Overruled your ${summary.requested_release} request`));
  if (summary.streaming_buyer) {
    lines.push(attrLine("Buyer", summary.streaming_self_distributed ? "Self-distributed on their own service" : summary.streaming_buyer));
  }
  if (summary.festival_buyer) {
    lines.push(attrLine("Buyer", summary.festival_self_released ? "Kept it and self-released" : summary.festival_buyer));
  }
  mount(
    el(
      "div",
      { class: "screen" },
      el("div", { class: "eyebrow" }, "Post & Release"),
      el("h1", {}, "How it landed"),
      el("div", { class: "info-box attribution-card" }, lines),
      // §3.4 v35 — every number on the next screen is the real, quality-locked projection, but
      // for a festival sale none of it lands on Standing/credits/franchise/trust until the film
      // actually opens at end_year() — showing full box office with no caveat used to read as
      // final when it wasn't.
      summary.festival_sale_pending
        ? el("p", { style: "opacity:0.75;" }, `Sold at the festival — these are the real numbers, but nothing lands until it actually opens in ${summary.expected_release_year}.`)
        : null,
      el("div", { class: "btn-row" }, btn("See the numbers", { ghost: true, onClick: () => screenReleaseDetail(summary) }), btn("Continue", { primary: true, onClick: () => afterRelease(summary) }))
    )
  );
}

function screenReleaseDetail(summary) {
  const lines = [
    attrLine("Budget", `$${summary.budget_millions.toFixed(1)}M`),
    attrLine("Marketing", `$${summary.marketing_millions.toFixed(1)}M`),
  ];
  if (summary.gross_millions > 0) {
    lines.push(attrLine("Box office", `$${summary.gross_millions.toFixed(1)}M gross`, summary.roi >= 1 ? "good" : "bad"));
    lines.push(attrLine("ROI", `${summary.roi.toFixed(2)}x`, summary.roi >= 1 ? "good" : "bad"));
  }
  // weekly_gross/box_office_bonus_type+share_pct/merchandising fields were all real, computed
  // data the CLI's own Post & Release screen already showed — this screen dropped all of them.
  if (summary.weekly_gross && summary.weekly_gross.length) {
    lines.push(attrLine("By week", summary.weekly_gross.map((w, i) => `Wk${i + 1} $${w.toFixed(1)}M`).join("  ")));
  }
  if (summary.box_office_bonus_millions) {
    const typeTag = summary.box_office_bonus_type
      ? ` (${summary.box_office_bonus_type.replace(/_/g, " ")} at ${summary.box_office_bonus_share_pct.toFixed(2)}%)` : "";
    lines.push(attrLine("Your bonus", `$${summary.box_office_bonus_millions.toFixed(2)}M${typeTag}`, "good"));
  }
  if (summary.merchandising_negotiated) {
    lines.push(attrLine("Merchandising", `${summary.merchandising_share_pct}% royalty`));
  }
  mount(
    el(
      "div",
      { class: "screen" },
      el("div", { class: "eyebrow" }, "The Numbers"),
      el("div", { class: "info-box attribution-card" }, lines),
      el("div", { class: "btn-row" }, btn("Continue", { primary: true, onClick: () => afterRelease(summary) }))
    )
  );
}

async function afterRelease(summary) {
  const awardsAvailable = await api("awards_campaign_available");
  if (awardsAvailable) return screenAwards();
  return screenHub();
}

async function screenAwards() {
  const categories = await api("available_award_categories");
  if (!categories || categories.length === 0) return screenHub();
  const labels = {
    lead_drama: "Lead Performance — Drama", lead_comedy: "Lead Performance — Musical/Comedy",
    supporting: "Supporting Performance", ensemble: "Ensemble Cast", breakthrough: "Breakthrough Performance",
    genre_excellence: "Genre Excellence", voice_performance: "Voice Performance",
  };
  mount(
    el(
      "div",
      { class: "screen" },
      el("div", { class: "eyebrow" }, "Awards"),
      el("h1", {}, "That work was noticed."),
      el("div", { class: "card-grid" }, categories.map((c) =>
        card({ onClick: () => (c === "supporting" ? screenCategoryFraud(c, labels) : screenCampaignSpend(c, labels, false)) }, el("div", { class: "card-title" }, labels[c] || c))
      )),
      el("div", { class: "btn-row" }, btn("Skip the campaign", { ghost: true, onClick: screenHub }))
    )
  );
}

// design/part-04-the-actor.md §4.11's own lead-in-supporting play — a real, player-chosen risk
// (Session.run_awards_campaign's own attempt_category_fraud) the web app used to just hardcode
// off, silently taking the choice away from anyone who picked Supporting.
function screenCategoryFraud(category, labels) {
  mount(
    el(
      "div",
      { class: "screen pitch-screen" },
      el(
        "div",
        { style: "max-width:420px;" },
        el("div", { class: "eyebrow" }, "The Category Play") ,
        el("h1", {}, "Campaign it as Supporting?"),
        el("p", {}, "It's really a lead performance — better odds this way, but real risk if the trades call it out."),
        el(
          "div",
          { class: "btn-row", style: "justify-content:center;" },
          btn("Play it straight", { onClick: () => screenCampaignSpend(category, labels, false) }),
          btn("Campaign it as Supporting", { primary: true, onClick: () => screenCampaignSpend(category, labels, true) })
        )
      )
    )
  );
}

// awards.CAMPAIGN_COST_LO/HI's own real range — run_awards_campaign now actually deducts this
// from net worth and it moves BuzzScore by a real amount (awards._campaign_spend_scaled's fix),
// so how much to spend is a genuine tradeoff, not a parameter the web app never let anyone set.
async function screenCampaignSpend(category, labels, attemptFraud) {
  const options = await api("campaign_spend_options");
  mount(
    el(
      "div",
      { class: "screen" },
      el("div", { class: "eyebrow" }, "The Campaign"),
      el("h1", {}, "How much do you spend?"),
      el("div", { class: "card-grid" }, options.map(([spend, label]) =>
        card({ onClick: () => launchCampaign(category, labels, attemptFraud, spend) }, el("div", { class: "card-title" }, label))
      ))
    )
  );
}

async function launchCampaign(category, labels, attemptFraud, spend) {
  const outcome = await api("run_awards_campaign", [category], { spend_millions: spend, attempt_category_fraud: attemptFraud });
  const lines = [`You spend $${outcome.spend_millions.toFixed(1)}M on the campaign.`];
  if (outcome.narrative_bonus) {
    // awards.awards.narrative_bonus — a real story the industry is telling about you this season
    // ("the comeback," "she's due"), worth real BuzzScore points either way. Never shown before.
    const sign = outcome.narrative_bonus > 0 ? "+" : "";
    lines.push(`There's a real story around you this season: ${sign}${outcome.narrative_bonus.toFixed(0)} points of buzz.`);
  }
  if (outcome.category_fraud_attempted) {
    // category_fraud's own Notoriety cost lands on Standing the instant you're caught, but the
    // magnitude itself never made it back to this screen until now.
    lines.push(outcome.category_fraud_caught
      ? `The category play got noticed. It's a story now, not just a campaign (Notoriety ${outcome.category_fraud_notoriety_delta >= 0 ? "+" : ""}${outcome.category_fraud_notoriety_delta.toFixed(1)}).`
      : "Nobody called it out.");
  }
  // awards.award_win_bonus — a real, one-time Standing bump on a win, applied every time but
  // never named/quantified for the player until now.
  if (outcome.won) lines.push(`${cap(outcome.win_bonus_meter)} +${outcome.win_bonus_delta.toFixed(1)}.`);
  mount(
    el("div", { class: "screen pitch-screen" }, el("div", { style: "max-width:400px;" },
      el("h1", {}, outcome.won ? "You won." : outcome.nominated ? "Nominated." : "No nomination this time."),
      el("p", {}, labels[category] || category),
      ...lines.map((l) => el("p", {}, l)),
      el("div", { class: "btn-row", style: "justify-content:center;" }, btn("Continue", { primary: true, onClick: screenHub }))
    ))
  );
}

// ----------------------------------------------------------- DIRECTING ----

async function screenDirecting() {
  // A real, pushed interrupt — same rule design/ux/05 gives the acting side's hire offers.
  const offer = await api("check_for_hire_offer");
  if (offer) return screenHireOffer(offer);

  const status = await api("director_status");
  const remaining = await api("quarters_remaining_this_year");
  if (remaining <= 0) return screenHub();

  if (!status.projects.length) return screenPitchProject(status);

  // A shooting project has nothing left for a dev-action quarter to do — the engine safely
  // no-ops if you try (Session.advance_directing() on a shooting project), but it still spends
  // the quarter for zero effect, which reads as a real bug to a player who clicked it by
  // accident. Show it, but don't let it eat a quarter: no action for it until it wraps.
  const workable = status.projects.filter((p) => !p.shooting);
  const shooting = status.projects.filter((p) => p.shooting);

  if (!workable.length && !shooting.length) return screenPitchProject(status);

  mount(
    el(
      "div",
      { class: "screen" },
      el("div", { class: "eyebrow" }, "Directing"),
      el("h1", {}, `${cap(status.standing)} · ${status.credits} credit(s) · Legibility: ${status.signature_legibility_band}${status.late_style ? " · Late style" : ""}`),
      // director.development's own bankability/cadence inputs — real numbers the studio is
      // already weighing against you, silently dropped by this screen until now.
      el("p", { class: "card-sub" }, `Trailing ROI: ${status.trailing_roi}x`
        + (status.next_release_cadence_penalty > 0
          ? ` · Release pace is catching up with you — next film's critic score takes a -${status.next_release_cadence_penalty} hit if you release again this soon.`
          : "")),
      el(
        "div",
        { class: "card-grid" },
        workable.map((p) =>
          card(
            { onClick: () => screenDevQuarter(p.index) },
            el("div", { class: "card-title" }, `${cap(p.genre)} · $${p.budget_ask.toFixed(0)}M${p.is_animation ? " · Animated" : ""}`),
            el("div", { class: "card-sub" }, `Momentum: ${p.momentum_band} · ${p.quarters_in_dev} quarter(s) in · ${p.attachments.length} attached${p.frozen ? " · in the drawer" : ""}`)
          )
        ),
        shooting.map((p) =>
          card(
            { disabled: true },
            el("div", { class: "card-title" }, `${cap(p.genre)} · $${p.budget_ask.toFixed(0)}M`),
            el("div", { class: "card-sub" }, `In production — ${p.quarters_remaining_in_shoot ?? "?"} quarter(s) left. Nothing to do here yet.`)
          )
        )
      ),
      !workable.length ? el("p", {}, "Everything in your slate is already shooting — check back once one wraps.") : null,
      el(
        "div",
        { class: "btn-row" },
        status.can_start_new_project ? btn(`Pitch another (${status.projects.length}/${status.max_projects})`, { onClick: () => screenPitchProject(status) }) : null,
        status.projects.length ? btn("Manage your slate", { ghost: true, onClick: () => screenManageSlate(status) }) : null,
        btn("Back to the hub", { ghost: true, onClick: screenHub })
      )
    )
  );
}

function screenManageSlate(status) {
  mount(
    el(
      "div",
      { class: "screen" },
      el("div", { class: "eyebrow" }, "Manage Your Slate"),
      el("h1", {}, "Walk away from a project?"),
      el("p", {}, "No cost, no roll — it just frees up the slot. Different from putting one in the drawer, which keeps the slot in case it's worth reviving later."),
      el(
        "div",
        { class: "card-grid" },
        status.projects.map((p) =>
          el(
            "div",
            { class: "info-box" },
            el("div", { class: "card-title" }, `${cap(p.genre)} · $${p.budget_ask.toFixed(0)}M`),
            el("div", { class: "card-sub" }, p.shooting ? `In production — ${p.quarters_remaining_in_shoot ?? "?"} quarter(s) left` : `Momentum: ${p.momentum_band}${p.frozen ? " · in the drawer" : ""}`),
            el(
              "div",
              { class: "btn-row", style: "margin-top:10px;" },
              btn("Scrap this project", { onClick: async () => { await api("scrap_directing_project", [p.index]); screenDirecting(); } })
            )
          )
        )
      ),
      el("div", { class: "btn-row" }, btn("Back", { ghost: true, onClick: screenDirecting }))
    )
  );
}

async function screenHireOffer(offer) {
  mount(
    el(
      "div",
      { class: "screen pitch-screen" },
      el(
        "div",
        { style: "max-width:420px;" },
        el("div", { class: "eyebrow" }, "A Studio Calls"),
        el("h1", {}, `${offer.studio_name} wants you for a ${offer.genre} picture.`),
        el("p", {}, `$${offer.budget_millions.toFixed(0)}M. Skips development hell entirely — but they hold final cut by default.`),
        el(
          "div",
          { class: "btn-row", style: "justify-content:center;" },
          btn("Take it", { primary: true, onClick: async () => { const result = await api("accept_hire_offer"); screenDirectingResult(result); } }),
          btn("Pass", { ghost: true, onClick: async () => { await api("decline_hire_offer"); screenDirecting(); } })
        )
      )
    )
  );
}

// design/part-09's own franchise-aware directing pitch (§7.4 v27) — sequel/reboot/spin-off
// pitching off the same shared franchise pool the actor track uses. The web app used to only
// ever offer an original idea; the CLI already has this full flow.
async function screenPitchProject(status) {
  const [franchises, reboots, spinoffs] = await Promise.all([
    api("directing_franchise_options"), api("directing_reboot_options"), api("directing_spinoff_options"),
  ]);
  const options = [{ kind: "original", label: "An original idea — nothing built-in" }];
  for (const f of franchises) {
    options.push({ kind: "sequel", id: f.id, genre: f.genre,
      label: `Sequel — ${cap(f.genre)} (installment #${f.installment_number}, ${f.years_since_last}y since the last one)` });
  }
  for (const f of reboots) {
    options.push({ kind: "reboot", id: f.franchise_id, genre: f.genre,
      label: `Reboot — ${cap(f.genre)} (dormant ${f.years_dormant}y, peak indispensability ${f.peak_indispensability})` });
  }
  for (const f of spinoffs) {
    options.push({ kind: "spinoff", id: f.franchise_id, genre: f.genre,
      label: `Spin-off — ${cap(f.genre)} (indispensability ${f.indispensability})` });
  }
  if (options.length === 1) return screenPitchGenre(null, null);
  mount(
    el(
      "div",
      { class: "screen" },
      el("div", { class: "eyebrow" }, "Pitch a Project"),
      el("h1", {}, "What are you pitching?"),
      el("div", { class: "card-grid" }, options.map((o) =>
        card({ onClick: () => handlePitchKind(o) }, el("div", { class: "card-title" }, o.label))
      )),
      el("div", { class: "btn-row" }, btn("Back", { ghost: true, onClick: screenDirecting }))
    )
  );
}

async function handlePitchKind(o) {
  if (o.kind === "original") return screenPitchGenre(null, null);
  if (o.kind === "sequel") return screenPitchCastDecision(o.id, o.genre);
  if (o.kind === "reboot") {
    const ok = await api("pitch_reboot", [o.id]);
    if (!ok) return screenReveal("The studio passed on reviving it.", screenDirecting, { lines: ["Maybe later."] });
    return screenPitchGenre(o.id, o.genre);
  }
  if (o.kind === "spinoff") {
    const newId = await api("launch_directing_spinoff", [o.id]);
    if (!newId) return screenReveal("Not enough indispensability in that property yet.", screenDirecting);
    return screenPitchGenre(newId, o.genre);
  }
}

function screenPitchCastDecision(franchiseId, genre) {
  mount(
    el(
      "div",
      { class: "screen" },
      el("div", { class: "eyebrow" }, "The Returning Cast"),
      el("h1", {}, "Recast, write them out, or keep them as-is?"),
      el(
        "div",
        { class: "btn-row" },
        btn("Keep them", { primary: true, onClick: () => screenPitchGenre(franchiseId, genre, null) }),
        btn("Recast the lead", { onClick: () => screenPitchGenre(franchiseId, genre, "recast") }),
        btn("Write them out", { onClick: () => screenPitchGenre(franchiseId, genre, "write_out") })
      )
    )
  );
}

async function screenPitchGenre(franchiseId, forcedGenre, castDecision) {
  if (forcedGenre) return screenPitchBudget(forcedGenre, franchiseId, castDecision);
  const genres = await api("director_genre_options");
  mount(
    el(
      "div",
      { class: "screen" },
      el("div", { class: "eyebrow" }, "Pitch a Project"),
      el("h1", {}, "Pick a genre"),
      el("div", { class: "card-grid" }, genres.map(([key, label]) =>
        card({ onClick: () => screenPitchBudget(key, franchiseId, castDecision) }, el("div", { class: "card-title" }, label))
      )),
      el("div", { class: "btn-row" }, btn("Back", { ghost: true, onClick: screenDirecting }))
    )
  );
}

async function screenPitchBudget(genre, franchiseId, castDecision) {
  const tiers = await api("director_budget_tier_options");
  mount(
    el(
      "div",
      { class: "screen" },
      el("div", { class: "eyebrow" }, "Pitch a Project"),
      el("h1", {}, "Pick a budget tier"),
      el("div", { class: "card-grid" }, tiers.map(([key, label]) =>
        card({ onClick: () => screenPitchAnimation(genre, key, franchiseId, castDecision) }, el("div", { class: "card-title" }, label))
      ))
    )
  );
}

function screenPitchAnimation(genre, tier, franchiseId, castDecision) {
  mount(
    el(
      "div",
      { class: "screen" },
      el("div", { class: "eyebrow" }, "Pitch a Project"),
      el("h1", {}, "Animated, not live-action?"),
      el("p", {}, "A longer production schedule at the same budget, but a real rating discount and a different reception curve."),
      el(
        "div",
        { class: "btn-row" },
        btn("Live-action", { primary: true, onClick: () => screenPitchSelfFinance(genre, tier, false, franchiseId, castDecision) }),
        btn("Animated", { onClick: () => screenPitchSelfFinance(genre, tier, true, franchiseId, castDecision) })
      )
    )
  );
}

function screenPitchSelfFinance(genre, tier, isAnimation, franchiseId, castDecision) {
  mount(
    el(
      "div",
      { class: "screen" },
      el("div", { class: "eyebrow" }, "Pitch a Project"),
      el("h1", {}, "Go fully independent?"),
      el("p", {}, "No studio, no development runway — your next move resolves the film outright, on your own money."),
      el(
        "div",
        { class: "btn-row" },
        btn("Studio-backed", { primary: true, onClick: () => finishPitch(genre, tier, isAnimation, false, franchiseId, castDecision) }),
        btn("Self-financed", { onClick: () => finishPitch(genre, tier, isAnimation, true, franchiseId, castDecision) })
      )
    )
  );
}

async function finishPitch(genre, tier, isAnimation, selfFinanced, franchiseId, castDecision) {
  const ok = await api("start_directing_project", [genre, tier], {
    self_financed: selfFinanced, is_animation: isAnimation, franchise_id: franchiseId || null, cast_decision: castDecision || null,
  });
  if (!ok) return screenDirecting();
  const status = await api("director_status");
  const proj = status.projects[status.projects.length - 1];
  await screenPitchNoteAndRelease(proj.index);
}

async function screenPitchNoteAndRelease(index) {
  const notes = await api("director_script_note_options");
  mount(
    el(
      "div",
      { class: "screen" },
      el("div", { class: "eyebrow" }, "In the Slate"),
      el("h1", {}, "Your notes pass on the script"),
      el("div", { class: "card-grid" }, notes.map(([key, label]) =>
        card({ onClick: async () => { await api("choose_director_script_note_action", [index, key]); screenPitchReleaseAsk(index); } }, el("div", { class: "card-title" }, label))
      ))
    )
  );
}

async function screenPitchReleaseAsk(index) {
  const options = await api("director_release_options");
  mount(
    el(
      "div",
      { class: "screen" },
      el("div", { class: "eyebrow" }, "In the Slate"),
      el("h1", {}, "How do you want this released, if it lands?"),
      el("div", { class: "card-grid" }, options.map(([key, label]) =>
        card({ onClick: async () => { await api("request_director_release_strategy", [index, key]); screenPitchMarketingPush(index); } }, el("div", { class: "card-title" }, label))
      ))
    )
  );
}

// Session.request_director_marketing_push_action — the director-side mirror of the actor's own
// marketing-push ask, set pre-emptively at pitch time (the project may not greenlight for years);
// already wired into the CLI's pitch flow, the web app never called it at all.
function screenPitchMarketingPush(index) {
  mount(
    el(
      "div",
      { class: "screen pitch-screen" },
      el(
        "div",
        { style: "max-width:400px;" },
        el("div", { class: "eyebrow" }, "In the Slate"),
        el("h1", {}, "Lobby for a bigger campaign, if it lands?"),
        el(
          "div",
          { class: "btn-row", style: "justify-content:center;" },
          btn("Push for it", { primary: true, onClick: async () => { await api("request_director_marketing_push_action", [index]); screenPitchCasting(index); } }),
          btn("Leave it", { ghost: true, onClick: () => screenPitchCasting(index) })
        )
      )
    )
  );
}

async function screenPitchCasting(index) {
  const options = await api("director_casting_options");
  mount(
    el(
      "div",
      { class: "screen" },
      el("div", { class: "eyebrow" }, "In the Slate"),
      el("h1", {}, "Casting, if it lands"),
      el("div", { class: "card-grid" }, options.map(([key, label]) =>
        card({ onClick: async () => { await api("choose_director_casting_action", [index, key]); screenPitchShootStyle(index); } }, el("div", { class: "card-title" }, label))
      ))
    )
  );
}

async function screenPitchShootStyle(index) {
  const options = await api("director_shoot_style_options");
  mount(
    el(
      "div",
      { class: "screen" },
      el("div", { class: "eyebrow" }, "In the Slate"),
      el("h1", {}, "Shooting style, if it lands"),
      el("div", { class: "card-grid" }, options.map(([key, label]) =>
        card({ onClick: async () => { await api("choose_director_shoot_style_action", [index, key]); screenPitchSignature(index); } }, el("div", { class: "card-title" }, label))
      ))
    )
  );
}

async function screenPitchSignature(index) {
  // §7.8 — Signature: three real dials (visual style, tonal register, thematic focus), each
  // defaulting to wherever the director's own Signature already sits, so leaving it alone keeps
  // making the same kind of film; picking something else is the deliberate register-break.
  const status = await api("director_status");
  const visual = await api("director_visual_style_options");
  const tonal = await api("director_tonal_register_options");
  const thematic = await api("director_thematic_focus_options");

  async function step(options, defaultKey, apiMethod, title, nextFn) {
    mount(
      el(
        "div",
        { class: "screen" },
        el("div", { class: "eyebrow" }, "In the Slate"),
        el("h1", {}, title),
        el("div", { class: "card-grid" }, options.map(([key, label]) =>
          card({ selected: key === defaultKey, onClick: async () => { await api(apiMethod, [index, key]); nextFn(); } }, el("div", { class: "card-title" }, label))
        ))
      )
    );
  }
  step(visual, status.signature_top_visual_style, "choose_director_visual_style_action", "Visual style, if it lands", () =>
    step(tonal, status.signature_top_tonal_register, "choose_director_tonal_register_action", "Tonal register, if it lands", () =>
      step(thematic, status.signature_top_thematic_focus, "choose_director_thematic_focus_action", "Thematic focus, if it lands", screenDirecting)
    )
  );
}

async function screenDevQuarter(index) {
  // director_deal_available is standing-agnostic (just "is there a studio fee to negotiate at
  // all") — the box-office bonus push specifically is Standing-gated. A fresh director clears the
  // former long before the latter; nesting the fee ask inside the bonus check used to make it
  // unreachable for most of a director's early career. Open the Deal screen whenever there's
  // anything at all to negotiate, and let it show only the options actually on the table.
  const backendOk = await api("director_deal_available", [index]);
  if (!backendOk) return screenDevAction(index);
  const netOk = await api("director_box_office_bonus_available", ["net_points"]);
  const grossOk = await api("director_box_office_bonus_available", ["first_dollar_gross"]);
  screenDirectorBackendDeal(index, grossOk ? "first_dollar_gross" : "net_points", netOk || grossOk);
}

function screenDirectorBackendDeal(index, bonusType, bonusAvailable) {
  mount(
    el(
      "div",
      { class: "screen pitch-screen" },
      el(
        "div",
        { style: "max-width:420px;" },
        el("div", { class: "eyebrow" }, "The Deal"),
        el("h1", {}, "This project's deal"),
        el("p", {}, bonusAvailable
          ? "Trade your fee down to the studio's floor for a real box-office bonus, or negotiate your base fee directly."
          : "Negotiate your base fee directly — no box-office bonus is on the table yet."),
        el(
          "div",
          { class: "btn-row", style: "justify-content:center;" },
          bonusAvailable ? btn("Push for a box-office bonus", { primary: true, onClick: async () => {
            const result = await api("push_director_deal_for_backend", [index, bonusType]);
            // fee_share_pct/bonus_share_pct are the real negotiated numbers — the CLI's own print
            // already shows both; this screen used to drop them for a vague "it's on the table."
            const lines = result.granted
              ? [`Fee down to ${result.fee_share_pct}% of budget, ${bonusType === "first_dollar_gross" ? "first-dollar gross" : "net points"} at ${result.bonus_share_pct}%.`]
              : ["They won't budge on this one."];
            screenReveal(result.granted ? "Deal struck." : "No deal.", () => screenDevAction(index), { lines });
          } }) : null,
          btn("Negotiate your base fee instead", { primary: !bonusAvailable, onClick: () => screenNegotiateDirectorFee(index) }),
          btn("Leave it", { ghost: true, onClick: () => screenDevAction(index) })
        )
      )
    )
  );
}

// design/part-16-the-team.md §16.8 — the director-side mirror of screenNegotiateFee: the
// studio-backed base fee start_development() already auto-negotiated, pushed by hand instead.
async function screenNegotiateDirectorFee(index) {
  const options = await api("negotiation_stance_options");
  mount(
    el(
      "div",
      { class: "screen" },
      el("div", { class: "eyebrow" }, "Your Fee"),
      el("h1", {}, "How do you make the ask?"),
      el(
        "div",
        { class: "card-grid" },
        options.map(([key, label]) =>
          card({ onClick: async () => {
            const result = await api("negotiate_director_fee", [index, key]);
            if (!result.granted) {
              screenReveal("No deal.", () => screenDevAction(index), { lines: [result.message || "That's already been settled."] });
              return;
            }
            if (!result.landed) {
              screenReveal("They walk.", screenDirecting, { lines: [result.message] });
              return;
            }
            const lines = key === "accept" ? [] : [`New cut: ${result.fee_share_pct}% of budget.`];
            screenReveal(result.message, () => screenDevAction(index), { lines });
          } }, el("div", { class: "card-title" }, label))
        )
      )
    )
  );
}

async function screenDevAction(index) {
  const options = await api("director_dev_action_options");
  mount(
    el(
      "div",
      { class: "screen" },
      el("div", { class: "eyebrow" }, "Development Hell"),
      el("h1", {}, "This quarter's move"),
      el("div", { class: "card-grid" }, options.map(([key, label]) =>
        card({ onClick: async () => {
          if (key === "attach_star") return screenAttachStar(index);
          if (key === "option_adaptation") return screenAdaptationSource(index);
          if (key === "rewrite") return screenRewriteIntensity(index);
          if (key === "self_finance") return screenSelfFinanceStance(index);
          if (key === "call_in_favour") return screenFavourSize(index);
          const result = await api("advance_directing", [index, key]);
          screenDirectingResult(result);
        } }, el("div", { class: "card-title" }, label))
      ))
    )
  );
}

async function screenFavourSize(index) {
  const options = await api("favour_size_options");
  mount(
    el(
      "div",
      { class: "screen" },
      el("div", { class: "eyebrow" }, "Calling It In"),
      el("h1", {}, "How big an ask?"),
      el("div", { class: "card-grid" }, options.map(([key, label]) =>
        card({ onClick: async () => {
          await api("choose_favour_size", [key]);
          const result = await api("advance_directing", [index, "call_in_favour"]);
          screenDirectingResult(result);
        } }, el("div", { class: "card-title" }, label))
      ))
    )
  );
}

async function screenSelfFinanceStance(index) {
  const options = await api("self_finance_stance_options");
  mount(
    el(
      "div",
      { class: "screen" },
      el("div", { class: "eyebrow" }, "Buying It Out"),
      el("h1", {}, "How do you make the ask?"),
      el("div", { class: "card-grid" }, options.map(([key, label]) =>
        card({ onClick: async () => {
          await api("choose_self_finance_stance", [key]);
          const result = await api("advance_directing", [index, "self_finance"]);
          screenDirectingResult(result);
        } }, el("div", { class: "card-title" }, label))
      ))
    )
  );
}

async function screenRewriteIntensity(index) {
  const options = await api("rewrite_intensity_options");
  mount(
    el(
      "div",
      { class: "screen" },
      el("div", { class: "eyebrow" }, "The Rewrite"),
      el("h1", {}, "How hard do you push the draft?"),
      el("div", { class: "card-grid" }, options.map(([key, label]) =>
        card({ onClick: async () => {
          await api("choose_rewrite_intensity", [key]);
          const result = await api("advance_directing", [index, "rewrite"]);
          screenDirectingResult(result);
        } }, el("div", { class: "card-title" }, label))
      ))
    )
  );
}

async function screenAttachStar(index) {
  const targets = await api("attach_star_target_options");
  const types = await api("attach_star_type_options");
  mount(
    el(
      "div",
      { class: "screen" },
      el("div", { class: "eyebrow" }, "Attach Someone"),
      el("h1", {}, "Who are you going after?"),
      el("div", { class: "card-grid" }, targets.map((t) =>
        card({ onClick: () => {
          mount(
            el("div", { class: "screen" },
              el("div", { class: "eyebrow" }, "Attach Someone"),
              el("h1", {}, "Why attach them?"),
              el("div", { class: "card-grid" }, types.map(([tk, tl]) =>
                card({ onClick: async () => {
                  await api("choose_attach_star_target", [t.id, tk]);
                  const result = await api("advance_directing", [index, "attach_star"]);
                  screenDirectingResult(result);
                } }, el("div", { class: "card-title" }, tl))
              ))
            )
          );
        } }, el("div", { class: "card-title" }, t.label), el("div", { class: "card-sub" }, `${t.relationship} · bankability ~${t.bankability.toFixed(0)}`))
      ))
    )
  );
}

async function screenAdaptationSource(index) {
  const sources = await api("adaptation_source_type_options");
  mount(
    el(
      "div",
      { class: "screen" },
      el("div", { class: "eyebrow" }, "Option an Adaptation"),
      el("h1", {}, "What's the source?"),
      el("div", { class: "card-grid" }, sources.map(([key, label]) =>
        card({ onClick: async () => {
          await api("choose_adaptation_source_type", [key]);
          screenAdaptationOffer(index);
        } }, el("div", { class: "card-title" }, label))
      ))
    )
  );
}

// director.development.adaptation_option_cost/adaptation_momentum's own real trade — how much of
// the source's going rate you actually offer — the web app used to just hardcode 50% and never
// ask; the CLI already lets the player pick a real number here.
async function screenAdaptationOffer(index) {
  const tiers = [
    [0.2, "Low-ball it — cheap, barely moves momentum"],
    [0.5, "Offer the going rate — a fair, middling ask"],
    [0.9, "Pay a premium — expensive, but it really pulls momentum"],
  ];
  mount(
    el(
      "div",
      { class: "screen" },
      el("div", { class: "eyebrow" }, "The Offer"),
      el("h1", {}, "How much do you offer for the rights?"),
      el("div", { class: "card-grid" }, tiers.map(([fraction, label]) =>
        card({ onClick: async () => {
          await api("choose_adaptation_licensing_fraction", [fraction]);
          const result = await api("advance_directing", [index, "option_adaptation"]);
          screenDirectingResult(result);
        } }, el("div", { class: "card-title" }, label))
      ))
    )
  );
}

function directingResultLines(result) {
  const lines = [];
  if (result.self_finance_acquired) {
    lines.push(result.self_finance_released_free
      ? attrLine("Result", "The studio let it go — entirely yours now, no strings attached", "good")
      : attrLine("Result", `Bought the studio out for $${result.self_finance_cost_paid.toFixed(1)}M`, "good"));
  } else if (result.self_finance_could_not_afford) {
    lines.push(attrLine("Result", `They want $${result.self_finance_buyout_cost.toFixed(1)}M — you don't have it, still theirs`, "bad"));
  } else if (result.greenlit && result.resolved) {
    lines.push(attrLine("Result", "Greenlit and wrapped", "good"));
    if (result.installment_number >= 2) lines.push(attrLine("Franchise", `Installment #${result.installment_number}`));
    else if (result.installment_number === 1) lines.push(attrLine("Franchise", "The first installment — a new one, starting here"));
    lines.push(attrLine("Critics", result.critic_band));
    lines.push(attrLine("Audience", result.audience_band));
    lines.push(attrLine("Box office", result.roi_band, result.roi >= 1 ? "good" : "bad"));
    if (result.gross_millions !== undefined) lines.push(attrLine("Gross", `$${result.gross_millions.toFixed(1)}M`));
    if (result.director_income_millions) lines.push(attrLine(result.self_financed ? "Your net proceeds" : "Your fee", `$${result.director_income_millions.toFixed(1)}M`, "good"));
    if (result.reinvention) lines.push(attrLine("Signature", "A real reinvention — critics call it a deliberate departure", "good"));
    // casting_choice/release_overruled+requested_release/marketing_push_* were all real fields
    // the CLI's own directed-film-wraps screen already showed; this shared renderer dropped them.
    if (result.casting_choice) lines.push(attrLine("Cast via", result.casting_choice.replace(/_/g, " ")));
    if (result.shoot_style) lines.push(attrLine("Shot", result.shoot_style.replace(/_/g, " ")));
    if (result.release_label) {
      lines.push(attrLine("Release", result.release_label
        + (result.release_overruled ? ` (you asked for ${result.requested_release} — overruled)` : "")));
    }
    if (result.marketing_push_requested) {
      lines.push(attrLine("Your lobbying", result.marketing_push_honored ? "Honored" : "Ignored"));
    }
    // §7.11 — "playing both": whether the player cast themselves in their own film, and whether
    // a high-Prestige flop on that self-cast lead read as a real act of hubris. Silently computed
    // and dropped until now.
    if (result.self_cast) {
      lines.push(attrLine("Casting", "You cast yourself in it", result.vanity_penalty_applied ? "bad" : undefined));
      if (result.vanity_penalty_applied) lines.push(attrLine("Word around town", "Vanity project — and it showed", "bad"));
    }
    if (result.schedule_overage_pct > 0.15) {
      lines.push(attrLine("Schedule", `Ran ${Math.round(result.schedule_overage_pct * 100)}% over — the studio noticed`, "bad"));
    }
  } else if (result.greenlit) {
    lines.push(attrLine("Result", "Cameras rolling", "good"));
    if (result.quarters_remaining_in_shoot !== null && result.quarters_remaining_in_shoot !== undefined) {
      lines.push(attrLine("Time left", `${result.quarters_remaining_in_shoot} quarter(s)`));
    }
  } else if (result.blocked_on_money) {
    lines.push(attrLine("Result", `$${result.shortfall.toFixed(1)}M short — can't self-finance yet`, "bad"));
  } else if (result.dead) {
    lines.push(attrLine("Result", "Died in development hell", "bad"));
  } else if (result.frozen) {
    lines.push(attrLine("Result", "Shelved in the drawer"));
  } else {
    lines.push(attrLine("Momentum", result.momentum_band));
  }
  for (const e of result.limbo_events || []) {
    lines.push(attrLine("Limbo", e.kind.replace(/_/g, " ")));
  }
  // Both real, computed consequences (director.development's own attachment-offer/adaptation-cost
  // math) that the CLI's _print_directing_result already surfaces — this shared renderer used to
  // silently drop them.
  if (result.attachment_offer_accepted !== null && result.attachment_offer_accepted !== undefined) {
    lines.push(attrLine("Attachment", result.attachment_offer_accepted ? "They said yes — attached" : "They passed on it"));
    if (result.attach_star_favour_spent > 0) {
      lines.push(attrLine("Favour called in", `${result.attach_star_favour_spent} for the Loyal/Ally discount`));
    }
  }
  if (result.dropped_attachments && result.dropped_attachments.length) {
    lines.push(attrLine("Lost the attachment", `${result.dropped_attachments.join(", ")} — it took too long, they had somewhere else to be`, "bad"));
  }
  if (result.adaptation_cost_added_to_budget > 0) {
    lines.push(attrLine("Adaptation option", `+$${result.adaptation_cost_added_to_budget.toFixed(1)}M to the budget`));
  }
  return lines;
}

function screenDirectingResult(result) {
  mount(
    el(
      "div",
      { class: "screen" },
      el("div", { class: "eyebrow" }, "This Quarter"),
      el("div", { class: "info-box attribution-card" }, directingResultLines(result)),
      el("div", { class: "btn-row" }, btn("Continue", { primary: true, onClick: screenDirecting }))
    )
  );
}

// ---------------------------------------------------------- PULL TABS -----

async function screenRolodex() {
  const npcs = await api("rolodex_summary");
  mount(
    el(
      "div",
      { class: "screen" },
      el("div", { class: "eyebrow" }, "Rolodex"),
      el("h1", {}, "People you know"),
      npcs.length
        ? el("div", { class: "card-grid" }, npcs.map((n) =>
            card({ onClick: () => screenRolodexAction(n) },
              el("div", { class: "card-title" }, n.id),
              el("div", { class: "card-sub" }, `${titleCase(n.type)} · ${n.relationship}`),
              el("div", { class: "card-meta" },
                n.shared_projects ? el("span", {}, `${n.shared_projects} film(s) together`) : null,
                n.on_loyalty_roster ? el("span", {}, "Loyal to you") : null,
                n.standing_band ? el("span", {}, n.standing_band) : null,
              ))
          ))
        : el("p", {}, "Nobody tracked yet."),
      el("div", { class: "btn-row" }, btn("Back", { ghost: true, onClick: screenHub }))
    )
  );
}

// rolodex/interactions.py's four real actions (check_in/show_up/vouch/read_agenda) — the web app
// used to only ever call check_in, silently dropping the other three even though Session.interact()
// and the engine underneath both fully support them. director_info() gets pulled in too, for a
// director you've actually tracked — the same relationship/trust/track-record read the CLI's
// "click on a director" action already surfaces, now reachable from the person themselves.
async function screenRolodexAction(n) {
  const info = n.type === "director" ? await api("director_info", [n.id]) : null;
  mount(
    el(
      "div",
      { class: "screen" },
      el("div", { class: "eyebrow" }, titleCase(n.type)),
      el("h1", {}, n.id),
      el("div", { class: "info-box attribution-card" },
        attrLine("Relationship", n.relationship),
        n.shared_projects ? attrLine("Together", `${n.shared_projects} film(s)`) : null,
        n.on_loyalty_roster ? attrLine("Loyalty", "On your roster") : null,
        n.standing_band ? attrLine("Standing", n.standing_band) : null,
        info && info.known ? attrLine("Trust", info.trust_band) : null,
        info && info.known ? attrLine("Directed together", `${info.projects_together} project(s)`) : null,
        info && info.known ? attrLine("Net P&L together", formatMoney(info.net_profit_millions)) : null,
      ),
      el("div", { class: "btn-row" },
        btn("Check in", { onClick: () => screenRolodexInteract(n, "check_in") }),
        btn("Show up for them", { onClick: () => screenRolodexInteract(n, "show_up") }),
        btn("Vouch for them", { onClick: () => screenRolodexInteract(n, "vouch") }),
        btn("Read their agenda", { onClick: () => screenRolodexInteract(n, "read_agenda") }),
      ),
      // leverage/catalogue.py's Blacklist/Recommend (§6.6) — the read side (decline_and_resolve's
      // recast) already honored these; there was just never a button anywhere to set them.
      el("div", { class: "btn-row" },
        btn("Recommend them", { onClick: async () => {
          const message = await api("recommend", [n.id]);
          screenReveal(message, screenRolodex);
        } }),
        btn("Blacklist them", { onClick: async () => {
          const message = await api("blacklist", [n.id]);
          screenReveal(message, screenRolodex);
        } }),
      ),
      el("div", { class: "btn-row" }, btn("Back", { ghost: true, onClick: screenRolodex }))
    )
  );
}

async function screenRolodexInteract(n, action) {
  const message = await api("interact", [n.id, action]);
  screenReveal(message, screenRolodex);
}

async function screenLeverage() {
  const status = await api("leverage_status");
  const apps = await api("application_status");
  const quartersLeft = await api("actor_quarters_remaining_this_year");
  const theatreOk = await api("theatre_season_available");
  const money = await api("money_status");
  mount(
    el(
      "div",
      { class: "screen" },
      el("div", { class: "eyebrow" }, "Leverage"),
      el("h1", {}, "Your standing in the industry"),
      el("div", { class: "info-box attribution-card" },
        attrLine("Agent tier", cap(status.agent_tier)),
        attrLine("Scarcity", status.scarcity),
        attrLine("Applications this year", `${apps.applications_this_year} (${apps.fatigue_band})`)
      ),
      el("div", { class: "btn-row" },
        status.next_tier ? btn(`Try to sign with a ${status.next_tier} agency`, { primary: true, onClick: async () => {
          const message = await api("try_advance_agent_tier");
          screenReveal(message, screenLeverage);
        } }) : null,
        theatreOk ? btn("A season of theatre (2 blocks, Prestige/Craft up)", { onClick: async () => {
          const message = await api("theatre_season");
          screenReveal(message, screenLeverage);
        } }) : null,
        quartersLeft > 0 ? btn("Go quiet this year (bank Scarcity)", { onClick: async () => {
          const message = await api("disappear");
          screenReveal(message, closeOutYear);
        } }) : null
      ),
      el("h2", { style: "font-size:15px;margin-top:24px;" }, "Finances"),
      el("div", { class: "info-box attribution-card" },
        attrLine("Net worth", formatMoney(money.net_worth_millions), money.net_worth_millions < 0 ? "bad" : "good"),
        attrLine("Spending floor", formatMoney(money.lifestyle_floor_millions))
      ),
      el(
        "div",
        { class: "btn-row" },
        btn("Cut your spending floor", { onClick: () => screenCutFloor(money) }),
        btn("Business — franchises & deals", { onClick: screenBusiness })
      ),
      el("div", { class: "btn-row" }, btn("Back", { ghost: true, onClick: screenHub }))
    )
  );
}

async function screenBusiness() {
  // Franchises, deals, merchandising, pending festival sales — all real, tested Session features
  // that had zero presence anywhere in this app until now. Sections that are genuinely empty are
  // simply omitted rather than padded out — design/ux/05's own "silence is a valid screen state."
  const [franchises, spinoffs, pendingSales, merch, deal, platformOk, directing, studioRels, directorRels] = await Promise.all([
    api("franchise_status"),
    api("spinoff_options"),
    api("pending_festival_sale_status"),
    api("merchandising_status"),
    api("multi_picture_deal_status"),
    api("is_directing").then((d) => (d ? api("platform_expansion_available") : false)),
    api("is_directing"),
    api("studio_relations_status"),
    api("director_relationship_status"),
  ]);

  const sections = [];
  if (franchises.length) {
    sections.push(el("h2", { style: "font-size:15px;margin-top:20px;" }, "Franchises"));
    sections.push(el("div", { class: "card-grid" }, franchises.map((f) =>
      // exit_type/audience_score_at_exit/audience_score_now (the "how's it doing without me"
      // read) and buyout_cost/trailing_gross (what the property itself is worth) were all real,
      // computed fields this screen used to drop down to just the five it already showed.
      f.exit_type
        ? el("div", { class: "info-box" },
            el("div", { class: "card-title" }, cap(f.genre)),
            el("div", { class: "card-sub" }, `${f.studio_name} · ${f.exit_type.replace("_", " ")} in ${f.exit_year} · `
              + `audience was ${f.audience_score_at_exit} when you left, now ${f.audience_score_now}`))
        : el("div", { class: "info-box" },
            el("div", { class: "card-title" }, cap(f.genre)),
            el("div", { class: "card-sub" }, `${f.studio_name} · ${f.installments} installment(s) · indispensability ${f.indispensability} · recast cost $${f.recast_cost_millions}M`),
            el("div", { class: "card-sub" }, `Trailing gross $${f.trailing_gross_millions}M · property buyout cost $${f.buyout_cost_millions}M${f.owned_by_studio ? " (studio-owned)" : ""}`)
          )
    )));
  }
  if (spinoffs.length) {
    sections.push(el("h2", { style: "font-size:15px;margin-top:20px;" }, "Spin-off Potential"));
    sections.push(el("div", { class: "card-grid" }, spinoffs.map((sp) =>
      card({ onClick: async () => {
        const message = await api("launch_spinoff", [sp.franchise_id]);
        mount(el("div", { class: "screen pitch-screen" }, el("div", { style: "max-width:400px;" },
          el("h1", {}, message),
          el("div", { class: "btn-row", style: "justify-content:center;" }, btn("Continue", { primary: true, onClick: screenBusiness }))
        )));
      } },
        el("div", { class: "card-title" }, cap(sp.genre)),
        el("div", { class: "card-sub" }, `${sp.studio_name} · indispensability ${sp.indispensability} — tap to pitch a spin-off`)
      )
    )));
  }
  if (pendingSales.length) {
    sections.push(el("h2", { style: "font-size:15px;margin-top:20px;" }, "Pending Festival Sales"));
    sections.push(el("div", { class: "card-grid" }, pendingSales.map((s) =>
      el("div", { class: "info-box" },
        el("div", { class: "card-title" }, `${cap(s.genre)} · ${cap(s.billing)}${s.franchise_id ? " · Franchise" : ""}`),
        // critic_band/audience_band/projected_gross_millions were already computed at sale time
        // (fixed, not re-rolled at release) but this card used to drop all three.
        el("div", { class: "card-sub" }, `Sold to ${s.buyer_studio_name} in ${s.sale_year} — releasing ${s.expected_release_year}, `
          + `critics ${s.critic_band}, audience ${s.audience_band}, projected ${s.projected_roi.toFixed(2)}x ROI, $${s.projected_gross_millions.toFixed(1)}M gross`)
      )
    )));
  }
  if (merch.length) {
    sections.push(el("h2", { style: "font-size:15px;margin-top:20px;" }, "Merchandising"));
    sections.push(el("div", { class: "card-grid" }, merch.map((m) =>
      el("div", { class: "info-box" },
        el("div", { class: "card-title" }, `${m.royalty_share_pct}% royalty`),
        el("div", { class: "card-sub" }, `Signed ${m.signed_year} · this year's payout $${m.this_years_payout_millions.toFixed(2)}M${m.still_active ? "" : " · franchise no longer active"}`)
      )
    )));
  }
  if (deal) {
    sections.push(el("h2", { style: "font-size:15px;margin-top:20px;" }, "Future Terms"));
    sections.push(el("div", { class: "info-box attribution-card" },
      attrLine("Studio", deal.studio_name),
      attrLine("Films remaining", deal.films_remaining),
      attrLine("Guaranteed budget", formatMoney(deal.guaranteed_budget_millions))
    ));
    sections.push(el("div", { class: "btn-row" }, btn("Walk away from this deal early", { onClick: async () => {
      const message = await api("break_multi_picture_deal");
      mount(el("div", { class: "screen pitch-screen" }, el("div", { style: "max-width:400px;" },
        el("h1", {}, message),
        el("div", { class: "btn-row", style: "justify-content:center;" }, btn("Continue", { primary: true, onClick: screenBusiness }))
      )));
    } })));
  }
  if (studioRels.length) {
    sections.push(el("h2", { style: "font-size:15px;margin-top:20px;" }, "Studio Relationships"));
    sections.push(el("div", { class: "card-grid" }, studioRels.map((r) =>
      el("div", { class: "info-box" },
        el("div", { class: "card-title" }, r.studio_name),
        el("div", { class: "card-sub" }, `${r.projects_together} film(s) together · ${r.trust_band} · net P&L $${r.net_profit_millions.toFixed(1)}M`)
      )
    )));
  }
  if (directorRels.length) {
    sections.push(el("h2", { style: "font-size:15px;margin-top:20px;" }, "Directors You've Worked With"));
    sections.push(el("div", { class: "card-grid" }, directorRels.map((r) =>
      el("div", { class: "info-box" },
        el("div", { class: "card-title" }, r.id),
        el("div", { class: "card-sub" }, `${r.projects_together} film(s) together · ${r.trust_band} · net P&L $${r.net_profit_millions.toFixed(1)}M`)
      )
    )));
  }
  if (directing && platformOk) {
    sections.push(el("h2", { style: "font-size:15px;margin-top:20px;" }, "Platform Expansion"));
    sections.push(el("p", {}, "Your last Limited/Festival release earned real notice."));
    sections.push(el("div", { class: "btn-row" }, btn("Push the studio for a wider release", { onClick: async () => {
      const outcome = await api("request_platform_expansion");
      const message = outcome.granted
        ? `${outcome.studio_name} said yes — an extra $${outcome.extra_gross_millions.toFixed(1)}M gross ($${outcome.extra_marketing_millions.toFixed(1)}M more spent getting there).`
        : `${outcome.studio_name} passed. It stays where it is.`;
      mount(el("div", { class: "screen pitch-screen" }, el("div", { style: "max-width:400px;" },
        el("h1", {}, message),
        el("div", { class: "btn-row", style: "justify-content:center;" }, btn("Continue", { primary: true, onClick: screenBusiness }))
      )));
    } })));
  }

  mount(
    el(
      "div",
      { class: "screen" },
      el("div", { class: "eyebrow" }, "Business"),
      el("h1", {}, "Franchises, deals, and money"),
      sections.length ? sections : el("p", {}, "Nothing here yet — this fills in as franchises, deals, and merchandising become real."),
      el("div", { class: "btn-row" }, btn("Back", { ghost: true, onClick: screenLeverage }))
    )
  );
}

function screenCutFloor(money) {
  const input = el("input", {
    type: "number", step: "0.1", placeholder: "New floor in $M",
    style: "width:100%;font-family:var(--serif);font-size:18px;background:var(--card);border:1px solid var(--card-border);border-radius:8px;padding:12px 14px;color:var(--ink);margin-bottom:14px;",
  });
  mount(
    el(
      "div",
      { class: "screen" },
      el("div", { class: "eyebrow" }, "Cut Your Spending Floor"),
      el("h1", {}, "Deliberately lower how much you're protected from going broke."),
      el("p", {}, `Current floor: ${formatMoney(money.lifestyle_floor_millions)}. This costs real Affection with your entourage — a real relationship cost for protecting your savings ahead of a bad year, not a free move.`),
      input,
      el(
        "div",
        { class: "btn-row" },
        btn("Confirm", { primary: true, onClick: async () => {
          const val = parseFloat(input.value);
          if (Number.isNaN(val)) return screenLeverage();
          const result = await api("cut_lifestyle_floor", [val]);
          mount(
            el("div", { class: "screen pitch-screen" }, el("div", { style: "max-width:400px;" },
              el("h1", {}, `Floor cut to ${formatMoney(result.new_floor_millions)}.`),
              el("p", {}, `Was ${formatMoney(result.old_floor_millions)}. Affection -${result.affection_cost}.`),
              el("div", { class: "btn-row", style: "justify-content:center;" }, btn("Continue", { primary: true, onClick: screenLeverage }))
            ))
          );
        } }),
        btn("Cancel", { ghost: true, onClick: screenLeverage })
      )
    )
  );
}

async function screenTrades() {
  const lines = await api("trades");
  mount(
    el(
      "div",
      { class: "screen" },
      el("div", { class: "eyebrow" }, "The Trades"),
      el("h1", {}, "What's moving"),
      lines.length ? el("div", { class: "info-box" }, lines.map((l) => el("p", {}, l))) : el("p", {}, "Nothing much this year."),
      el("div", { class: "btn-row" }, btn("Back", { ghost: true, onClick: screenHub }))
    )
  );
}

// -------------------------------------------------------- FILMOGRAPHY -----

async function screenFilmography() {
  const acted = await api("filmography_status");
  const directed = S.summary.directing ? await api("directed_filmography_status") : [];
  // actor.persona.Persona's own Legibility — the whole typecasting system (offer-board flavor
  // text, the in-lane audience bonus, the type-break difficulty tax) reads off this same profile;
  // the player used to only ever feel its effects as unexplained variance, never see it directly.
  const persona = await api("persona_status");
  const laneTag = persona.consecutive_same_lane ? `, ${persona.consecutive_same_lane} year(s) running in the same lane` : "";

  function filmCard(f, isDirected) {
    const title = `${genreLabel(f)}${f.billing ? " · " + cap(f.billing) : ""}`;
    const franchiseTag = f.installment_number >= 2 ? " · Sequel" : f.installment_number === 1 || (isDirected && f.franchise_id) ? " · Franchise" : "";
    return el(
      "div",
      { class: "info-box" },
      el("div", { class: "card-title" }, title + (isDirected && f.year ? ` (Age ${f.year})` : "")),
      el("div", { class: "card-meta" },
        el("span", {}, `Critics: ${f.critic_band}`),
        el("span", {}, `Audience: ${f.audience_band}`),
        el("span", {}, f.roi_band),
        f.is_animation ? el("span", {}, "Animated") : null,
      ),
      franchiseTag ? el("div", { style: "margin-top:6px;" }, el("span", { class: "tag franchise" }, franchiseTag.replace(" · ", ""))) : null
    );
  }

  mount(
    el(
      "div",
      { class: "screen" },
      el("div", { class: "eyebrow" }, "Your career so far"),
      el("h1", {}, "Films"),
      el("p", {}, `${persona.legibility_band} — known for: ${persona.top_genre ? cap(persona.top_genre) : "nothing yet"} / ${persona.top_archetype ? titleCase(persona.top_archetype) : "nothing yet"}${laneTag}`),
      // Persona's own full affinity vectors, reduced to the runner-up lanes — a secondary
      // identity that used to disappear entirely once top_genre/top_archetype picked one winner.
      el("p", { class: "card-sub" }, `Also reads as: ${persona.top_genres.slice(1).map(cap).join(", ")} / ${persona.top_archetypes.slice(1).map(titleCase).join(", ")}`),
      el("h2", { style: "font-size:15px;margin-top:18px;" }, `Acting (${acted.length})`),
      acted.length
        ? el("div", { class: "card-grid" }, acted.map((f) => filmCard(f, false)))
        : el("p", {}, "No acting credits yet."),
      S.summary.directing
        ? el(
            "div",
            {},
            el("h2", { style: "font-size:15px;margin-top:24px;" }, `Directing (${directed.length})`),
            directed.length
              ? el("div", { class: "card-grid" }, directed.map((f) => filmCard(f, true)))
              : el("p", {}, "No directed films have wrapped yet.")
          )
        : null,
      el("div", { class: "btn-row" }, btn("Back", { ghost: true, onClick: screenHub }))
    )
  );
}

// ---------------------------------------------------------- OBITUARY ------

async function screenObituary() {
  const ob = await api("obituary_summary");
  mount(
    el(
      "div",
      { class: "screen pitch-screen" },
      el(
        "div",
        { style: "max-width:440px;" },
        el("div", { class: "eyebrow" }, "The Obituary"),
        el("h1", {}, `${S.name}`),
        el("p", {}, `${ob.credits} credited roles played. ${ob.declined.length} roles turned down. ${ob.kept} relationships kept, ${ob.lost} lost.`),
        // The declined-role detail and the most-frequent-collaborator ranking are both real,
        // computed data (life.obituary.generate_obituary) this screen used to drop — the CLI's
        // obituary already showed the former; the latter had no presence anywhere until now.
        ob.declined.length
          ? el("div", { class: "info-box attribution-card" },
              ...ob.declined.slice(0, 5).map((d) => attrLine(cap(d.genre), `${d.roi_band}, ${d.critic_band} reviews`)))
          : null,
        ob.collaborators.length
          ? el("div", { class: "info-box attribution-card" },
              el("div", { class: "attr-label" }, "Who you worked with most"),
              ...ob.collaborators.map((c) => attrLine(c.id, `${c.shared_projects} film(s) together`)))
          : null,
        ob.best_hidden_performance
          ? el("p", {}, `Best hidden performance: a ${ob.best_hidden_performance.genre} film — ${ob.best_hidden_performance.band} work nobody quite noticed.`)
          : null,
        el("div", { class: "btn-row", style: "justify-content:center;" }, btn("Start a new career", { primary: true, onClick: screenPitch }))
      )
    )
  );
}

// -------------------------------------------------------------- boot ------

screenPitch();
