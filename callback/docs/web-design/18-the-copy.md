# 18 — THE COPY

[15](15-the-shoot.md) argues the writing *is* the fix for the shoot. This is the writing — the voice
rules, and the actual starter set for the highest-risk screens.

Copy lives in `copy/<feature>.ts` as data, never in markup (08 §6). What follows is the content of
those files, written as prose so it can be judged as prose.

---

## 1. The voice

Calibrated against the existing copy, which is already good and already consistent:

> *"Trained. Broke. Unknown."*
> *"The rent's solved. The room can tell."*
> *"You go quiet for a year. People notice, eventually, when you come back."*
> *"burned before, and they remember"*

### The rules

1. **Second person, present tense.** Except the trades, which are third person and slightly wrong
   about things.
2. **Two beats and a turn.** The best lines state a fact, then undercut or complicate it. *"The
   rent's solved. The room can tell."*
3. **Concrete over abstract.** A room, a number, a person. Never "your reputation improves."
4. **No adjectives doing the work.** If a line needs "devastating" it isn't devastating.
5. **Never editorialize the outcome.** Report it. The player decides whether it was good — that is
   10's obituary rule applied everywhere.
6. **Industry register.** Nobody in this world says "quest" or "unlock." They say scale, quote,
   billing, the room, the board.
7. **Seven words for anything under time pressure** (01).
8. **Never name a stat.** "Your Prestige rose" is a debug string. *"People who don't watch your
   films know your name now."*

### The one exception

Mechanical gates and unlock conditions are **plain and boring on purpose**: *"First-dollar gross —
you'd need to be a bigger name than this."* Clarity beats voice when the player is deciding.

---

## 2. The shoot — the highest-value copy in the game

### 2.1 — Scene briefs

Structure: **place, situation, what the script gives you.** Three clauses, no more.

```ts
// copy/scene-briefs.ts — by (genre, scene position)
drama_turn:    "A kitchen, late. She's telling you she already knew.
                The script has you saying almost nothing."
horror_setup:  "The house, first walkthrough. Nothing has happened yet.
                Everything is about how long you stay in the doorway."
crime_turn:    "Across a table from someone who has already decided.
                You have two pages to change that."
comedy_res:    "The wedding, everyone watching. The joke has to land
                and then get out of the way."
action_turn:   "Halfway through the fight, and you've lost.
                The script says you keep going anyway."
period_setup:  "A drawing room, and everyone is being polite.
                The politeness is the violence."
```

### 2.2 — The director's note

Structure: **what they want, and their reason.** The reason is what makes it followable — or
doubtable.

```ts
note_beneath: "He wants it small. Says the room is doing the work."
note_with:    "She wants it exactly as written. No notes, which is its own note."
note_beyond:  "He wants it big — says the scene needs to break open here."
note_against: "She wants you to fight it. Play the opposite and let the audience
               do the math."
```

**When Vision is low and the note diverges** (15 §2), the note reads *more* confident, not less.
That is the tell:

```ts
note_beyond_wrong: "He's very sure about this one. He wants it enormous."
```

### 2.3 — The Instinct read

Three disclosure levels ([App. A](A-engine-change-specs.md) `INSTINCT_READ_THRESHOLDS`).

```ts
note_only:      null,                    // you see the note and nothing else
something_off:  "Something about that doesn't sit right, and you can't say what.",
full_read:      "He wants it loud. The scene wants stillness — you can feel
                 where it actually turns.",
```

**`note_only` renders nothing at all.** Silence is the correct UI for low Instinct: you don't know
that you don't know.

### 2.4 — The plays

Four per scene. **Each names the act, then its cost, in the same breath.**

```ts
// drama_turn, note = BEYOND
give_them_it: { label: "Give him the explosion.",
                read: "It's what he asked for. It'll cut fine." },
hold_back:    { label: "Let it land. Say nothing.",
                read: "Not what he wants. It might be what the scene wants." },
against:      { label: "Laugh.",
                read: "Nobody asked for this. It's yours." },
split:        { label: "Break, but quietly.",
                read: "Half of both. Sometimes that's the coward's version." },
```

That last line is the tone target: the game has an opinion about the safe option without forbidding
it.

### 2.5 — The escalation line

The contrast budget, rendered as a sentence that changes (16). **Never a bar.**

```ts
const ESCALATION = [
  "The director nods.",                              // within budget, following
  "He watches you a little longer than he needs to.",
  "You're pulling against the scene now.",
  "This isn't the film he's making.",                // overspent
];
```

### 2.6 — The take

```ts
ask:        "That wasn't it. Ask for another?",
granted:    "He gives you one more.",
granted_grudging: "He gives you one more, and the crew notices how long it took him.",
refused:    "\"We have it.\" You know he doesn't.",
refused_lead: "\"We're behind.\" It's true, and it isn't the reason.",
last:       "Last one. He says it kindly, which is worse.",
```

### 2.7 — Scene outcomes

Attribution, never a score (01).

```ts
matched_right:  "It plays. Clean, correct, and no one will remember it was you.",
matched_wrong:  "You did what he asked. Watching it back, you can see the scene
                 wanting something else.",
diverged_right: "He doesn't say anything. He also doesn't move on.",
diverged_wrong: "It doesn't fit. It'll be in the film anyway.",
transcendent:   "Something happens in the third take that nobody planned.
                 The room stays quiet after he calls it.",
```

`transcendent` is the rarest line in the game and requires having taken a risk (15 §6). It should
land once or twice in a career.

---

## 3. The audition — four outcomes

The Connection rule at the place it currently fails hardest (04). **Every line names a cause.**

```ts
offer:       "You've got it. {studio} wanted someone they could point at,
              and right now that's you.",
callback:    "They want to see you again. That's not nothing — most people
              don't get the second room.",
remembered:  "{studio} went another way. {director} asked who you were, though,
              which is how these things start.",
cold_name:   "They wanted a name. You aren't one yet.",
cold_lane:   "They couldn't see past what you usually do.",
cold_flooded:"You've been up for everything this year, and it shows.",
cold_close:  "It came down to two. It wasn't you.",
```

The four `cold_*` variants are picked from the Read's **weakest** signal, so the rejection tells you
what to fix.

---

## 4. Negotiation

### 4.1 — The stances

The most important honesty fix in the document set (05): **counter is floored at 1.0 and cannot
cost you anything**, and the current client hides that.

```ts
accept:  { label: "Take it.",
           read: "No risk. They'll remember you were easy about it." },
counter: { label: "Ask for more.",
           read: "There's no version of this where asking costs you." },
push:    { label: "Push hard.",
           read: "Real money, if your leverage backs it. They can walk if it doesn't." },
```

### 4.2 — Leverage bands

```ts
lev_high: "You're a name they want.",
lev_mid:  "You're one of several people who could do this.",
lev_low:  "You need this more than they do.",
```

### 4.3 — Outcomes

```ts
accepted:  "Done. Nobody had to think about it.",
countered: "{studio} meets you partway. New number: {fee}.",
pushed:    "{studio} pays up. Somebody upstairs sighed.",
withdrawn: "They pull the offer rather than pay it.",
```

### 4.4 — The deal table

Every issue names what it costs, because it costs real fee (05).

```ts
approvals:  { label: "Script and co-star approval",
              read: "Comes out of the fee. Buys you a say in what you're actually in." },
net_points: { label: "Net points",
              read: "Nothing until they've made their money back. Then a real share." },
first_gross:{ label: "First-dollar gross",
              read: "Paid from the first ticket, profit or not. They hate giving this." },
merch:      { label: "Merchandising",
              read: "A royalty that outlives the film." },
locked:     "{issue} — you'd need to be a bigger name than this.",
```

---

## 5. Directing

### 5.1 — Final cut (09 §7.2)

```ts
have_prestige:  "You have final cut. They know better than to ask.",
have_streak:    "Three profitable films buys the scissors. For now.",
offer_fee_cut:  "You can have final cut if you take less money. One time, this film.",
no_cut:         "The studio holds final cut. Standard, and it will matter later.",
warning:        "Either way — run long and they take it back.",
lost_to_overage:"You went over. The cut went with it.",
contested:      "You don't have it on paper. You fight for it anyway, and you get
                 about half of what you wanted.",
```

### 5.2 — The score (09 §7.3)

```ts
prompt:      "Somebody has to write the music.",
indie:       "Nobody's heard of them. They'll be free and they might be great.",
legacy:      "They scored the films you grew up on. The fee reflects that.",
fit_good:    "It's the right instinct for this picture.",
fit_bad:     "It's an interesting choice. Interesting is doing a lot of work there.",
needle_drop: "You have budget for a song people already know.",
```

### 5.3 — The slate

```ts
momentum_dead:   "This one's gone. It just hasn't been buried.",
momentum_fading: "It's slipping. Another quarter of nothing and it's over.",
momentum_heat:   "People are returning calls.",
attach_ageing:   "{name} has been attached {n} quarters. They will not wait forever.",
self_finance:    "Every dollar is yours. So is every dollar you lose.",
```

---

## 6. Reusable vocabularies

### Bands → prose (`ui/bands.ts`, 08 §5.3)

```ts
trust: {
  "they trust you":                  "They've been happy.",
  "good standing":                   "You're in good standing.",
  "neutral":                         "No history either way.",
  "wary of you":                     "They're careful with you now.",
  "burned before, and they remember": "You cost them money once.",
},
fatigue: {
  "fresh":               "Nobody's tired of you.",
  "getting known":       "Your name's been coming up.",
  "flooding the market": "You're up for everything.",
  "overexposed":         "Casting directors sigh when they see you.",
},
```

### Failure lines

Every failure leaves something (01).

```ts
no_offers:   "Nothing came through this year. It happens to everyone once.",
went_broke:  "The money's gone. The lifestyle isn't, yet.",
strike_cross:"You worked. Some people won't forget which side you were on.",
recast:      "They found someone else. The films keep coming out.",
```

---

## 7. What is **not** written here

- **Directing dev-action results** — 10 actions × modifiers. Needed for slice 6.
- **Trades digest** — third person, and the natural first slot for generation ([13](13-generated-narration.md)).
- **The obituary** — the highest-stakes prose in the game. Deliberately last; it should be written
  once the rest of the voice is settled.
- **The full scene-brief matrix** — 13 genres × 3 positions × note variants. What's above is a
  fallback set for the common genres; the full matrix is the generation slot (13 §3.1a).

---

## 8. The standing rule

> **Every generated line has an authored fallback, and the authored one ships first.**

Generation raises the ceiling. It is never the floor. The game must read well with the model
switched off — which is also the only way to keep the fallbacks good enough to be worth falling
back to.
