# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Purpose

Practice site for students of an ACT prep coaching company (TAC). Students drill
the math that appears on the ACT math test: mainly formulas to memorize, plus
test-taking tricks. They pull it out on their **phones** for short sessions, so
design **mobile-first**: every change must work at phone width (~360px) with
no sideways scrolling, big tap targets, and no hover-only behavior. Check a
desktop layout second.

The site is split by math level, one page per level. The perfect-score page (`perfect-score-math.qmd`, formerly "advanced") is for
the hard last questions of the test. Its games are timed and its questions are
tricky but doable in your head (rules in `_README/design_decisions.md`).
Settled choices about audience, levels, progress and tricks are in
`_README/design_decisions.md` ("Page & audience").

## Site

Quarto website (`_quarto.yml`, output in `docs/` for GitHub Pages) with formula
practice games. There are two pages,
`index.qmd` (basics) and `perfect-score-math.qmd` (last-15-questions topics), each built
from one file per game under `topic/<topic>/_*.qmd` by a Lua filter
(`_extensions/quiz/`). New pages must be added to `project.render` in `_quarto.yml`.

## How a page is built

- A page lists topics as `::: {.topic folder="topic/<name>" title="..."}` lines
  (page order = line order, first one starts open) and ends with `::: {.quiz-results}`.
- `quiz.lua` runs `at: pre-ast` and expands each topic line into callouts/tabsets
  from every `_*.qmd` in the folder (front matter `type:` picks the game). Bad files
  stop the render with `[quiz] <file>: <problem>`.
- `quiz.js` makes the games interactive, scores per topic and saves progress in the
  browser; `quiz.css` styles them.
- The `diagram` filter then compiles ```` ```{.tikz} ```` blocks with lualatex
  (Inkscape for SVG). The TikZ preamble is `diagram.engine.tikz.header-includes`
  in `_quarto.yml`: one LaTeX command per list item.
- `login.html` (a client-side login overlay) is included before the body of every page.

## Private material

- The owner's strategy and formula sheets are for reference only. Never commit
  them, copy their text into the repo, or upload them anywhere.

## Git

- Never run `git push` (or push any other way, e.g. GitHub API file writes) until the user explicitly tells you to push. Committing locally is fine.

## Where things are documented

- `_README/design_decisions.md`: **the decisions the owner made** (one page,
  auto-discovered files, four game types (multiple choice, Memory Match, Wordle, parentheses puzzle), scoring, persistence, ...). Read it
  before changing structure or behavior, and update it when the owner changes a decision.
- `_README/lua_filter.md`: how the filter, `quiz.js` and `quiz.css` fit
  together, and the step-by-step recipe for **adding a new question type**.
- Skill `quiz-authoring`: adding or editing games, topics and question types.
- Skill `quiz-latex-style`: how math, TikZ and the writing voice should look.
- `topic/_template/`: copy-me example file for each type.

## Checks

- Run `scripts/check.sh --templates` after any change. It renders the site plus
  the templates and fails on filter, Quarto or TikZ errors. (Quarto exits 0 even
  when the filter fails, so don't trust the exit code of a bare `quarto render`.)
- Commit the re-rendered `docs/` together with the source change.
- Render with **Quarto 1.11.9** (the owner's version). `docs/` built by two
  Quarto versions references `site_libs/` files that don't exist, which leaves a
  page unstyled. Re-render both pages whenever the version changes.
- Files are stored with LF line endings (`.gitattributes`). CRLF breaks
  `scripts/check.sh` and `.gitignore`.
