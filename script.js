// Word Guess — guess the secret 5-letter word in 6 tries. After each guess every letter is coloured:
//   green = right letter, right spot · yellow = in the word, wrong spot · grey = not in the word.
// Two modes: 'Daily' (same word for everyone each day) and 'Random' (play as many as you like).
//
// HOW THIS FILE IS ORGANISED (top to bottom):
//   settings + word list → saved data → dates/word choice → sound → game state & scoring rules
//   → building the board/keyboard → drawing → input → submitting a guess → stats/share → popups → modes
//
// KEY IDEA: a round is one 'game' object {mode, answer, guesses[], status}. It is saved to localStorage after
// every guess, so refreshing the page never loses progress. renderBoard() redraws the grid from that object.
// Everything is wrapped in (() => { ... })() so nothing leaks into the page's global scope.

(() => {
  // LEN = letters per word, MAX = number of guesses allowed. (Changing these also needs matching changes to the grid in style.css.)
  const LEN = 5, MAX = 6;
  // true  = any 5-letter combination is accepted as a guess.
  // false = guesses must appear in ANSWERS (add a bigger word list first, or most real words will be rejected).
  const ALLOW_ANY_WORD = true;
  // The list of possible secret words (all lowercase 5-letter words, kid-friendly). Add more words to this list freely.
  const ANSWERS = "about above actor adult after again agree ahead alarm album alert alike alive allow alone along alter among angel anger angle angry apart apple apply arena argue arise armor array aside asset audio avoid awake award aware bacon badge basic beach beard beast begin being belly bench berry birth black blade blame blank blast blaze bleed blend bless blind block blood bloom board boast bonus boost booth bound brain brake brand brave bread break brick bride brief bring broad brown brush build bunch burst cabin cable candy carry catch cause chain chair chalk charm chart chase cheap check cheek cheer chess chest chief child chill choir chunk civil claim class clean clear clerk click cliff climb clock close cloth cloud clown coach coast color couch could count court cover crack craft crane crash crazy cream creek crisp cross crowd crown crush curve cycle daily dairy dance death delay depth diary dirty dizzy doubt dozen draft drain drama drank dream dress dried drift drink drive eager early earth eight elbow elder empty enemy enjoy enter equal error event every exact exist extra faith false fancy fault feast fence fever fiber field fifth fifty fight final first flame flash fleet flesh float flood floor flour fluid focus force forge forth found frame fresh front frost fruit funny ghost giant given glass globe glory glove going grace grade grain grand grant grape graph grass great green greet grill gross group grown guard guess guest guide habit happy harsh heart heavy hello hence honey honor horse hotel house human humor hurry ideal image imply index inner input issue ivory jelly jewel joint judge juice jumbo kneel knife knock label labor large laser later laugh layer learn least leave legal lemon level light limit linen liver lobby local logic loose lower loyal lucky lunar lunch magic major maple march match maybe mayor meant medal media melon mercy merge merry metal meter might minor minus mixed model money month moral motor mount mouse mouth movie music nasty naval nerve never newly night noble noise north novel nurse ocean offer often olive onion opera orbit order organ other ought outer owner paint panel paper party pasta patch pause peace peach pearl pedal penny phase phone photo piano piece pilot pitch pixel pizza place plain plane plant plate plaza point polar porch pound power press price pride prime print prize proof proud pulse punch pupil queen quick quiet quote radio raise range rapid ratio reach react ready realm rebel refer reign relax reply rider ridge right rigid rival river roast robot rocky rough round route royal rugby rural salad sauce scale scare scene scent scope score scout screw sense serve seven shade shake shall shape share shark sharp sheep sheet shelf shell shift shine shirt shock shoot shore short shout shown sight silly since sixth skill skirt sleep slice slide small smart smile smoke snack snake solar solid solve sorry sound south space spare speak speed spell spend spice spike spill spine spoon sport spray squad stack staff stage stair stamp stand stare start state steak steam steel steep steer stick still stock stone stood store storm story stove straw strip study stuff style sugar suite sunny super sweet swept swift swing sword table taste teach teeth thank theme there thick thing think third those three throw thumb tiger tight timer tired title toast today tooth topic total touch tough towel tower toxic trace track trade trail train treat trend trial tribe trick tried troop truck truly trust truth twice twist ultra uncle under union unity until upper upset urban usage usual valid value video virus visit vital vivid vocal voice waste watch water wheel where which while white whole whose widow width witch woman world worry worse worst worth would wound wrist write wrong yield young youth zebra".split(" ");
  // A Set of the words above for fast lookup — used only when ALLOW_ANY_WORD is false.
  const VALID = new Set(ANSWERS);
  // Message shown for winning on guess 1, 2, 3… 6.
  const WIN_MSG = ["Genius!", "Magnificent!", "Impressive!", "Splendid!", "Great!", "Phew!"];

  // localStorage wrapper — try/catch keeps the game working if the browser blocks storage.
  /* ---------- storage ---------- */
  const store = {
    get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  };
  // Blank scoreboard for one mode: games played, wins, current/best streak, and 'dist' = how many wins on guess 1–6.
  const emptyStats = () => ({ played: 0, wins: 0, streak: 0, best: 0, dist: [0, 0, 0, 0, 0, 0], lastWin: null });
  // 'prefs' = settings (mode, hard mode, high-contrast colours, sound).
  // 'stats' = scoreboards, one for Daily and one for Random.
  // 'saved' = the in-progress game for each mode, so you can leave and come back.
  const prefs = Object.assign({ mode: 'daily', hard: false, contrast: false, sound: true }, store.get('wg-prefs', {}));
  const stats = store.get('wg-stats', {});
  if (!stats.daily) stats.daily = emptyStats();
  if (!stats.random) stats.random = emptyStats();
  const saved = store.get('wg-games', {});
  const savePrefs = () => store.set('wg-prefs', prefs);
  const saveStats = () => store.set('wg-stats', stats);
  const saveGames = () => store.set('wg-games', saved);

  // Shorthand for document.getElementById.
  const $ = id => document.getElementById(id);

  // Picking the word. The daily word is chosen from the date (days since Jan 1 2026) so every player gets the same one, with no server needed.
  /* ---------- dates / words ---------- */
  const pad = n => String(n).padStart(2, '0');
  const dateStr = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  // Whole days since 1 Jan 2026, using the player's local date (so the word changes at their midnight).
  const dayNumber = () => { const d = new Date(); return Math.floor((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - Date.UTC(2026, 0, 1)) / 864e5); };
  // Maps the day number onto the word list. 7919 is just a large prime that scrambles the order so words aren't alphabetical.
  const dailyAnswer = () => ANSWERS[(((dayNumber() * 7919 + 13) % ANSWERS.length) + ANSWERS.length) % ANSWERS.length];
  // A random word, avoiding the previous one so you never get the same word twice in a row.
  const randomAnswer = avoid => { let w; do { w = ANSWERS[Math.floor(Math.random() * ANSWERS.length)]; } while (w === avoid && ANSWERS.length > 1); return w; };

  /* ---------- sound ---------- */
  // The AudioContext is created lazily because browsers only allow sound after a user gesture.
  let actx = null;
  function audio() {
    if (!prefs.sound) return null;
    try {
      if (!actx) { const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null; actx = new AC(); }
      if (actx.state === 'suspended') actx.resume();
      return actx;
    } catch (e) { return null; }
  }
  // Plays one synthesized note: frequency, duration, and options (wave type, volume, delay, pitch slide).
  function tone(freq, dur, o = {}) {
    const a = audio(); if (!a) return;
    const { type = 'sine', vol = .15, delay = 0, slide = null } = o;
    const t = a.currentTime + delay;
    const osc = a.createOscillator(), g = a.createGain();
    osc.type = type; osc.frequency.setValueAtTime(freq, t);
    if (slide) osc.frequency.exponentialRampToValueAtTime(slide, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + .01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g); g.connect(a.destination);
    osc.start(t); osc.stop(t + dur + .03);
  }
  // Named sound effects built from tone(). tick(s) plays a different pitch for green / yellow / grey tiles.
  const sfx = {
    click()   { tone(480, .05, { type: 'square', vol: .04 }); },
    tick(s)   { tone(s === 'correct' ? 700 : s === 'present' ? 540 : 330, .12, { type: 'triangle', vol: .12 }); },
    invalid() { tone(150, .16, { type: 'square', vol: .07 }); },
    win()     { [523, 659, 784, 1047].forEach((f, i) => tone(f, .24, { type: 'triangle', vol: .2, delay: i * .12 })); },
    lose()    { [392, 330, 262, 196].forEach((f, i) => tone(f, .28, { type: 'sawtooth', vol: .09, delay: i * .17 })); }
  };
  // Unlock audio on the first tap/click (required by mobile browsers).
  document.addEventListener('pointerdown', () => audio(), { once: true });

  /* ---------- game state ---------- */
  // game = the current round. current = the letters typed so far in the row being edited. busy = true while the reveal animation plays.
  let game, current = '', busy = false;
  // board[row][col] = the tile <div>; rowEls[row] = the row <div> (used for the shake animation).
  const board = [];   // board[r][c] -> tile element
  const rowEls = [];

  // Load (or create) the round for a mode. The Daily game is replaced automatically when the date changes.
  function loadGame(mode) {
    let g = saved[mode];
    if (mode === 'daily') {
      if (!g || g.date !== dateStr(new Date())) g = { mode, date: dateStr(new Date()), num: dayNumber() + 1, answer: dailyAnswer(), guesses: [], status: 'playing' };
    } else if (!g) {
      g = { mode, answer: randomAnswer(), guesses: [], status: 'playing' };
    }
    saved[mode] = g; saveGames();
    game = g; current = '';
  }

  // SCORING RULES — returns 'correct' / 'present' / 'absent' for each letter of a guess.
  // Pass 1 marks exact matches and counts the answer's leftover letters. Pass 2 marks a wrong-spot letter 'present'
  // only while leftovers remain — this is what handles repeated letters correctly (e.g. guessing 'speed' for 'abide').
  function evaluate(guess, answer) {
    const res = Array(LEN).fill('absent'), rem = {};
    for (let i = 0; i < LEN; i++) {
      if (guess[i] === answer[i]) res[i] = 'correct';
      else rem[answer[i]] = (rem[answer[i]] || 0) + 1;
    }
    for (let i = 0; i < LEN; i++) {
      if (res[i] === 'correct') continue;
      const ch = guess[i];
      if (rem[ch] > 0) { res[i] = 'present'; rem[ch]--; }
    }
    return res;
  }

  // '1st', '2nd'… for the hard-mode error messages.
  const ordinal = n => ['1st', '2nd', '3rd', '4th', '5th'][n - 1];
  // HARD MODE: every green letter must stay in place and every yellow letter must be reused.
  // Returns an error message if the guess breaks that, otherwise null.
  function hardViolation(guess) {
    for (const prev of game.guesses) {
      const ev = evaluate(prev, game.answer);
      for (let i = 0; i < LEN; i++) if (ev[i] === 'correct' && guess[i] !== prev[i]) return `${ordinal(i + 1)} letter must be ${prev[i].toUpperCase()}`;
      const need = {};
      ev.forEach((s, i) => { if (s !== 'absent') need[prev[i]] = (need[prev[i]] || 0) + 1; });
      for (const ch in need) {
        const have = guess.split('').filter(c => c === ch).length;
        if (have < need[ch]) return `Guess must contain ${ch.toUpperCase()}`;
      }
    }
    return null;
  }

  // Build the page once at start-up: the 6×5 grid of tiles, then the on-screen keyboard.
  /* ---------- build UI ---------- */
  for (let r = 0; r < MAX; r++) {
    const row = document.createElement('div'); row.className = 'row'; row.setAttribute('role', 'row');
    const tiles = [];
    for (let c = 0; c < LEN; c++) { const t = document.createElement('div'); t.className = 'tile'; row.appendChild(t); tiles.push(t); }
    $('board').appendChild(row); board.push(tiles); rowEls.push(row);
  }
  // Keyboard layout; 'enter' and 'back' (backspace) are the two wide special keys.
  const KEYS = [['q','w','e','r','t','y','u','i','o','p'], ['a','s','d','f','g','h','j','k','l'], ['enter','z','x','c','v','b','n','m','back']];
  KEYS.forEach((keys, idx) => {
    const kr = document.createElement('div'); kr.className = 'kr';
    if (idx === 1) kr.appendChild(Object.assign(document.createElement('div'), { className: 'spacer' }));
    keys.forEach(k => {
      const b = document.createElement('button');
      b.className = 'key' + (k.length > 1 ? ' wide' : ''); b.dataset.key = k;
      b.textContent = k === 'back' ? '⌫' : k === 'enter' ? 'Enter' : k;
      if (k === 'back') b.setAttribute('aria-label', 'Backspace');
      kr.appendChild(b);
    });
    if (idx === 1) kr.appendChild(Object.assign(document.createElement('div'), { className: 'spacer' }));
    $('kb').appendChild(kr);
  });
  // Stops the keys stealing keyboard focus when clicked.
  $('kb').addEventListener('mousedown', e => e.preventDefault());   // keep focus off the keys
  $('kb').addEventListener('click', e => { const b = e.target.closest('.key'); if (b) press(b.dataset.key); });

  // Put a letter (and optionally a colour state) on a tile using data attributes that style.css reads.
  function setTile(el, letter, state) {
    if (letter) el.dataset.letter = letter; else delete el.dataset.letter;
    if (state) el.dataset.state = state; else delete el.dataset.state;
    el.textContent = letter || '';
  }
  // Show the letters currently being typed in the active row.
  function renderRow() {
    const r = game.guesses.length;
    if (r >= MAX) return;
    for (let c = 0; c < LEN; c++) {
      const ch = current[c] || '';
      if ((board[r][c].dataset.letter || '') !== ch) setTile(board[r][c], ch, null);
    }
  }
  // Work out the best-known colour for each letter (green beats yellow beats grey) for colouring the keyboard.
  function keyStates() {
    const rank = { absent: 1, present: 2, correct: 3 }, best = {};
    game.guesses.forEach(g => evaluate(g, game.answer).forEach((s, i) => { const ch = g[i]; if (!best[ch] || rank[s] > rank[best[ch]]) best[ch] = s; }));
    return best;
  }
  // Colour the on-screen keys.
  function renderKeyboard() {
    const best = keyStates();
    document.querySelectorAll('.key').forEach(k => { const s = best[k.dataset.key]; if (s) k.dataset.state = s; else delete k.dataset.state; });
  }
  // Redraw the whole grid from game.guesses.
  function renderBoard() {
    for (let r = 0; r < MAX; r++) {
      const g = game.guesses[r], ev = g ? evaluate(g, game.answer) : null;
      for (let c = 0; c < LEN; c++) setTile(board[r][c], g ? g[c] : '', ev ? ev[c] : null);
    }
    renderRow(); renderKeyboard();
  }
  // Update everything around the grid: mode buttons, info line, settings switches, high-contrast colour class.
  function renderChrome() {
    document.querySelectorAll('#modeSeg button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.mode === prefs.mode)));
    $('infoText').textContent = prefs.mode === 'daily' ? `Daily puzzle #${game.num}${prefs.hard ? ' · Hard mode' : ''}` : `Random word${prefs.hard ? ' · Hard mode' : ''}`;
    $('newWord').hidden = prefs.mode !== 'random';
    document.documentElement.classList.toggle('contrast', prefs.contrast);
    $('swHard').setAttribute('aria-checked', String(prefs.hard));
    $('swContrast').setAttribute('aria-checked', String(prefs.contrast));
    $('swSound').setAttribute('aria-checked', String(prefs.sound));
  }

  // Toasts are small pop-up messages ('Not enough letters', win message…).
  /* ---------- toasts ---------- */
  function toast(msg, ms = 1500) {
    const t = document.createElement('div'); t.className = 'toast'; t.textContent = msg;
    $('toasts').prepend(t); setTimeout(() => t.remove(), ms);
  }
  // Invalid guess: show why, play a buzz and shake the row.
  function reject(msg) {
    toast(msg); sfx.invalid();
    const row = rowEls[game.guesses.length];
    row.classList.remove('shake'); void row.offsetWidth; row.classList.add('shake');
    setTimeout(() => row.classList.remove('shake'), 520);
  }

  // Input. Both the on-screen keys and the real keyboard feed into press().
  /* ---------- input ---------- */
  // Handle one key: Enter submits, Backspace deletes, a letter is added if the row isn't full. Ignored during animations or while a popup is open.
  function press(k) {
    if (busy || game.status !== 'playing' || !$('overlay').hidden) return;
    if (k === 'enter') submit();
    else if (k === 'back') { if (current) { current = current.slice(0, -1); renderRow(); } }
    else if (/^[a-z]$/.test(k) && current.length < LEN) { current += k; renderRow(); sfx.click(); }
  }
  // Real keyboard: letters, Backspace, Enter. Escape closes a popup.
  document.addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (!$('overlay').hidden) { if (e.key === 'Escape') closeModal(); return; }
    if (e.key === 'Enter') { if (e.target.closest && e.target.closest('button')) return; e.preventDefault(); press('enter'); }
    else if (e.key === 'Backspace') press('back');
    else if (/^[a-zA-Z]$/.test(e.key)) press(e.key.toLowerCase());
  });
  // After a mouse click, un-focus the button so typing / Enter keep working.
  document.addEventListener('click', e => { const b = e.target.closest('button'); if (b && e.detail > 0) b.blur(); });

  // Submit the typed word. Reject it if it's too short, (optionally) not in the list, or breaks hard mode.
  // Otherwise record the guess, save, update stats if the game ended, play the flip animation, then celebrate or reveal the answer.
  async function submit() {
    if (current.length < LEN) return reject('Not enough letters');
    if (!ALLOW_ANY_WORD && !VALID.has(current)) return reject('Not in word list');
    if (prefs.hard) { const v = hardViolation(current); if (v) return reject(v); }

    busy = true;
    const guess = current, r = game.guesses.length, ev = evaluate(guess, game.answer);
    current = '';
    game.guesses.push(guess);
    if (guess === game.answer) game.status = 'won';
    else if (game.guesses.length >= MAX) game.status = 'lost';
    saveGames();
    if (game.status !== 'playing') recordResult();

    await reveal(r, ev);
    renderKeyboard();
    if (game.status === 'won') { toast(WIN_MSG[r], 2000); sfx.win(); bounce(r); }
    else if (game.status === 'lost') { toast(game.answer.toUpperCase(), 3500); sfx.lose(); }
    if (game.status !== 'playing') setTimeout(() => openModal('stats'), 1700);
    busy = false;
  }

  // Flip the five tiles one after another; each tile changes colour halfway through its flip. Resolves when finished.
  function reveal(r, ev) {
    return new Promise(done => {
      board[r].forEach((t, i) => {
        t.style.setProperty('--i', i); t.classList.add('flip');
        setTimeout(() => { t.dataset.state = ev[i]; sfx.tick(ev[i]); }, i * 280 + 275);
        setTimeout(() => t.classList.remove('flip'), i * 280 + 580);
      });
      setTimeout(done, (LEN - 1) * 280 + 620);
    });
  }
  // Victory animation: the winning row's tiles hop in sequence.
  function bounce(r) {
    board[r].forEach((t, i) => { t.style.setProperty('--i', i); t.classList.add('bounce'); setTimeout(() => t.classList.remove('bounce'), 1400); });
  }

  // Scoreboard + share.
  /* ---------- stats ---------- */
  // Add a finished game to the stats. Daily streaks only continue if you also won yesterday's daily; any loss resets the streak.
  function recordResult() {
    const s = stats[game.mode];
    s.played++;
    if (game.status === 'won') {
      if (game.mode === 'daily') {
        const y = new Date(); y.setDate(y.getDate() - 1);
        if (s.lastWin !== dateStr(y)) s.streak = 0;
        s.lastWin = game.date;
      }
      s.wins++; s.streak++; s.best = Math.max(s.best, s.streak);
      s.dist[game.guesses.length - 1]++;
    } else s.streak = 0;
    saveStats();
  }

  // Interval for the 'next daily word' countdown (cleared when the popup closes).
  let timer = null;
  // Fill the stats popup: numbers, the win-distribution bar chart, and (after a finished game) the result, countdown, Share and replay buttons.
  function renderStats() {
    const s = stats[prefs.mode];
    $('statsTitle').textContent = prefs.mode === 'daily' ? 'Statistics · Daily' : 'Statistics · Random';
    const grid = $('statGrid'); grid.textContent = '';
    [['Played', s.played], ['Win %', s.played ? Math.round(s.wins / s.played * 100) : 0], ['Streak', s.streak], ['Best', s.best]].forEach(([l, v]) => {
      const el = document.createElement('div'); el.className = 'stat';
      const b = document.createElement('b'); b.textContent = v;
      const sp = document.createElement('span'); sp.textContent = l;
      el.append(b, sp); grid.appendChild(el);
    });
    const dist = $('dist'); dist.textContent = '';
    const max = Math.max(1, ...s.dist);
    s.dist.forEach((n, i) => {
      const lab = document.createElement('div'); lab.textContent = i + 1;
      const bar = document.createElement('div'); bar.className = 'bar' + (game.status === 'won' && game.guesses.length === i + 1 ? ' hl' : '');
      bar.style.width = Math.max(8, Math.round(n / max * 100)) + '%'; bar.textContent = n;
      dist.append(lab, bar);
    });

    const res = $('result'); clearInterval(timer);
    if (game.status === 'playing') { res.hidden = true; return; }
    res.hidden = false; res.textContent = '';
    const big = document.createElement('div'); big.className = 'big';
    big.textContent = game.status === 'won' ? `You got it in ${game.guesses.length}!` : `The word was ${game.answer.toUpperCase()}`;
    res.appendChild(big);
    if (prefs.mode === 'daily') {
      const nxt = document.createElement('p'); res.appendChild(nxt);
      const tick = () => {
        const n = new Date(), m = new Date(n.getFullYear(), n.getMonth(), n.getDate() + 1), ms = m - n;
        if (ms <= 0) { clearInterval(timer); nxt.textContent = 'A new daily word is ready — reload the page!'; return; }
        nxt.textContent = `Next daily word in ${pad(Math.floor(ms / 36e5))}:${pad(Math.floor(ms / 6e4) % 60)}:${pad(Math.floor(ms / 1e3) % 60)}`;
      };
      tick(); timer = setInterval(tick, 1000);
    }
    const share = document.createElement('button'); share.className = 'btn'; share.textContent = 'Share'; share.onclick = shareResult;
    res.appendChild(share);
    const again = document.createElement('button'); again.className = 'btn alt';
    again.textContent = prefs.mode === 'daily' ? 'Play a random word' : 'New word';
    again.onclick = () => { closeModal(); if (prefs.mode === 'daily') switchMode('random', true); else newRandom(); };
    res.appendChild(again);
  }

  // Builds the spoiler-free emoji grid people can paste to friends (orange/blue squares in high-contrast mode).
  function shareText() {
    const sq = prefs.contrast ? { correct: '🟧', present: '🟦', absent: '⬛' } : { correct: '🟩', present: '🟨', absent: '⬛' };
    const label = game.mode === 'daily' ? `Word Guess Daily #${game.num}` : 'Word Guess';
    const score = game.status === 'won' ? game.guesses.length : 'X';
    return `${label} ${score}/${MAX}${prefs.hard ? '*' : ''}\n\n` + game.guesses.map(g => evaluate(g, game.answer).map(s => sq[s]).join('')).join('\n');
  }
  // Share via the phone's share sheet if available, else copy to the clipboard, else a hidden-textarea fallback for older browsers.
  async function shareResult() {
    const text = shareText();
    try { if (navigator.share) { await navigator.share({ text }); return; } } catch (e) { if (e && e.name === 'AbortError') return; }
    try { await navigator.clipboard.writeText(text); toast('Copied results to clipboard'); return; } catch (e) {}
    const ta = document.createElement('textarea'); ta.value = text; document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); toast('Copied results to clipboard'); } catch (e) { toast('Could not copy'); }
    ta.remove();
  }

  // Popups (help / stats / settings) all live in one overlay; openModal shows the one you ask for.
  /* ---------- modals ---------- */
  function openModal(id) {
    if (id === 'stats') renderStats();
    document.querySelectorAll('.modal').forEach(m => m.hidden = m.id !== 'm-' + id);
    $('overlay').hidden = false;
  }
  function closeModal() { $('overlay').hidden = true; clearInterval(timer); }
  $('overlay').addEventListener('click', e => { if (e.target === $('overlay') || e.target.closest('[data-close]')) closeModal(); });
  $('helpBtn').onclick = () => openModal('help');
  $('statsBtn').onclick = () => openModal('stats');
  $('settingsBtn').onclick = () => openModal('settings');

  // Settings switches. Hard mode can't be switched on after you've started guessing (that would be unfair).
  $('swHard').onclick = () => {
    if (!prefs.hard && game.guesses.length > 0 && game.status === 'playing') return toast('Hard mode can only be turned on at the start of a round', 2200);
    prefs.hard = !prefs.hard; savePrefs(); renderChrome();
  };
  $('swContrast').onclick = () => { prefs.contrast = !prefs.contrast; savePrefs(); renderChrome(); };
  $('swSound').onclick = () => { prefs.sound = !prefs.sound; savePrefs(); renderChrome(); sfx.click(); };

  // Switching between Daily and Random.
  /* ---------- modes ---------- */
  function switchMode(mode, fresh) {
    if (busy) return;
    prefs.mode = mode; savePrefs();
    if (fresh) delete saved.random;
    loadGame(mode); renderBoard(); renderChrome();
  }
  // Start a fresh random word.
  function newRandom() {
    if (busy) return;
    saved.random = { mode: 'random', answer: randomAnswer(game && game.answer), guesses: [], status: 'playing' };
    saveGames(); loadGame('random'); renderBoard(); renderChrome();
  }
  document.querySelectorAll('#modeSeg button').forEach(b => b.addEventListener('click', () => { if (b.dataset.mode !== prefs.mode) switchMode(b.dataset.mode); }));
  $('newWord').onclick = newRandom;

  // Start-up: load the saved game and show the how-to-play popup the very first time only.
  /* ---------- start ---------- */
  loadGame(prefs.mode); renderBoard(); renderChrome();
  if (!store.get('wg-seen', false)) { store.set('wg-seen', true); openModal('help'); }
})();
