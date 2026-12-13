# How the narrator writes

The narrator turns the engine's numbers into a chapter. These notes are the reasoning behind its prompts
(`src/prompt.ts`) and its voices (`src/voices.ts`): what the craft research found, and how each finding became an
instruction. The voices describe **techniques**, never authors to imitate; the books named here are where the
techniques can be studied.

## The contract: facts are fixed, texture is free

The engine is the author of what happened; the narrator is the author of how it is told. Every outcome in the
brief (casting, reception, money, awards, deaths) is canon and must survive into the chapter unchanged. The
narrator may invent rooms, meals, weather and dialogue, because that is where fiction lives, but nothing that
would change an outcome or contradict a later chapter. A second pass, the editor, reads the draft against the
brief and fixes anything the brief does not support. This is the same split a historical novelist works under:
the battle's result is fixed, what the soldiers said the night before is not.

Two consequences of the engine's data shape the prompts:

- **No gender is recorded for anyone**, so every named person is referred to by name or as they/them. `lint()`
  flags any gendered pronoun in a finished chapter.
- **Only the people in the brief have names.** Everyone else is a walk-on described by their job ("the line
  producer"). This keeps a long run of chapters from filling up with invented characters who contradict each
  other.

## Numbers become consequence

A critic score of 38 is not interesting; the review folded face-down on the passenger seat is. The prompts ask the
narrator to let each number reach the protagonist the way it would in the business: the agent's call the morning
after an opening, a trade headline, a deal memo, a residual statement. An exact figure appears only where a
character would read or say it, and it is rounded the way people in the industry talk. The brief puts the game's
own word beside every number ("a flop", "glowing", "in demand") so the narrator can judge scale without
inflating a modest hit into a phenomenon.

## Selection: scene and summary

A year in the game can hold thirty beats. A good chapter is built around two to four of them, dramatised as
scenes, with the rest passing in a line. The brief's `arcs` (a breakout, a comeback, a slump, a film rediscovered)
are the record's own reading of what mattered, so the prompt points the narrator there first. The distinction
between scene (real time, a place, people talking) and summary (a season in a sentence) is the oldest tool in
the novelist's kit, and the main thing that separates a chapter from a recap.

## Research behind the voices

**Close third (free indirect style).** The narration stays close to one character and takes on their vocabulary
and judgments without "she thought" tags, so a wry or anxious sentence is theirs, not the narrator's. The
technique runs from Jane Austen's *Emma* through Flaubert and most modern literary fiction; Emma Darwin's
writing on free indirect style (her *This Itch of Writing* essays) is a clear practical account. In the prompt:
"let the narration take on their vocabulary and judgments", and "name an emotion only when they would name it to
themselves".

**Lean and spoken (dialogue-forward).** Elmore Leonard's "Easy on the Adverbs, Exclamation Points and Especially
Hooptedoodle" (*The New York Times*, Writers on Writing, 2001), the source of his ten rules, is the basis: use
"said" and nothing louder, no adverbs on tags, keep description short, "leave out the part readers tend to skip",
and "if it sounds like writing, I rewrite it". His *Get Shorty* is the Hollywood case study: characters talk
around what they want, and the reader works out what is going on. In the prompt: tags are "said", industry
people speak in euphemism, every character wants something and is careful not to say it.

**The cool eye (white space and flat statement).** Joan Didion's *Play It As It Lays* (1970) tells a Hollywood
life in very short chapters, some a few lines long, with the worst events stated flatly and the feeling left in
the white space and in concrete detail (the freeways, the pool). Criticism of the novel, such as MUBI
*Notebook*'s writing on it and its film adaptation, keeps returning to that combination of fragmentation and
affectless statement. In the prompt: numbered fragments, "state the hardest events plainly and without comment",
concrete detail stands in for emotion, the inner life stays partly opaque.

**Oral history.** Jean Stein and George Plimpton's *Edie: American Biography* (1982) and Legs McNeil and Gillian
McCain's *Please Kill Me* (1996) built whole books from interview excerpts arranged by an invisible compiler;
Taylor Jenkins Reid's *Daisy Jones & The Six* (2019) brought the form to fiction, and discussions of its literary
elements (for example GradeSaver's study guide) note that its drama comes from witnesses who agree on events and
disagree on causes and blame. In the prompt: excerpts headed by speaker, distinct speech patterns, memory and blame
may disagree but facts may not.

**The paper trail (documents).** The epistolary novel told through letters (*Dracula*), and its modern descendants
told through clippings, memos and transcripts (Stephen King's *Carrie*; the slide-deck chapter of Jennifer Egan's
*A Visit from the Goon Squad*), let the story live in the gaps between documents written by people with their own
purposes. The game already prints trade headlines, so this voice can quote real ones from the world. In the
prompt: each document formatted as itself and dated, the story told between them.

**You (second person, present).** Jay McInerney's *Bright Lights, Big City* (1984) is the standard example of a
whole novel in second-person present: intimate, a little accusatory, and dependent on the reader recognising the
feeling without being told it. It is also the game's own register (the hub speaks to the player as "you"). In
the prompt: stay in the body and the day, short paragraphs, don't name the feeling.

## Dialogue and subtext

Across voices the same advice recurs in craft writing on dialogue (Writer's Digest's articles on subtext are a
convenient summary): people rarely say the thing; the central issue of a scene is often the one nobody names.
Hollywood is an especially good setting for it because the industry has a vocabulary of euphemism. The Hollywood
novel tradition, from Budd Schulberg's *What Makes Sammy Run?* (1941) and Nathanael West's *The Day of the Locust*
(1939) to Didion and Leonard, runs on that gap between the polite word and the hard fact.

## The editor's pass

Drafts from any writer, human or model, drift in predictable ways: an invented name, a softened outcome, a stock
phrase, a last paragraph that explains what the scene already showed. The editor's pass does three jobs in order:
fidelity against the brief, a sweep of the stock-phrase list (`STOCK_PHRASES`), and a tightening of about a tenth
that cuts explanation and moralising endings. It keeps the voice. `--no-edit` skips it, which halves the cost and
is useful for comparing drafts.

## Continuity

Each chapter is given the last 250 words of the one before (`previousEnding`), so a run of chapters reads as one
book rather than a stack of recaps. The brief's `earlier` list gives the career so far, so the narrator can reach
back to an old rival or a first director when they matter this year.
