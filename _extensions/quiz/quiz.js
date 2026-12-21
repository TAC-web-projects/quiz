/*
  quiz.js: the interactive parts of the quiz page.

  The Lua filter (quiz.lua) writes plain HTML like
      <div class="quiz-game quiz-wordle" data-game="circles/wordle-area" data-lhs="A =" ...>
  and this file brings each one to life.

  Adding a question type = one Quiz.register(...) call (see the bottom of
  this file and _README/lua_filter.md):

      Quiz.register("mytype", {
        init(el, game) { ... },      // build the widget inside el
        summary(state) { ... },      // -> { solved: true/false, detail: "..." }
      });

  `game.state` is this game's saved progress (or {} the first time), and
  `game.save(newState)` stores it in the browser so it survives a reload.
*/
(() => {
  // ---------------------------------------------------------------- storage
  const STORE_KEY = "tac-quiz-progress-v1";
  let progress = {};
  try { progress = JSON.parse(localStorage.getItem(STORE_KEY)) || {}; } catch (e) { progress = {}; }
  const persist = () => {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(progress)); } catch (e) { /* private mode */ }
  };

  // ---------------------------------------------------------------- registry
  const types = {};
  const listeners = [];   // called whenever any game saves (refreshes results)

  const Quiz = {
    register(name, def) { types[name] = def; },
    onChange(fn) { listeners.push(fn); },
    types,
  };
  window.Quiz = Quiz;

  function startGame(el) {
    const type = [...el.classList].find(c => c.startsWith("quiz-") && c !== "quiz-game").slice(5);
    const def = types[type];
    if (!def) { console.warn("quiz.js: no Quiz.register for type", type); return; }
    const id = el.dataset.game;
    const game = {
      id,
      get state() { return progress[id] || {}; },
      save(state) {
        progress[id] = state;
        persist();
        listeners.forEach(fn => fn());
      },
    };
    def.init(el, game);
  }

  // ---------------------------------------------------------------- helpers
  const h = (html) => {
    const t = document.createElement("template");
    t.innerHTML = html.trim();
    return t.content.firstElementChild;
  };

  // 83.4 seconds -> "1:23.4"
  const fmtTime = (sec) => {
    const m = Math.floor(sec / 60), s = (sec - 60 * m).toFixed(1);
    return `${m}:${s.padStart(4, "0")}`;
  };

  const shuffle = (arr) => {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  };

  // ======================================================== MEMORY MATCH
  // el contains pre-rendered faces: <span class="mm-face" data-pair="0" data-side="name">…</span>,
  // one "name" and one "formula" per pair. MathJax has already typeset them, so we
  // only move them into card buttons and show/hide them.
  //
  // All cards share one grid and never move. Picking a card dims (and locks) the
  // other cards of the same kind, so the next pick is always from the other kind;
  // tapping the picked card again puts it back.
  //
  // data-face-up="true" (front matter `face-up: true`): every card is visible from
  // the start, the names come first in table order, then the shuffled formulas.
  // A wrong pair flashes red instead of flipping back.
  //
  // data-timed="true" (perfect-score page): a clock starts at the first tap and
  // stops when the board is done; best/last times (seconds) are kept in the state.
  // An unfinished timed board starts over on reload.
  //
  // state = { found: [pair numbers], mismatches: n, done: true/false, best, last }
  Quiz.register("memory", {
    init(el, game) {
      const faces = [...el.querySelectorAll(".mm-face")];
      const pairs = Number(el.dataset.pairs);
      const faceUp = el.dataset.faceUp === "true";
      const status = h(`<p class="mm-status"></p>`);
      const grid = h(`<div class="mm-grid"></div>`);
      const resetBtn = h(`<button class="btn btn-secondary mb-2">Reset &amp; shuffle</button>`);
      el.querySelector(".mm-faces").remove();
      el.classList.toggle("mm-face-up", faceUp);
      const timed = el.dataset.timed === "true";
      const clock = h(`<p class="mm-clock"></p>`);
      el.append(resetBtn, status, ...(timed ? [clock] : []), grid);

      let cards = [], first = null, busy = false, timer;
      let t0 = null, tick = null;
      const showClock = (sec) => {
        const b = game.state.best;
        clock.textContent = `⏱ ${fmtTime(sec)}` + (b != null ? ` · Your best: ${fmtTime(b)}` : "");
      };
      const stopClock = () => { clearInterval(tick); t0 = null; };

      const showStatus = () => {
        const s = game.state, found = (s.found || []).length;
        status.textContent = found === pairs
          ? `All matched! 🎉 (${s.mismatches || 0} mismatches)`
          : `Pairs found: ${found} / ${pairs}`;
      };

      // Shrink a card's text until it fits on one line (long formulas on phones).
      const fit = (card) => {
        card.face.style.fontSize = "";
        for (let s = 95; s >= 50 && card.btn.scrollWidth > card.btn.clientWidth; s -= 5) card.face.style.fontSize = s + "%";
      };
      const flip = (card, up) => {
        card.btn.classList.toggle("open", up);
        if (up) fit(card);
      };
      // Pick / un-pick a card. Face-down cards flip; face-up cards get highlighted.
      const pick = (card, on) => faceUp ? card.btn.classList.toggle("mm-selected", on) : flip(card, on);
      // Dim (and lock) or restore every unmatched card of one kind except `except`.
      const lockSide = (side, locked, except) => {
        for (const c of cards) {
          if (c.side !== side || c === except || c.matched) continue;
          c.btn.disabled = locked;
          c.btn.classList.toggle("mm-locked", locked);
        }
      };
      const markMatched = (c) => {
        c.matched = true;
        c.btn.disabled = true;
        c.btn.className = "btn mm-card mm-matched open";
      };

      function choose(card) {
        if (busy || card.matched) return;
        if (timed && t0 === null && !game.state.done) {
          t0 = performance.now();
          tick = setInterval(() => showClock((performance.now() - t0) / 1000), 100);
        }
        if (first === card) {                       // tap the picked card again: put it back
          pick(card, false); lockSide(card.side, false); first = null; return;
        }
        pick(card, true);
        if (!first) { first = card; lockSide(card.side, true, card); return; }

        const a = first, b = card;
        const s = { found: [...(game.state.found || [])], mismatches: game.state.mismatches || 0, best: game.state.best };
        if (a.pair === b.pair) {                    // match: both turn green and stay
          markMatched(a); markMatched(b);
          s.found.push(Number(a.pair));
          lockSide(a.side, false);
          first = null;
        } else {                                    // no match: undo after a moment
          s.mismatches++;
          busy = true;
          if (faceUp) { a.btn.classList.add("mm-wrong"); b.btn.classList.add("mm-wrong"); }
          timer = setTimeout(() => {
            for (const c of [a, b]) { pick(c, false); c.btn.classList.remove("mm-wrong"); }
            lockSide(a.side, false);
            first = null; busy = false;
          }, faceUp ? 800 : 1200);
        }
        s.done = s.found.length === pairs;
        let newBest = false;
        if (s.done && timed && t0 !== null) {
          s.last = (performance.now() - t0) / 1000;
          newBest = s.best == null || s.last < s.best;
          if (newBest) s.best = s.last;
          stopClock();
        }
        game.save(s);
        showStatus();
        if (s.done && timed && s.last != null) {
          showClock(s.last);
          if (newBest) clock.textContent += " · New best! 🎉";
        }
      }

      function deal() {
        clearTimeout(timer);
        stopClock();
        first = null; busy = false; cards = [];
        grid.replaceChildren();
        const found = game.state.found || [];
        // Two columns: names on the left, formulas on the right, so a name like
        // "Law of cosines" always sits across from a formula. Formulas are shuffled;
        // names are too, except on face-up boards (table order, e.g. F, O, I, L).
        const names = faces.filter(f => f.dataset.side === "name");
        const formulas = shuffle(faces.filter(f => f.dataset.side !== "name"));
        if (!faceUp) shuffle(names);
        const order = names.flatMap((n, i) => [n, formulas[i]]);
        for (const face of order) {
          const btn = h(`<button class="btn btn-outline-primary mm-card"><span class="mm-q">?</span></button>`);
          btn.append(face);
          const card = { btn, face, pair: face.dataset.pair, side: face.dataset.side || "name", matched: false };
          btn.onclick = () => choose(card);
          grid.append(btn);
          cards.push(card);
          if (found.includes(Number(card.pair))) markMatched(card);
          if (faceUp || card.matched) flip(card, true);
        }
        showStatus();
        if (timed) showClock(game.state.done && game.state.last != null ? game.state.last : 0);
      }

      resetBtn.onclick = () => { game.save({ found: [], mismatches: 0, best: game.state.best }); deal(); };
      if (timed && !game.state.done && (game.state.found || []).length)
        game.save({ found: [], mismatches: 0, best: game.state.best });   // an unfinished run can't be timed
      deal();
      // Fonts can finish loading after we deal; re-fit the open cards then.
      const refit = () => cards.filter(c => c.btn.classList.contains("open")).forEach(fit);
      document.fonts && document.fonts.ready.then(refit);
      // Saved matches in a closed topic or hidden slide were measured at width 0; re-fit once shown.
      new ResizeObserver(() => { if (grid.clientWidth > 0) refit(); }).observe(grid);
    },

    summary(s) {
      const found = (s.found || []).length;
      if (found === 0 && !s.mismatches) return { solved: false, detail: "not started" };
      const miss = `${s.mismatches || 0} mismatch${s.mismatches === 1 ? "" : "es"}`;
      const best = s.best != null ? `, best time ${fmtTime(s.best)}` : "";
      if (found === 0 && best) return { solved: false, detail: `not finished this time${best}` };
      return s.done
        ? { solved: true, detail: `solved, ${miss}${best}` }
        : { solved: false, detail: `${found} pair${found === 1 ? "" : "s"} found so far, ${miss}` };
    },
  });

  // ======================================================== FORMULA WORDLE
  // data-lhs="A =", data-answer="π r ²", data-keys="π r d 2 ² C θ ½", data-tries="6"
  // state = { guesses: [["π","r","²"], ...] }  (replayed on reload)
  Quiz.register("wordle", {
    init(el, game) {
      const lhs = el.dataset.lhs;
      const answer = el.dataset.answer.split(" ");
      const keys = el.dataset.keys.split(" ");
      const maxTries = Number(el.dataset.tries || 6);
      const look = {                       // [tile classes, key classes] for each result
        success: ["bg-success text-white", "btn-success"],
        warning: ["wordle-yellow", "wordle-yellow"],
        secondary: ["bg-secondary text-white", "btn-secondary"],
      };
      const tileCls = "wordle-tile border rounded fs-4 d-inline-flex align-items-center justify-content-center";
      const board = h(`<div class="d-flex flex-column gap-1 mb-2"></div>`);
      const msg = h(`<p class="wordle-msg"></p>`);
      const kb = h(`<div class="d-flex flex-wrap gap-1 mb-3"></div>`);
      // Second row: Enter, Reset, and (when there are several Wordles) Previous / Next.
      const enterBtn = h(`<button class="btn btn-primary">Enter</button>`);
      const resetBtn = h(`<button class="btn btn-secondary">Reset</button>`);
      const controls = h(`<div class="wordle-controls"></div>`);
      controls.append(enterBtn, resetBtn);
      if (Number(el.dataset.count) > 1) {
        const nav = h(`<div class="wordle-nav">
          <button class="btn btn-outline-primary" data-bs-slide="prev" aria-label="Previous Wordle"><i class="bi bi-arrow-left"></i><span class="wordle-nav-text"> Previous</span></button>
          <button class="btn btn-outline-primary" data-bs-slide="next" aria-label="Next Wordle"><span class="wordle-nav-text">Next </span><i class="bi bi-arrow-right"></i></button>
        </div>`);
        nav.querySelectorAll("button").forEach(b => b.dataset.bsTarget = el.dataset.carousel);
        controls.append(nav);
      }
      const keyBtns = {};
      let typed, locked, row, guesses, done;

      // Full guess: locked greens stay put; typed symbols fill the other blanks in order
      const full = () => { let j = 0; return answer.map((a, i) => locked[i] ? a : typed[j++]); };
      const blanks = () => locked.filter(x => !x).length;

      // Wordle rules: greens first, then yellows use up whatever answer symbols are left
      function score(g) {
        const left = answer.filter((a, i) => g[i] !== a);
        return g.map((s, i) =>
          s === answer[i] ? "success"
            : left.includes(s) ? (left.splice(left.indexOf(s), 1), "warning")
              : "secondary");
      }

      // If a row (left side + tiles) is too wide for the screen, show the left
      // side once above the board instead of at the start of every row.
      const lhsTop = h(`<div class="wordle-lhs-top fs-4 mb-1"></div>`);
      lhsTop.textContent = lhs + " …";
      const checkFit = () => {
        el.classList.remove("wordle-lhs-above");
        el.style.removeProperty("--tile");
        const first = board.firstElementChild;
        const overflows = () => first && first.scrollWidth > first.clientWidth + 1;
        if (!overflows()) return;
        el.classList.add("wordle-lhs-above");
        // Still too wide (many tiles): shrink the tiles to share the width.
        if (overflows()) {
          const gap = 4, n = answer.length;
          el.style.setProperty("--tile", Math.floor((first.clientWidth - gap * (n - 1)) / n) + "px");
        }
      };

      function newRow() {
        row = h(`<div class="wordle-row d-flex gap-1 align-items-center"><span class="wordle-lhs fs-4 me-2"></span></div>`);
        row.firstChild.textContent = lhs;
        answer.forEach((a, i) => {
          const tile = h(`<span class="${tileCls} ${locked[i] ? look.success[0] : ""}"></span>`);
          tile.textContent = locked[i] ? a : "";
          row.append(tile);
        });
        board.append(row);
      }

      function submit(g) {
        score(g).forEach((c, i) => {
          row.children[i + 1].className = `${tileCls} ${look[c][0]}`;
          row.children[i + 1].textContent = g[i];
          if (c === "success") locked[i] = true;                  // greens carry over to the next row
          const b = keyBtns[g[i]], rank = ["secondary", "warning", "success"].indexOf(c);
          if (b && rank > b.rank) { b.rank = rank; b.className = `btn fs-5 ${look[c][1]}`; }  // keys keep their best color
        });
        guesses.push(g);
        if (locked.every(Boolean)) { done = true; msg.textContent = `Solved in ${guesses.length} ${guesses.length === 1 ? "try" : "tries"}! 🎉`; }
        else if (guesses.length === maxTries) { done = true; msg.textContent = `Out of tries. The answer is ${lhs} ${answer.join("")}`; }
        else { typed = []; newRow(); msg.textContent = ""; }
      }

      function press(k) {
        if (done) return;
        if (k === "⌫") typed.pop();
        else if (k !== "Enter") { if (typed.length < blanks()) typed.push(k); }
        else if (typed.length < blanks()) { msg.textContent = "Fill every blank first."; return; }
        else {
          submit(full());
          game.save({ guesses, solved: locked.every(Boolean), max: maxTries });
          return;
        }
        full().forEach((s, i) => row.children[i + 1].textContent = s ?? "");
      }

      function reset(replay) {
        board.replaceChildren();
        typed = []; locked = answer.map(() => false); guesses = []; done = false; msg.textContent = "";
        for (const b of Object.values(keyBtns)) { b.rank = -1; b.className = "btn btn-outline-primary fs-5"; }
        newRow();
        for (const g of replay) submit(g);   // restore saved progress
      }

      for (const k of [...keys, "⌫"]) {
        keyBtns[k] = h(`<button style="min-width:2.5em"></button>`);
        keyBtns[k].textContent = k;
        keyBtns[k].onclick = () => press(k);
        kb.append(keyBtns[k]);
      }
      enterBtn.onclick = () => press("Enter");
      resetBtn.onclick = () => { game.save({ guesses: [] }); reset([]); };
      el.append(lhsTop, board, msg, kb, controls);
      reset(game.state.guesses || []);
      // Measure once visible (topics/slides start hidden), and on resize.
      let lastWidth = 0;
      new ResizeObserver(() => {
        const w = el.clientWidth;
        if (w > 0 && w !== lastWidth) { lastWidth = w; checkFit(); }
      }).observe(el);
      document.fonts && document.fonts.ready.then(checkFit);
    },

    summary(s) {
      const n = (s.guesses || []).length;
      const tries = `${n} ${n === 1 ? "try" : "tries"}`;
      if (n === 0) return { solved: false, detail: "not started" };
      if (s.solved) return { solved: true, detail: `solved in ${tries}` };
      if (n >= (s.max || 6)) return { solved: false, detail: `out of tries (${tries})` };
      return { solved: false, detail: `${tries} so far` };
    },
  });

  // ======================================================== MULTIPLE CHOICE
  // el contains <div class="choice-option" data-correct="true|false">…</div> per option,
  // already typeset by MathJax. Each becomes a button. A wrong pick turns red and
  // stays disabled; the right pick turns green and ends the question.
  // state = { wrong: [option numbers], solved: true/false }
  Quiz.register("choice", {
    init(el, game) {
      const box = el.querySelector(".choice-options");
      const options = [...box.children];
      const msg = h(`<p class="choice-msg"></p>`);
      const resetBtn = h(`<button class="btn btn-secondary btn-sm">Try again</button>`);
      const btns = options.map((opt, i) => {
        const b = h(`<button class="btn btn-outline-primary choice-btn"></button>`);
        b.append(...opt.childNodes);
        b.dataset.i = i;
        b.dataset.correct = opt.dataset.correct;
        b.onclick = () => pick(i);
        return b;
      });
      box.replaceChildren(...(el.dataset.order === "fixed" ? btns : shuffle([...btns])));
      el.append(msg, resetBtn);
      // Inside a timed set (perfect-score page) setupTimed() runs the reset and
      // listens for these events; the per-question "Try again" is not used.
      const timed = !!el.closest(".quiz-timed");
      const tell = (name) => el.dispatchEvent(new CustomEvent(name, { bubbles: true }));

      const show = () => {
        const s = game.state, wrong = s.wrong || [];
        btns.forEach((b, i) => {
          const isWrong = wrong.includes(i), isRight = !!s.solved && b.dataset.correct === "true";  // !!: toggle(x, undefined) would add the class
          b.classList.toggle("choice-wrong", isWrong);
          b.classList.toggle("choice-right", isRight);
          b.disabled = isWrong || !!s.solved;
        });
        msg.textContent = s.solved
          ? (wrong.length ? `Correct, after ${wrong.length} wrong ${wrong.length === 1 ? "pick" : "picks"}.` : "Correct on the first try! 🎉")
          : wrong.length ? "Not that one. Try another option." : "";
        resetBtn.hidden = timed || (!s.solved && !wrong.length);
      };
      function pick(i) {
        const s = { wrong: [...(game.state.wrong || [])], solved: !!game.state.solved };
        if (s.solved) return;
        let event = null;
        if (btns[i].dataset.correct === "true") { s.solved = true; event = "quiz-solved"; }
        else if (!s.wrong.includes(i)) { s.wrong.push(i); event = "quiz-wrong"; }
        game.save(s);
        show();
        if (timed && event) tell(event);
      }
      const reset = () => {
        game.save({ wrong: [], solved: false });
        if (el.dataset.order !== "fixed") box.replaceChildren(...shuffle([...btns]));
        show();
      };
      resetBtn.onclick = reset;
      el.quizReset = reset;   // used by setupTimed()
      show();
    },

    summary(s) {
      const w = (s.wrong || []).length;
      if (!s.solved && !w) return { solved: false, detail: "not started" };
      const miss = `${w} wrong ${w === 1 ? "pick" : "picks"}`;
      return s.solved ? { solved: true, detail: w ? `solved, ${miss}` : "solved on the first try" }
        : { solved: false, detail: `${miss} so far` };
    },
  });

  // ======================================================== PARENTHESES PUZZLE
  // data-expression="− 1 · x · − 1 + x" (tokens; the gaps between them are tappable),
  // data-target="x²", data-x="2" (optional: only check at this x), data-pairs="1".
  // The student's version is evaluated as arithmetic, so every correct placement counts.
  // state = { marks: [[gap, "(" or ")"], ...], tries: n, solved: true/false }

  // A tiny calculator: + − · × ÷ ^ ², unary minus, parentheses, numbers and x.
  // calc("−1·x·−(1+x)", 3) → 12. Throws on a malformed expression.
  function calc(src, x) {
    const toks = src.replace(/\s+/g, "").match(/\d+(?:\.\d+)?|./gu) || [];
    let p = 0;
    const peek = () => toks[p];
    const take = (t) => { if (toks[p] !== t) throw new Error("expected " + t); p++; };
    const isMinus = (t) => t === "−" || t === "-";
    function expr() {
      let v = term();
      while (peek() === "+" || isMinus(peek())) v = toks[p++] === "+" ? v + term() : v - term();
      return v;
    }
    function term() {
      let v = unary();
      for (;;) {
        const t = peek();
        if (t === "·" || t === "×" || t === "*") { p++; v *= unary(); }
        else if (t === "÷" || t === "/") { p++; v /= unary(); }
        else return v;
      }
    }
    function unary() { if (isMinus(peek())) { p++; return -unary(); } return power(); }
    function power() {
      let v = atom();
      if (peek() === "²") { p++; return v * v; }
      if (peek() === "^") { p++; return Math.pow(v, unary()); }
      return v;
    }
    function atom() {
      const t = toks[p++];
      if (t === "(") { const v = expr(); take(")"); return v; }
      if (t === "x") return x;
      if (t !== undefined && /^\d/.test(t)) return Number(t);
      throw new Error("unexpected " + t);
    }
    const v = expr();
    if (p !== toks.length) throw new Error("unexpected " + toks[p]);
    return v;
  }
  Quiz.calc = calc;

  Quiz.register("parens", {
    init(el, game) {
      const tokens = el.dataset.expression.split(" ");
      const target = el.dataset.target;
      const fixedX = el.dataset.x === "" ? null : calc(el.dataset.x, 0);
      const pairsNeeded = Number(el.dataset.pairs || 1);
      const xs = fixedX === null ? [3, -2, 0.5, 5, -7] : [fixedX];

      const expr = h(`<div class="parens-expr" role="group" aria-label="Expression: tap a gap to add a parenthesis"></div>`);
      const msg = h(`<p class="parens-msg"></p>`);
      const checkBtn = h(`<button class="btn btn-primary">Check</button>`);
      const undoBtn = h(`<button class="btn btn-outline-secondary">Undo</button>`);
      const clearBtn = h(`<button class="btn btn-secondary">Clear</button>`);
      const controls = h(`<div class="parens-controls"></div>`);
      controls.append(checkBtn, undoBtn, clearBtn);
      el.append(expr, msg, controls);

      let marks = [...(game.state.marks || [])];   // [[gap, "(" | ")"], ...] in the order placed
      let solved = !!game.state.solved;
      const gaps = [];
      tokens.forEach((t, i) => {
        const g = h(`<button class="parens-gap" aria-label="gap ${i + 1}"></button>`);
        g.onclick = () => tap(i);
        gaps.push(g);
        const span = h(`<span class="parens-token"></span>`);
        span.textContent = t;
        expr.append(g, span);
      });
      const end = h(`<button class="parens-gap" aria-label="gap ${tokens.length + 1}"></button>`);
      end.onclick = () => tap(tokens.length);
      gaps.push(end);
      expr.append(end);

      const openGap = () => {           // the "(" still waiting for its ")"
        const opens = marks.filter(m => m[1] === "(").length, closes = marks.length - opens;
        return opens > closes ? marks[marks.length - 1][0] : null;
      };
      // Text of the gap: closing parentheses first, then opening ones ("a)(b").
      const gapText = (i) => marks.filter(m => m[0] === i && m[1] === ")").map(() => ")").join("")
        + marks.filter(m => m[0] === i && m[1] === "(").map(() => "(").join("");
      const build = () => tokens.map((t, i) => gapText(i) + t).join(" ") + " " + gapText(tokens.length);

      // Shrink a long expression a little to fit one line; if that isn't enough,
      // wrap it onto two lines (shrinking further would make the gaps too small to tap).
      const fit = () => {
        expr.style.fontSize = "";
        expr.classList.remove("parens-wrap");
        for (let s = 1.5; s >= 1.2 && expr.scrollWidth > expr.clientWidth; s -= 0.1) expr.style.fontSize = s.toFixed(1) + "rem";
        if (expr.scrollWidth > expr.clientWidth) expr.classList.add("parens-wrap");
      };
      const draw = () => {
        const open = openGap();
        gaps.forEach((g, i) => {
          g.textContent = gapText(i);
          g.classList.toggle("parens-filled", g.textContent !== "");
          g.classList.toggle("parens-pending", i === open);
          g.disabled = solved;
        });
        checkBtn.disabled = undoBtn.disabled = solved;
      };
      const save = (extra) => game.save({ ...game.state, marks, solved, ...extra });

      function tap(i) {
        if (solved) return;
        const open = openGap();
        msg.textContent = "";
        if (open === null) {
          if (marks.length / 2 >= pairsNeeded) {
            msg.textContent = `That's ${pairsNeeded} ${pairsNeeded === 1 ? "pair" : "pairs"} already. Press Check, or Undo / Clear to move them.`;
            return;
          }
          marks.push([i, "("]);
        } else if (i <= open) {
          marks.pop();                                  // tapped at or left of "(": move it
          if (i < open) marks.push([i, "("]);
        } else {
          marks.push([i, ")"]);
        }
        save();
        draw();
      }

      const fmt = (v) => Number.isFinite(v) ? String(Math.round(v * 1e4) / 1e4).replace("-", "−") : "undefined";
      checkBtn.onclick = () => {
        if (openGap() !== null) { msg.textContent = "Tap a gap to the right to close the parenthesis."; return; }
        if (marks.length / 2 < pairsNeeded) {
          msg.textContent = `Place ${pairsNeeded} ${pairsNeeded === 1 ? "pair" : "pairs"} of parentheses first: tap a gap for "(", then a gap to its right for ")".`;
          return;
        }
        const tries = (game.state.tries || 0) + 1;
        let theirs;
        try { theirs = xs.map(x => calc(build(), x)); }
        catch (e) { msg.textContent = "That doesn't make a complete expression inside the parentheses. Try other gaps."; return; }
        const want = xs.map(x => calc(target, x));
        const bad = xs.findIndex((x, k) => !(Math.abs(theirs[k] - want[k]) < 1e-9));
        solved = bad === -1;
        save({ tries });
        draw();
        if (solved) msg.textContent = `Correct${tries === 1 ? " on the first try! 🎉" : `, in ${tries} tries.`}`;
        else {
          const x = fmt(xs[bad]);
          msg.textContent = fixedX === null
            ? `Not yet: with x = ${x}, yours equals ${fmt(theirs[bad])}, but ${target} = ${fmt(want[bad])}.`
            : `Not yet: with x = ${x}, yours equals ${fmt(theirs[bad])}, not ${fmt(want[bad])}.`;
        }
      };
      undoBtn.onclick = () => { marks.pop(); msg.textContent = ""; save(); draw(); };
      clearBtn.onclick = () => { marks = []; solved = false; msg.textContent = ""; save(); draw(); };

      draw();
      if (solved) msg.textContent = "Solved! 🎉";
      new ResizeObserver(() => { if (el.clientWidth > 0) fit(); }).observe(el);
    },

    summary(s) {
      const n = s.tries || 0, tries = `${n} ${n === 1 ? "try" : "tries"}`;
      if (s.solved) return { solved: true, detail: `solved in ${tries}` };
      return { solved: false, detail: n ? `${tries} so far` : "not started" };
    },
  });

  // ======================================================== PAGE-WIDE PIECES

  // Shuffle buttons: put a carousel's slides in random order, show the new first
  // one, and renumber the "1 of N" titles. Games keep their progress.
  function setupShuffle() {
    for (const btn of document.querySelectorAll("[data-shuffle]")) {
      const inner = document.querySelector(btn.dataset.shuffle + " .carousel-inner");
      btn.onclick = () => shuffle([...inner.children]).forEach((item, i) => {
        item.classList.toggle("active", i === 0);
        item.querySelector(".slide-num").textContent = i + 1;
        inner.append(item);
      });
    }
  }

  // Timed sets (page front matter `quiz-timed-choice: true`, built by quiz.lua's
  // timed_set): Start shuffles the questions and their options, then shows them one
  // at a time. A right answer moves on; each wrong pick adds PENALTY seconds.
  // The best time is saved as progress["<topic>/timed"] = { best, last } (seconds).
  // Reloading in the middle of a run drops that run.
  const PENALTY = 10;

  function setupTimed() {
    for (const set of document.querySelectorAll(".quiz-timed")) {
      const inner = set.querySelector(".carousel-inner");
      const clock = set.querySelector(".timed-clock");
      const count = set.querySelector(".timed-count");
      const penaltyEl = set.querySelector(".timed-penalty");
      const bestEl = set.querySelector(".timed-best");
      const result = set.querySelector(".timed-result");
      const pauseBtn = set.querySelector("[data-timed-pause]");
      let items = [], at = 0, wrong = 0, t0 = 0, tick = null;
      let pausedAt = null, pausedTotal = 0;   // ms; paused time doesn't count

      const saved = () => progress[set.dataset.set] || {};
      const elapsed = () => ((pausedAt ?? performance.now()) - t0 - pausedTotal) / 1000 + PENALTY * wrong;
      const runClock = () => {
        clearInterval(tick);
        tick = setInterval(() => { clock.textContent = fmtTime(elapsed()); }, 100);
      };
      const showBest = () => {
        const b = saved().best;
        bestEl.textContent = b != null ? `Your best: ${fmtTime(b)}` : "";
      };
      const show = (i) => {
        at = i;
        items.forEach((item, j) => item.classList.toggle("active", j === i));
        count.textContent = `${i + 1} / ${items.length}`;
      };

      function start() {
        items = shuffle([...inner.children]);
        items.forEach((item, i) => {
          inner.append(item);
          const num = item.querySelector(".slide-num");
          if (num) num.textContent = i + 1;
          // back to the Question tab, in case a Hint or Solution was left open
          const firstTab = item.querySelector(".nav-tabs .nav-link");
          if (firstTab && window.bootstrap) bootstrap.Tab.getOrCreateInstance(firstTab).show();
          item.querySelector(".quiz-choice").quizReset();
        });
        wrong = 0;
        penaltyEl.textContent = "";
        show(0);
        set.classList.remove("done", "paused");
        set.classList.add("running");
        pauseBtn.textContent = "Pause";
        t0 = performance.now();
        pausedAt = null; pausedTotal = 0;
        runClock();
        set.querySelector(".timed-bar").scrollIntoView({ block: "start", behavior: "smooth" });
      }

      // Pause: the clock stops and the Hint / Solution tabs appear. Picking an
      // answer (or Resume) starts the clock again.
      function pause() {
        if (pausedAt !== null) return resume();
        pausedAt = performance.now();
        clearInterval(tick);
        clock.textContent = fmtTime(elapsed());
        set.classList.add("paused");
        pauseBtn.textContent = "Resume";
      }
      function resume() {
        if (pausedAt === null) return;
        pausedTotal += performance.now() - pausedAt;
        pausedAt = null;
        set.classList.remove("paused");
        pauseBtn.textContent = "Pause";
        // back to the Question tab of the current question
        const firstTab = items[at] && items[at].querySelector(".nav-tabs .nav-link");
        if (firstTab && window.bootstrap) bootstrap.Tab.getOrCreateInstance(firstTab).show();
        runClock();
      }

      function finish() {
        clearInterval(tick);
        set.classList.remove("paused");
        const time = elapsed(), prev = saved().best;
        const best = prev == null ? time : Math.min(prev, time);
        progress[set.dataset.set] = { best, last: time };
        persist();
        listeners.forEach(fn => fn());
        clock.textContent = fmtTime(time);
        result.textContent = `Time: ${fmtTime(time)}`
          + (wrong ? ` (including ${PENALTY * wrong} s for ${wrong} wrong ${wrong === 1 ? "pick" : "picks"})` : ", no wrong picks")
          + (prev == null || time < prev ? ". New best! 🎉" : `. Your best: ${fmtTime(best)}.`)
          + " Hints and solutions are open now.";
        show(0);   // review from the first question
        set.classList.remove("running");
        set.classList.add("done");
        showBest();
      }

      set.addEventListener("quiz-wrong", () => {
        if (!set.classList.contains("running")) return;
        resume();
        wrong++;
        penaltyEl.textContent = `+${PENALTY * wrong} s`;
      });
      set.addEventListener("quiz-solved", () => {
        if (!set.classList.contains("running")) return;
        resume();
        const next = at + 1;
        // a short pause so the green answer is seen
        setTimeout(() => (next < items.length ? show(next) : finish()), 350);
      });
      set.querySelectorAll("[data-timed-start]").forEach(b => { b.onclick = start; });
      pauseBtn.onclick = pause;
      showBest();
    }
  }

  // "Your best times" at the end of each topic (timed pages): the Multiple Choice
  // run and every Memory Match board. Kept up to date as games finish.
  function setupTopicBests() {
    const boxes = [...document.querySelectorAll(".quiz-topic-bests")];
    if (!boxes.length) return;
    const render = () => boxes.forEach(box => {
      const body = box.closest(".quiz-topic-body");
      const rows = [];
      const set = body.querySelector(".quiz-timed");
      if (set) rows.push(["Multiple Choice", (progress[set.dataset.set] || {}).best]);
      for (const el of body.querySelectorAll(".quiz-memory")) {
        rows.push([`Memory Match: ${el.dataset.title}`, (progress[el.dataset.game] || {}).best]);
      }
      const ul = h(`<ul></ul>`);
      for (const [name, best] of rows) {
        const li = document.createElement("li");
        li.textContent = `${name}: ${best != null ? fmtTime(best) : "not done yet"}`;
        ul.append(li);
      }
      box.replaceChildren(h(`<h4>Your best times</h4>`), ul);
      if (window.MathJax && MathJax.typesetPromise) MathJax.typesetPromise([box]);
    });
    render();
    Quiz.onChange(render);
  }

  // Topic headers open/close with the keyboard too (Enter or Space).
  function setupTopicKeys() {
    for (const h2 of document.querySelectorAll(".quiz-topic-toggle")) {
      h2.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") { e.preventDefault(); h2.click(); }
      });
    }
  }

  // "Check your results": a score per topic, plus the detail of every game.
  function setupResults() {
    const box = document.querySelector(".quiz-results-box");
    if (!box) return;
    const out = box.querySelector(".quiz-results-output");
    let shown = false;

    const render = () => {
      const topics = new Map();
      for (const el of document.querySelectorAll(".quiz-game")) {
        const type = [...el.classList].find(c => c.startsWith("quiz-") && c !== "quiz-game").slice(5);
        const def = types[type];
        if (!def || !def.summary) continue;
        const r = def.summary(progress[el.dataset.game] || {});
        if (!topics.has(el.dataset.topic)) topics.set(el.dataset.topic, { title: el.dataset.topicTitle, games: [] });
        topics.get(el.dataset.topic).games.push({ title: el.dataset.title, section: el.dataset.section || "Other", ...r });
      }
      const bests = new Map();
      for (const set of document.querySelectorAll(".quiz-timed")) {
        const b = (progress[set.dataset.set] || {}).best;
        if (b != null) bests.set(set.dataset.topicTitle, b);
      }
      out.replaceChildren();
      for (const t of topics.values()) {
        const solved = t.games.filter(g => g.solved).length;
        const section = h(`<div class="quiz-result-topic"><h4></h4></div>`);
        section.querySelector("h4").textContent = `${t.title}: ${solved} / ${t.games.length} solved`;
        // One block per game type (Multiple Choice, Memory Match, ...), in page order.
        const kinds = new Map();
        for (const g of t.games) {
          if (!kinds.has(g.section)) kinds.set(g.section, []);
          kinds.get(g.section).push(g);
        }
        for (const [kind, games] of kinds) {
          const block = h(`<div class="quiz-result-kind"><h5></h5><ul></ul></div>`);
          const done = games.filter(g => g.solved).length;
          block.querySelector("h5").textContent = `${kind}: ${done} / ${games.length}`
            + (kind === "Multiple Choice" && bests.has(t.title) ? ` · best time ${fmtTime(bests.get(t.title))}` : "");
          for (const g of games) {
            const li = document.createElement("li");
            li.textContent = `${g.solved ? "✅" : "⬜"} ${g.title}: ${g.detail}`;
            block.querySelector("ul").append(li);
          }
          section.append(block);
        }
        out.append(section);
      }
      // Titles may contain math written as \( ... \); typeset it.
      if (window.MathJax && MathJax.typesetPromise) MathJax.typesetPromise([out]);
    };

    box.querySelector("[data-quiz-results]").onclick = () => { shown = true; render(); };
    box.querySelector("[data-quiz-reset-all]").onclick = () => {
      if (!confirm("Erase all your progress on this page?")) return;
      // Only this page's games: the other page's progress shares the same store.
      for (const el of document.querySelectorAll(".quiz-game")) delete progress[el.dataset.game];
      for (const el of document.querySelectorAll(".quiz-timed")) delete progress[el.dataset.set];
      persist();
      location.reload();
    };
    Quiz.onChange(() => { if (shown) render(); });   // keep it live once shown
  }

  function start() {
    document.querySelectorAll(".quiz-game").forEach(startGame);
    setupShuffle();
    setupTimed();
    setupTopicBests();
    setupTopicKeys();
    setupResults();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
