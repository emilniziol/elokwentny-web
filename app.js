/* Elokwentny – wersja przeglądarkowa.
 * Słowo dnia liczone tak samo jak w aplikacji (Days.cs + Progress.DailyWord):
 * numer dnia = dni od 1 stycznia 2026 (czas lokalny), słowo = words[(dzień - 323) mod n].
 * Uwaga: words.json musi być identyczny jak w aplikacji (nowe słowa tylko dopisywać na końcu).
 */
(() => {
  "use strict";

  const LAUNCH_DAY = 323;          // 20 listopada 2026 – pierwszy dzień słowa dnia w aplikacji
  const EPOCH = Date.UTC(2026, 0, 1);
  const LIMITS = { letter: 2, check: 1, example: 1 };
  const STORE_KEY = "elokwentny.web.v1";
  const LETTERS = "AĄBCĆDEĘFGHIJKLŁMNŃOÓPQRSŚTUVWXYZŹŻ";
  const KB_ROWS = ["QWERTYUIOP", "ASDFGHJKL", "ZXCVBNM<", "ĄĆĘŁŃÓŚŹŻ"];
  const MONTHS = ["stycznia", "lutego", "marca", "kwietnia", "maja", "czerwca", "lipca",
    "sierpnia", "września", "października", "listopada", "grudnia"];

  const $ = (id) => document.getElementById(id);

  // ---------- Zapis ----------
  function loadSave() {
    let s = null;
    try { s = JSON.parse(localStorage.getItem(STORE_KEY) || "null"); } catch (_) { s = null; }
    return Object.assign({
      v: 1, streak: 0, best: 0, lastSolvedDay: -100000, solved: 0, played: 0, seenHelp: false,
      day: -1, typed: "", locked: "", fromHint: "", example: false, mistakes: 0,
      hints: { letter: 0, check: 0, example: 0 }, result: 0,
    }, s || {});
  }
  function store() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(save)); } catch (_) { /* tryb prywatny itp. */ }
  }

  // ---------- Dni ----------
  function dayNumber(date = new Date()) {
    const local = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
    return Math.round((local - EPOCH) / 86400000) + debugOffset();
  }
  function debugOffset() {
    // Tylko lokalnie: ?d=1 pokazuje słowo z jutra (do testów).
    if (!/^(localhost|127\.0\.0\.1)$/.test(location.hostname)) return 0;
    const d = parseInt(new URLSearchParams(location.search).get("d") || "0", 10);
    return isNaN(d) ? 0 : d;
  }
  function formatDay(day) {
    const d = new Date(EPOCH + day * 86400000);
    return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
  }
  function plural(n, one, few, many) {
    if (n === 1) return one;
    const d = n % 10, t = n % 100;
    return d >= 2 && d <= 4 && (t < 12 || t > 14) ? few : many;
  }

  // ---------- Stan gry ----------
  let save = loadSave();
  let words = [];
  let entry = null;      // { w, p, d, e, l }
  let answer = [];       // litery hasła (wielkie)
  let typed = [];        // wpisane litery ("" = puste)
  let locked = [];       // pole zablokowane (podpowiedź albo potwierdzone „Sprawdź litery”)
  let fromHint = [];     // pole odsłonięte podpowiedzią „Litera”
  let cursor = 0;
  let today = 0;
  let busy = false;

  const finished = () => save.result !== 0;
  const n = () => answer.length;

  async function init() {
    try {
      const res = await fetch("words.json", { cache: "no-cache" });
      words = (await res.json()).words;
    } catch (e) {
      $("definition").textContent = "Nie udało się wczytać słów. Odśwież stronę.";
      return;
    }
    buildKeyboard();
    startDay();
    bindUi();
    tickCountdown();
    setInterval(tickCountdown, 1000);
    if (!save.seenHelp) {
      save.seenHelp = true;
      store();
      openModal("helpModal");
    }
  }

  function startDay() {
    today = dayNumber();
    const count = words.length;
    entry = words[(((today - LAUNCH_DAY) % count) + count) % count];
    answer = Array.from(entry.w.toLocaleUpperCase("pl-PL"));

    if (save.day !== today) {
      save.day = today;
      save.typed = "";
      save.locked = "";
      save.fromHint = "";
      save.example = false;
      save.mistakes = 0;
      save.hints = { letter: 0, check: 0, example: 0 };
      save.result = 0;
      store();
    }
    typed = answer.map((_, i) => {
      const c = (save.typed || "")[i];
      return c && c !== "_" ? c : "";
    });
    locked = answer.map((_, i) => (save.locked || "")[i] === "1");
    fromHint = answer.map((_, i) => (save.fromHint || "")[i] === "1");
    cursor = firstEmpty(0);
    if (cursor < 0) cursor = firstOpen(0);

    renderClue();
    buildTiles();
    renderAll();
  }

  function persist() {
    save.typed = typed.map((c) => c || "_").join("");
    save.locked = locked.map((b) => (b ? "1" : "0")).join("");
    save.fromHint = fromHint.map((b) => (b ? "1" : "0")).join("");
    store();
  }

  // ---------- Kursor ----------
  function firstEmpty(from) {
    for (let k = 0; k < n(); k++) {
      const i = (from + k) % n();
      if (!locked[i] && !typed[i]) return i;
    }
    return -1;
  }
  function firstOpen(from) {
    for (let k = 0; k < n(); k++) {
      const i = (from + k) % n();
      if (!locked[i]) return i;
    }
    return -1;
  }

  // ---------- Wprowadzanie ----------
  function typeLetter(ch) {
    if (busy || finished()) return;
    if (cursor < 0 || locked[cursor]) cursor = firstEmpty(0);
    if (cursor < 0) return;
    const at = cursor;
    typed[at] = ch;
    let next = -1;
    for (let i = at + 1; i < n(); i++) if (!locked[i] && !typed[i]) { next = i; break; }
    if (next < 0) next = firstEmpty(0);
    if (next < 0) for (let i = at + 1; i < n(); i++) if (!locked[i]) { next = i; break; }
    if (next >= 0) cursor = next;
    persist();
    renderTiles();
    pop(at);
    if (typed.every((c) => c)) evaluate();
  }

  function backspace() {
    if (busy || finished()) return;
    if (cursor >= 0 && !locked[cursor] && typed[cursor]) {
      typed[cursor] = "";
    } else {
      const start = cursor < 0 ? n() : cursor;
      let done = false;
      for (let i = start - 1; i >= 0; i--) {
        if (locked[i]) continue;
        cursor = i;
        typed[i] = "";
        done = true;
        break;
      }
      if (!done) return;
    }
    persist();
    renderTiles();
  }

  function moveCursor(dir) {
    if (finished()) return;
    for (let i = cursor + dir; i >= 0 && i < n(); i += dir) {
      if (!locked[i]) { cursor = i; renderTiles(); return; }
    }
  }

  function evaluate() {
    if (typed.join("") === answer.join("")) return win();
    save.mistakes++;
    store();
    busy = true;
    const tilesEl = $("tiles");
    tilesEl.querySelectorAll(".tile").forEach((t, i) => { if (!locked[i]) t.className = "tile wrong"; });
    tilesEl.classList.remove("shake");
    void tilesEl.offsetWidth;
    tilesEl.classList.add("shake");
    toast("To nie to słowo. Spróbuj jeszcze raz!");
    setTimeout(() => { busy = false; tilesEl.classList.remove("shake"); renderTiles(); }, 550);
  }

  function win() {
    busy = true;
    if (save.lastSolvedDay === today - 1) save.streak++;
    else if (save.lastSolvedDay !== today) save.streak = 1;
    save.lastSolvedDay = today;
    save.best = Math.max(save.best, save.streak);
    save.solved++;
    save.played++;
    save.result = 1;
    store();
    const tiles = $("tiles").querySelectorAll(".tile");
    tiles.forEach((t, i) => setTimeout(() => {
      t.classList.add("flip");
      setTimeout(() => { t.className = "tile correct flip"; }, 170);
    }, i * 70));
    setTimeout(() => {
      busy = false;
      confetti();
      renderAll();
      $("result").scrollIntoView({ behavior: "smooth", block: "start" });
    }, tiles.length * 70 + 450);
  }

  function giveUp() {
    if (finished()) return;
    save.result = 2;
    save.played++;
    if (save.lastSolvedDay !== today) save.streak = 0;
    typed = answer.slice();
    persist();
    const tiles = $("tiles").querySelectorAll(".tile");
    tiles.forEach((t, i) => setTimeout(() => {
      t.classList.add("flip");
      setTimeout(() => { t.className = "tile locked flip"; t.textContent = answer[i]; }, 170);
    }, i * 50));
    setTimeout(() => { renderAll(); $("result").scrollIntoView({ behavior: "smooth", block: "start" }); },
      tiles.length * 50 + 450);
  }

  // ---------- Podpowiedzi ----------
  function hintLetter() {
    if (busy || finished() || save.hints.letter >= LIMITS.letter) return;
    let i = cursor;
    if (i < 0 || locked[i]) i = firstOpen(0);
    if (i < 0) return;
    locked[i] = true;
    fromHint[i] = true;
    typed[i] = answer[i];
    save.hints.letter++;
    if (cursor === i) { const e = firstEmpty(i); cursor = e >= 0 ? e : firstOpen(0); }
    persist();
    renderAll();
    flip(i);
    if (typed.every((c) => c)) setTimeout(evaluate, 420);
  }

  function hintCheck() {
    if (busy || finished() || save.hints.check >= LIMITS.check) return;
    const any = typed.some((c, i) => c && !locked[i]);
    if (!any) { toast("Najpierw wpisz kilka liter."); return; }
    let good = 0, bad = 0;
    const wrongIdx = [];
    for (let i = 0; i < n(); i++) {
      if (locked[i] || !typed[i]) continue;
      if (typed[i] === answer[i]) { locked[i] = true; good++; }
      else { typed[i] = ""; bad++; wrongIdx.push(i); }
    }
    save.hints.check++;
    const e = firstEmpty(0);
    cursor = e >= 0 ? e : firstOpen(0);
    persist();
    renderAll();
    const tiles = $("tiles").querySelectorAll(".tile");
    wrongIdx.forEach((i) => { tiles[i].className = "tile wrong"; });
    setTimeout(renderTiles, 700);
    toast(bad === 0 ? `Wszystkie ${good} ${plural(good, "litera jest", "litery są", "liter jest")} dobrze!`
      : `Dobrze: ${good}, źle: ${bad}. Błędne litery usunięte.`);
  }

  function hintExample() {
    if (busy || finished() || save.example || !entry.e) return;
    save.example = true;
    save.hints.example++;
    store();
    renderAll();
  }

  function hintsUsed() {
    return save.hints.letter + save.hints.check + save.hints.example;
  }

  // ---------- Widok ----------
  function maskedExample() {
    return escapeHtml(entry.e || "").replace(/\*([^*]+)\*/g, (_, w) => "_".repeat(w.length));
  }
  function richExample() {
    return escapeHtml(entry.e || "").replace(/\*([^*]+)\*/g, (_, w) => `<b>${w}</b>`);
  }
  function escapeHtml(s) {
    return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }

  function renderClue() {
    $("dateLabel").textContent = `Słowo dnia · ${formatDay(today)}`;
    $("posChip").textContent = entry.p || "";
    $("lenChip").textContent = `${n()} ${plural(n(), "litera", "litery", "liter")}`;
    const l = Math.max(1, Math.min(3, entry.l || 1));
    $("stars").innerHTML = "★".repeat(l) + `<span class="off">${"★".repeat(3 - l)}</span>`;
    $("stars").setAttribute("aria-label", `Trudność: ${l} z 3`);
    $("definition").textContent = entry.d;
  }

  function buildTiles() {
    const wrap = $("tiles");
    wrap.innerHTML = "";
    for (let i = 0; i < n(); i++) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "tile";
      b.addEventListener("click", () => {
        if (busy || finished() || locked[i]) return;
        cursor = i;
        renderTiles();
      });
      wrap.appendChild(b);
    }
    sizeTiles();
  }

  function sizeTiles() {
    const wrap = $("tiles");
    const avail = $("main").clientWidth - 32;
    const gap = 6;
    let perRow = n();
    let size = Math.floor((avail - gap * (perRow - 1)) / perRow);
    if (size < 26 && n() > 8) {
      perRow = Math.ceil(n() / 2);
      size = Math.floor((avail - gap * (perRow - 1)) / perRow);
    }
    size = Math.max(22, Math.min(54, size));
    wrap.style.setProperty("--tile", size + "px");
    wrap.style.maxWidth = (perRow * size + gap * (perRow - 1) + 1) + "px";
    wrap.style.marginLeft = "auto";
    wrap.style.marginRight = "auto";
  }

  function renderTiles() {
    const done = finished();
    $("tiles").querySelectorAll(".tile").forEach((t, i) => {
      const letter = typed[i] || "";
      t.textContent = letter;
      let cls = "tile";
      if (done) cls += save.result === 1 ? " correct" : " locked";
      else if (locked[i]) cls += " locked";
      else if (i === cursor) cls += " cursor";
      else if (letter) cls += " typed";
      t.className = cls;
      t.disabled = done;
      t.setAttribute("aria-label", `Pole ${i + 1}${letter ? ": " + letter : ", puste"}`);
    });
  }

  function renderHints() {
    const set = (id, used, max, extraDisabled) => {
      const left = max - used;
      $(id).disabled = left <= 0 || extraDisabled;
      $(id + "Left").textContent = left > 0 ? `zostało: ${left}` : "wykorzystane";
    };
    set("hintLetter", save.hints.letter, LIMITS.letter, false);
    set("hintCheck", save.hints.check, LIMITS.check, false);
    set("hintExample", save.example ? 1 : 0, LIMITS.example, !entry.e);
    if (!entry.e) $("hintExampleLeft").textContent = "brak";
  }

  function renderStreak() {
    const shown = save.lastSolvedDay >= today - 1 ? save.streak : 0;
    $("streakValue").textContent = shown;
    return shown;
  }

  function renderAll() {
    renderTiles();
    renderHints();
    const streak = renderStreak();
    const done = finished();

    $("exampleBox").hidden = !(entry.e && save.example && !done); // po grze przykład jest w karcie wyniku
    $("exampleText").innerHTML = maskedExample();

    $("playArea").hidden = done;
    $("keyboard").hidden = done;
    $("result").hidden = !done;
    if (done) {
      $("resultTitle").textContent = save.result === 1
        ? pick(["Brawo!", "Świetnie!", "Znakomicie!", "Elokwentnie!"])
        : "Tym razem się nie udało";
      $("resultWord").textContent = entry.w;
      $("resultDef").textContent = entry.d;
      $("resultExample").innerHTML = richExample();
      $("statStreak").textContent = streak;
      $("statBest").textContent = save.best;
      $("statSolved").textContent = save.solved;
    }
  }

  function pick(arr) { return arr[today % arr.length]; }

  function pop(i) {
    const t = $("tiles").children[i];
    if (!t) return;
    t.classList.remove("pop");
    void t.offsetWidth;
    t.classList.add("pop");
  }
  function flip(i) {
    const t = $("tiles").children[i];
    if (!t) return;
    t.classList.remove("flip");
    void t.offsetWidth;
    t.classList.add("flip");
  }

  // ---------- Klawiatura ----------
  function buildKeyboard() {
    const kb = $("keyboard");
    kb.innerHTML = "";
    KB_ROWS.forEach((row) => {
      const r = document.createElement("div");
      r.className = "kb-row";
      Array.from(row).forEach((ch) => {
        const b = document.createElement("button");
        b.type = "button";
        if (ch === "<") {
          b.className = "key wide";
          b.setAttribute("aria-label", "Usuń literę");
          b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5h11a1.5 1.5 0 0 1 1.5 1.5v11A1.5 1.5 0 0 1 20 19H9l-6.5-7z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M12 9l6 6M18 9l-6 6" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
          b.addEventListener("click", backspace);
        } else {
          b.className = "key" + ("ĄĆĘŁŃÓŚŹŻ".includes(ch) ? " accent" : "");
          b.textContent = ch;
          b.addEventListener("click", () => typeLetter(ch));
        }
        r.appendChild(b);
      });
      kb.appendChild(r);
    });
  }

  function onKeyDown(e) {
    if (!$("helpModal").hidden || !$("confirmModal").hidden) {
      if (e.key === "Escape") closeModals();
      return;
    }
    if (e.key === "Backspace") { e.preventDefault(); backspace(); return; }
    if (e.key === "ArrowLeft") { moveCursor(-1); return; }
    if (e.key === "ArrowRight") { moveCursor(1); return; }
    if (e.metaKey || (e.ctrlKey && !e.altKey)) return; // skróty przeglądarki (AltGr = Ctrl+Alt zostaje)
    if (e.key.length !== 1) return;
    const ch = e.key.toLocaleUpperCase("pl-PL");
    if (LETTERS.includes(ch)) { e.preventDefault(); typeLetter(ch); }
  }

  // ---------- Udostępnianie ----------
  function shareText() {
    let squares;
    if (save.result === 1) squares = answer.map((_, i) => (fromHint[i] ? "🟨" : "🟩")).join("");
    else squares = answer.map(() => "⬛").join("");
    const h = hintsUsed();
    const line = save.result === 1
      ? `Odgadnięte · ${h === 0 ? "bez podpowiedzi" : `podpowiedzi: ${h}`} · pomyłki: ${save.mistakes}`
      : "Tym razem się nie udało";
    const streak = save.result === 1 && save.streak > 1 ? `\n🔥 Seria: ${save.streak} ${plural(save.streak, "dzień", "dni", "dni")}` : "";
    return `Elokwentny · ${formatDay(today)}\n${squares}\n${line}${streak}\nhttps://elokwentny.pl`;
  }

  async function share() {
    const text = shareText();
    if (navigator.share && matchMedia("(pointer: coarse)").matches) {
      try { await navigator.share({ text }); return; } catch (e) { if (e && e.name === "AbortError") return; }
    }
    try {
      await navigator.clipboard.writeText(text);
      toast("Wynik skopiowany – wklej go znajomym!");
    } catch (_) {
      prompt("Skopiuj wynik:", text);
    }
  }

  // ---------- Odliczanie i zmiana dnia ----------
  function tickCountdown() {
    if (words.length && dayNumber() !== today) { closeModals(); startDay(); }
    const now = new Date();
    const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    let s = Math.max(0, Math.floor((next - now) / 1000));
    const hh = String(Math.floor(s / 3600)).padStart(2, "0");
    s %= 3600;
    const mm = String(Math.floor(s / 60)).padStart(2, "0");
    const ss = String(s % 60).padStart(2, "0");
    $("countdown").textContent = `${hh}:${mm}:${ss}`;
  }

  // ---------- Okna, komunikaty ----------
  let toastTimer = 0;
  function toast(msg) {
    const t = $("toast");
    t.textContent = msg;
    t.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove("show"), 2200);
  }
  function openModal(id) { $(id).hidden = false; }
  function closeModals() { $("helpModal").hidden = true; $("confirmModal").hidden = true; }

  function bindUi() {
    $("hintLetter").addEventListener("click", hintLetter);
    $("hintCheck").addEventListener("click", hintCheck);
    $("hintExample").addEventListener("click", hintExample);
    $("giveUp").addEventListener("click", () => openModal("confirmModal"));
    $("confirmYes").addEventListener("click", () => { closeModals(); giveUp(); });
    $("helpBtn").addEventListener("click", () => openModal("helpModal"));
    $("shareBtn").addEventListener("click", share);
    document.querySelectorAll("[data-close]").forEach((el) => el.addEventListener("click", closeModals));
    document.addEventListener("keydown", onKeyDown);
    window.addEventListener("resize", sizeTiles);
  }

  // ---------- Konfetti ----------
  function confetti() {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const c = $("confetti");
    const ctx = c.getContext("2d");
    const dpr = window.devicePixelRatio || 1;
    c.width = innerWidth * dpr;
    c.height = innerHeight * dpr;
    ctx.scale(dpr, dpr);
    const colors = ["#5136D6", "#F7BC3F", "#2EAE6A", "#FF7A2F", "#E5534B", "#8B74F0"];
    const parts = Array.from({ length: 140 }, () => ({
      x: innerWidth / 2 + (Math.random() - 0.5) * 80,
      y: innerHeight * 0.38,
      vx: (Math.random() - 0.5) * 14,
      vy: -Math.random() * 15 - 5,
      r: Math.random() * Math.PI,
      vr: (Math.random() - 0.5) * 0.4,
      w: 6 + Math.random() * 6,
      h: 8 + Math.random() * 8,
      c: colors[(Math.random() * colors.length) | 0],
    }));
    const start = performance.now();
    (function frame(t) {
      const k = (t - start) / 1000;
      ctx.clearRect(0, 0, innerWidth, innerHeight);
      parts.forEach((p) => {
        p.vy += 0.42; p.vx *= 0.99; p.x += p.vx; p.y += p.vy; p.r += p.vr;
        ctx.save();
        ctx.globalAlpha = Math.max(0, 1 - Math.max(0, k - 1.4) / 0.8);
        ctx.translate(p.x, p.y); ctx.rotate(p.r);
        ctx.fillStyle = p.c; ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        ctx.restore();
      });
      if (k < 2.2) requestAnimationFrame(frame);
      else ctx.clearRect(0, 0, innerWidth, innerHeight);
    })(start);
  }

  init();
})();
