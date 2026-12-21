# Design decisions

The site owner made these decisions when the quiz was restructured (Nov 2026).
Follow them unless the owner changes them, and update this file when they do.

## Page & audience
- **Two pages** (Dec 2026): `index.qmd` (the basics) and `perfect-score-math.qmd`
  (topics from the last 15 questions of the ACT math test). Within a page,
  students scroll and never navigate. Each topic is a big collapsible header.
  The pages link to each other with plain links (not navbar tabs). The basics
  page links to the perfect-score page only at the **bottom**, under the results,
  so students sent to the basics aren't unsure which page to do. The
  perfect-score page links back at the top. Pages call it "practice for a perfect
  score", never "advanced". The old `advanced.html` URL redirects (`aliases:`).
  Each page has its own **Check your results** box, and **Reset all progress**
  only erases the games on that page (both pages share one localStorage entry,
  keyed by `topic-slug/filename`).
- **Each topic is a card** (border, rounded corners), and each game section
  (Multiple Choice, Memory Match, Formula Wordle, ...) starts with a tinted
  header band, so topics and games are easy to tell apart while scrolling.
- **First topic starts open**, and the others are collapsed. Topics open and close
  **independently** (not an accordion), so several can be open at once.
- Students are mostly **on phones**: everything must work at phone width with no
  sideways scrolling. Memory cards are 2 columns, and formulas never wrap.
- Short student intro at the top. (The old note to David was removed.)
- **Audience & use** (Dec 2026): students of the coaching company, practicing
  in **short spare moments** on their phones and doing **topics their coach
  assigns as homework**. So the site must open fast and be easy to resume, and
  a coach should be able to point a student to one topic.
- **Two levels only** (Dec 2026): basics and perfect-score practice. No middle page is planned.
- **Progress stays on the phone** (Dec 2026): no student accounts, no server, and
  coaches do not see results.
- **Tricks** (test-taking strategies) are part of the purpose, but their format
  is not decided yet. Ask the owner before building them.

## Perfect-score page (Dec 2026; was "advanced")
- First topics, chosen by the owner: radians/degrees, unit circle values plus
  law of sines/cosines, matrices (product size, row-times-column, 2×2
  determinant), ellipses (standard form, center, axis lengths, vertices), and
  complex numbers (powers of $i$, multiplying, conjugates and dividing).
  Added later: trig identities (Pythagorean, $\tan = \frac{\sin}{\cos}$,
  cofunctions), logarithms (converting $\log_b x = y \leftrightarrow b^y = x$),
  and amplitude & period. Every perfect-score topic has sheet-style multiple choice.

## Timed games on the perfect-score page (Dec 2026)
Turned on by `quiz-timed: true` in the page's front matter; the basics page has
no timers.
- **Multiple Choice is one timed run per topic.** The questions stay hidden
  until **Start**. Then they come one at a time and a right answer moves on.
  Each wrong pick adds **10 seconds** (with 2–3 options, tapping until right
  would otherwise be free). Hints and solutions unlock when the run is done.
  **Try again** reshuffles the question order and the answer positions, so
  students can't learn where the answers sit. A reload mid-run drops the run.
  A **Pause** button in the clock bar stops the clock and shows the current
  question's Hint and Solution tabs. Picking an answer (or **Resume**) starts the
  clock again; a wrong pick still adds 10 s.
- **Each Memory Match board times itself** from the first tap to the last pair.
  No penalty for mismatches (flipping is how the game works). An unfinished
  board starts over on reload.
- **Best times are saved in the browser** and shown in a **"Your best times"**
  box at the end of each topic (Multiple Choice + every board) and in
  **Check your results**.

## Perfect-score questions (Dec 2026)
- Audience: students scoring 32+ aiming for 36. Questions are **tricky, even
  more than the ACT**, but **solvable in your head** (students may not have
  scratch paper). No law-of-cosines arithmetic, no ambiguous-case triangles.
- **6 questions per topic**: about 5 trap questions plus 1 quick check of a
  sign change or a small error in an equation.
- **Mostly 2–3 options**, each one a real mistake: a near-miss formula, a
  flipped sign, swapped pairings, or an over-strong word ("always"). Never an
  option a strong student would rule out at a glance.
- Every question is checked twice before it is committed: a blind solve with
  the answer marks removed, and a full review of the key, hints and solution.
- **Ellipse convention**: follow the owner's strategy sheet. $a$ is under the
  $x$ term and $b$ under the $y$ term, so the horizontal axis is $2a$ and the
  vertical axis is $2b$, and $a$ is *not* always the larger one.
- The owner's strategy/formula sheets are private reference material. They are
  never committed to the repo or published.

## Content organization
- **One file per game**: `topic/<topic>/_<name>.qmd`. Front matter `type:` says
  what it is (`choice`, `memory`, `wordle`, `parens`, `notes`). The point is that a single question
  is easy to find and edit by hand.
- **Auto-discovery**: every `_*.qmd` in a topic folder is included, **sorted by
  filename**. Adding a game means adding a file, and nothing else changes.
- **Each page (`index.qmd`, `perfect-score-math.qmd`) has one line per topic** (`::: {.topic folder=... title=...}`). Order
  there is the order on the page. Quarto's `{{< include >}}` was not used for
  this because it can't take wildcards.
- Question files never render as their own pages. This is enforced **twice**: the
  `_` filename prefix, and the explicit page list in `project.render` in `_quarto.yml`.
- Hints and solutions are written as `## Hint` / `## Solution` headings (not divs).

## Activity types
- The old **Practice Questions** (checkbox forms with a Submit button) were removed.
  The 4 original circle questions are kept, unrendered, in
  `archive/_multiple-choice-circles.qmd`.
- **Multiple choice came back as a game type** (`type: choice`, Nov 2026), for
  questions like "what does the A in SOH CAH TOA stand for". One right option;
  tapping a wrong option turns it red and crosses it out, and the student keeps
  going until they find the right one. No Submit button. Options are shuffled.
- **Parentheses puzzle** (`type: parens`, Nov 2026): the student taps the gaps
  in an expression to place parentheses until it equals a target. The answer is
  checked by evaluating it, not by comparing strings, so any correct placement
  counts. Wrong tries say what their version equals at a sample $x$.
- Each topic has fixed sub-sections, in order: **Multiple Choice**, **Memory
  Match**, **Formula Wordle**, **Parentheses Puzzle**. A sub-section is left out
  if the topic has none. `notes` files go at the bottom of the topic.
- **Wordle shows the quantity being tested** (its `title:`, e.g. "Area of a
  circle") prominently above the `A = ___` board.
- If a Wordle row (left side + tiles) is too wide for the screen, the left side
  is shown **once above the board** instead of at the start of every row, so
  long left sides like `m = (y₁ − y₂) ÷` work on phones.
- A carousel with only **one** game has no Previous / Next / Shuffle buttons, and its
  title has no "1 of 1".
- **Memory Match is one grid, and cards never move.** Picking a card dims and
  locks the other cards of the same kind (names or formulas) until one of the
  other kind is picked; tapping the picked card again puts it back. This saves
  students from flipping name after name. A whole board must fit on one phone
  screen without scrolling (2 columns and shorter cards on phones; tried
  separate piles, rejected because they made the board taller).
- **Memory Match columns** (Dec 2026): always 2 columns, **names on the left,
  formulas on the right**, each column shuffled. This matters when a name is a
  definition ("Law of cosines") and its partner is the formula. Replaced the old
  4-column all-shuffled grid on wide screens.
- `face-up: true` in a memory file shows every card from the start, with the
  names in the left column **in table order** and the formulas shuffled on the right. Used for
  FOIL (F, O, I, L in reading order). A wrong pair flashes red instead of
  flipping back.
- Matched memory cards turn **entirely** light green (no white box around math).
- Memory card math is drawn in display style (full-size fractions) with a thin
  space before each `)`, so subscripts, numerators and parentheses stay readable.
- Wordle: **Enter** sits on its own row with **Reset** and the **← Previous** /
  **Next →** arrows (only when the topic has several Wordles), away from the
  symbol keys. Wordles have no Shuffle button. On screens under 360px the arrows
  drop their words.
- Titles may contain LaTeX (`title: 'Subtracting two fractions, $\frac{a}{b} - \frac{c}{d}$'`,
  in single quotes so the backslashes survive YAML).
- **Memory cards never give the pair away**: a formula card shows `= \pi r^2`,
  never `A = \pi r^2`. Authors write the full formula. The filter strips a
  one-symbol left side, and the Solution tab shows the full table.

## Scoring & progress
- **No Submit buttons.** Games record results automatically as they finish.
- **"Check your results"** at the bottom shows, per topic, *games solved / total*,
  then one block per game type (Multiple Choice, Memory Match, ...) with its own
  count, plus details: tries used per Wordle and mismatches per Memory Match.
- **Progress is saved in the browser** (localStorage), so it survives a reload. There
  are per-game Reset buttons and a "Reset all progress" button.

## Technology
- Markdown files + a **Lua filter** (`_extensions/quiz/quiz.lua`) generate the
  carousels, tabs and callouts. These were not chosen: YAML data files (LaTeX
  quoting gets painful) and a JS framework rewrite (would lose Quarto's MathJax
  and TikZ pipeline).
- The filter runs **`at: pre-ast`** so Quarto treats generated callouts and tabsets
  like hand-written ones. The TikZ `diagram` filter runs after it.
- Widgets are **plain JavaScript** (`quiz.js`, no Observable JS). Formulas are
  typeset by the page's MathJax.
- MathJax uses **SVG output** (`tex-svg-full.js`, pinned to 3.2.2 in `_quarto.yml`).
  The default CHTML output needs web fonts from the CDN; where those are blocked
  (some phones and networks, embedded previews) letters get squeezed and
  descenders clipped. SVG output needs no fonts.
- A new question type = a `TYPES.<name>` entry in `quiz.lua` + a
  `Quiz.register("<name>", ...)` in `quiz.js` (+ CSS). See `lua_filter.md`.

## Workflow
- `scripts/check.sh --templates` must pass before committing. It renders the
  site and the `topic/_template/` examples, and fails on any filter or TikZ error.
- `docs/` is the published site (GitHub Pages) and is committed after rendering.
- **Never push** until the owner explicitly says so (see `CLAUDE.md`).
