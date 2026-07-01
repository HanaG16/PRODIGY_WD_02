/* ============================================
   CHRONO — Multi-Mode Stopwatch
   script.js
   ============================================ */

/* ── MODE CONFIGURATION ── */
const MODES = {
  sport: {
    bg: '#0a0f0d', accent: '#00ff88', dim: '#00c966',
    surface: '#111a14', panel: '#182218', text: '#e8fff3', muted: '#4a7a5c',
    label: 'Sport Mode — Stopwatch',
    logo: 'CHRONO',
    icons: ['⚡','🏃','🎽','🏅','⏱','🔥','💪','🌀','📡','🏆','🧭','🎯','⚙️','🚀','🌊','🏋️','🥇','📊','⌚','🎪']
  },
  study: {
    bg: '#05080f', accent: '#7b8ef7', dim: '#5b6de0',
    surface: '#0d1224', panel: '#111830', text: '#e6eaff', muted: '#4050a0',
    label: 'Study Mode — Focus Timer',
    logo: 'FOCUS',
    icons: ['📐','📚','🔬','💡','📏','🔭','⚗️','📓','✏️','🧮','🎓','📊','🧠','💻','📌','🔢','📐','🌐','💼','🔍']
  },
  game: {
    bg: '#0f0510', accent: '#ff4de8', dim: '#cc2ab5',
    surface: '#1a0b1e', panel: '#200e26', text: '#ffe8fd', muted: '#7a3080',
    label: 'Game Mode — Speed Trials',
    logo: 'ARCADE',
    icons: ['🎮','⚔️','🕹️','👾','💎','🎯','🎲','🃏','🏰','🌟','💥','🎪','🦾','👑','🎭','🔮','💫','🎠','🧩','🎆']
  }
};

/* ── STATE ── */
let currentMode   = 'sport';
let running       = false;
let startTime     = 0;
let elapsed       = 0;
let rafId         = null;
let laps          = [];
let lastLapTime   = 0;
let targetMs      = 0;
let countdownMode = false;
let timerTriggered = false;

// Game mode state
let gameScore  = 0;
let gameBest   = Infinity;
let gameStreak = 0;

// Study mode state
let studyRounds = 0;

/* ── AUDIO ── */
const audioCtx = new (window.AudioContext || window.webkitAudioContext)();

function playBeep(freq, dur, type = 'sine', vol = 0.5) {
  const osc  = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.connect(gain);
  gain.connect(audioCtx.destination);
  osc.type = type;
  osc.frequency.setValueAtTime(freq, audioCtx.currentTime);
  gain.gain.setValueAtTime(vol, audioCtx.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + dur);
  osc.start();
  osc.stop(audioCtx.currentTime + dur);
}

function playTargetReached() {
  if (currentMode === 'sport') {
    // Punchy triple ascending square-wave burst
    [880, 1100, 1320].forEach((f, i) =>
      setTimeout(() => playBeep(f, 0.3, 'square', 0.4), i * 150)
    );
  } else if (currentMode === 'study') {
    // Calm ascending sine chime
    [528, 660, 792, 1056].forEach((f, i) =>
      setTimeout(() => playBeep(f, 0.5, 'sine', 0.35), i * 200)
    );
  } else {
    // Game over / level-up retro sawtooth jingle
    [200, 400, 800, 400, 200, 1200].forEach((f, i) =>
      setTimeout(() => playBeep(f, 0.15, 'sawtooth', 0.4), i * 100)
    );
  }
}

function playLapSound() {
  if (currentMode === 'sport') {
    playBeep(660, 0.12, 'square', 0.3);
  } else if (currentMode === 'study') {
    playBeep(440, 0.2, 'sine', 0.25);
  } else {
    playBeep(800, 0.08, 'sawtooth', 0.35);
    setTimeout(() => playBeep(1200, 0.08, 'sawtooth', 0.35), 80);
  }
}

/* ── TIME FORMATTING HELPERS ── */

/**
 * Returns an object with hours, minutes, seconds, milliseconds and sign.
 * Works for both positive and negative ms values.
 */
function fmtHMS(ms) {
  const neg = ms < 0;
  const abs = Math.abs(ms);
  const h   = Math.floor(abs / 3600000);
  const m   = Math.floor((abs % 3600000) / 60000);
  const s   = Math.floor((abs % 60000) / 1000);
  const mil = abs % 1000;
  return { sign: neg ? '−' : '', h, m, s, mil };
}

/**
 * Returns MM:SS string (for lap display).
 */
function fmtShort(ms) {
  const abs = Math.abs(ms);
  const m   = Math.floor(abs / 60000);
  const s   = Math.floor((abs % 60000) / 1000);
  return String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
}

/* ── DOM REFERENCES ── */
const timeDisplay    = document.getElementById('timeDisplay');
const msDisplay      = document.getElementById('msDisplay');
const startStopBtn   = document.getElementById('startStopBtn');
const lapBtn         = document.getElementById('lapBtn');
const resetBtn       = document.getElementById('resetBtn');
const lapsList       = document.getElementById('lapsList');
const lapsWrap       = document.getElementById('lapsWrap');
const lapsCount      = document.getElementById('lapsCount');
const modeLabel      = document.getElementById('modeLabel');
const logoText       = document.getElementById('logoText');
const progressWrap   = document.getElementById('progressWrap');
const progressBar    = document.getElementById('progressBar');
const studyPanel     = document.getElementById('studyPanel');
const gamePanel      = document.getElementById('gamePanel');
const notif          = document.getElementById('notif');
const flashOverlay   = document.getElementById('flashOverlay');
const setHoursEl     = document.getElementById('setHours');
const setMinutesEl   = document.getElementById('setMinutes');
const setSecondsEl   = document.getElementById('setSeconds');
const countdownToggle = document.getElementById('countdownToggle');

/* ── TARGET TIME READING ── */
function getTargetMs() {
  const h = parseInt(setHoursEl.value)   || 0;
  const m = parseInt(setMinutesEl.value) || 0;
  const s = parseInt(setSecondsEl.value) || 0;
  return (h * 3600 + m * 60 + s) * 1000;
}

/* ── DISPLAY UPDATE ── */
function updateDisplay(ms) {
  const { sign, h, m, s, mil } = fmtHMS(ms);
  const neg  = sign === '−';
  const hStr = String(h).padStart(2, '0');
  const mStr = String(m).padStart(2, '0');
  const sStr = String(s).padStart(2, '0');

  timeDisplay.textContent = (neg ? '−' : '') + hStr + ':' + mStr + ':' + sStr;
  msDisplay.textContent   = '.' + String(mil).padStart(3, '0');

  // Colour classes: negative (past zero in countdown) / counting-down / normal
  timeDisplay.classList.remove('counting-down', 'negative');
  if (neg) {
    timeDisplay.classList.add('negative');
  } else if (countdownMode && targetMs > 0 && ms < targetMs && ms >= 0) {
    timeDisplay.classList.add('counting-down');
  }

  // Progress bar
  if (targetMs > 0) {
    progressWrap.style.display = 'block';
    if (countdownMode) {
      const frac = Math.max(0, ms / targetMs);
      progressBar.style.width = (frac * 100) + '%';
      progressBar.classList.toggle('overtime', ms < 0);
    } else {
      const frac = Math.min(1, ms / targetMs);
      progressBar.style.width = (frac * 100) + '%';
      progressBar.classList.toggle('overtime', ms >= targetMs);
    }
  } else {
    progressWrap.style.display = 'none';
  }
}

/**
 * Compute the value shown on the clock face.
 * In countdown mode this is (target - elapsed); it goes negative after target.
 */
function getDisplayMs() {
  targetMs      = getTargetMs();
  countdownMode = countdownToggle.checked;
  if (countdownMode && targetMs > 0) return targetMs - elapsed;
  return elapsed;
}

/* ── ANIMATION LOOP ── */
function tick() {
  elapsed = Date.now() - startTime;

  const displayMs = getDisplayMs();
  updateDisplay(displayMs);
  checkTarget();

  if (currentMode === 'study') updateStudyPanel();
  if (currentMode === 'game')  updateGamePanel();

  rafId = requestAnimationFrame(tick);
}

/* ── TARGET / ALARM CHECK ── */
function checkTarget() {
  targetMs = getTargetMs();
  if (!targetMs || timerTriggered) return;

  // Both modes trigger when elapsed reaches targetMs
  if (elapsed >= targetMs) {
    timerTriggered = true;
    triggerTargetReached();
  }
}

function triggerTargetReached() {
  playTargetReached();
  showNotif('⏰ Target Reached!', true);

  // Screen flash
  flashOverlay.classList.remove('flash');
  void flashOverlay.offsetWidth; // force reflow to restart animation
  flashOverlay.classList.add('flash');

  if (currentMode === 'game') gameScore += 10;
}

/* ── NOTIFICATION BANNER ── */
function showNotif(msg, overtime = false) {
  notif.textContent = msg;
  notif.classList.toggle('overtime-notif', overtime);
  notif.classList.add('show');
  setTimeout(() => notif.classList.remove('show'), 2800);
}

/* ── START / STOP ── */
function startStop() {
  // Resume audio context if blocked by browser autoplay policy
  if (audioCtx.state === 'suspended') audioCtx.resume();

  if (!running) {
    startTime = Date.now() - elapsed;
    running   = true;
    timerTriggered = false;

    startStopBtn.textContent  = 'STOP';
    lapBtn.disabled           = false;

    // Lock setter while running
    setHoursEl.disabled       = true;
    setMinutesEl.disabled     = true;
    setSecondsEl.disabled     = true;
    countdownToggle.disabled  = true;

    tick();
  } else {
    running = false;
    cancelAnimationFrame(rafId);
    startStopBtn.textContent = 'RESUME';
    lapBtn.disabled          = true;
  }
}

/* ── LAP ── */
function addLap() {
  if (!running) return;

  const lapTime = elapsed - lastLapTime;
  lastLapTime   = elapsed;
  laps.push({ total: elapsed, lap: lapTime });

  playLapSound();
  renderLaps();
  lapsWrap.style.display = 'block';

  // Mode-specific lap bookkeeping
  if (currentMode === 'study') {
    studyRounds++;
  }
  if (currentMode === 'game') {
    if (lapTime < gameBest) gameBest = lapTime;
    gameScore += Math.max(1, Math.floor(10000 / (lapTime || 1)));
    gameStreak++;
    updateGamePanel();
  }
}

/* ── RENDER LAPS ── */
function renderLaps() {
  const times = laps.map(l => l.lap);
  const minT  = Math.min(...times);
  const maxT  = Math.max(...times);

  lapsList.innerHTML = '';

  // Newest lap first
  [...laps].reverse().forEach((l, ri) => {
    const i   = laps.length - 1 - ri;
    const row = document.createElement('div');
    row.className = 'lap-row';
    if (l.lap === minT && laps.length > 1) row.classList.add('fastest');
    if (l.lap === maxT && laps.length > 1) row.classList.add('slowest');
    row.innerHTML = `
      <span class="lap-num">LAP ${String(i + 1).padStart(2, '0')}</span>
      <span class="lap-time">${fmtShort(l.lap)}.${String(l.lap % 1000).padStart(3, '0')}</span>
      <span class="lap-delta">+${fmtShort(l.lap)}</span>
    `;
    lapsList.appendChild(row);
  });

  lapsCount.textContent = laps.length + ' lap' + (laps.length !== 1 ? 's' : '');
}

/* ── RESET ── */
function reset() {
  running = false;
  cancelAnimationFrame(rafId);

  elapsed        = 0;
  lastLapTime    = 0;
  laps           = [];
  timerTriggered = false;
  gameScore      = 0;
  gameBest       = Infinity;
  gameStreak     = 0;
  studyRounds    = 0;

  startStopBtn.textContent  = 'START';
  lapBtn.disabled           = true;

  // Unlock setter
  setHoursEl.disabled       = false;
  setMinutesEl.disabled     = false;
  setSecondsEl.disabled     = false;
  countdownToggle.disabled  = false;

  updateDisplay(getDisplayMs());
  lapsList.innerHTML         = '';
  lapsWrap.style.display     = 'none';
  progressWrap.style.display = 'none';

  updateStudyPanel();
  updateGamePanel();
}

/* ── STUDY PANEL ── */
function updateStudyPanel() {
  document.getElementById('studyRounds').textContent = studyRounds;
  document.getElementById('studyTotal').textContent  = fmtShort(elapsed);

  if (laps.length > 0) {
    const avg = laps.reduce((a, b) => a + b.lap, 0) / laps.length;
    document.getElementById('studyAvg').textContent = fmtShort(avg);
  } else {
    document.getElementById('studyAvg').textContent = '—';
  }
}

/* ── GAME PANEL ── */
function updateGamePanel() {
  document.getElementById('gameScore').textContent  = gameScore;
  document.getElementById('gameStreak').textContent = gameStreak;
  document.getElementById('gameBest').textContent   =
    gameBest === Infinity ? '—' : fmtShort(gameBest).replace('00:', '') + 's';
}

/* ── APPLY MODE THEME ── */
function applyMode(mode) {
  currentMode = mode;
  const cfg   = MODES[mode];
  const root  = document.documentElement.style;

  root.setProperty('--bg',      cfg.bg);
  root.setProperty('--accent',  cfg.accent);
  root.setProperty('--dim',     cfg.dim);
  root.setProperty('--surface', cfg.surface);
  root.setProperty('--panel',   cfg.panel);
  root.setProperty('--text',    cfg.text);
  root.setProperty('--muted',   cfg.muted);

  modeLabel.textContent = cfg.label;
  logoText.textContent  = cfg.logo;

  // Update active tab indicator
  document.querySelectorAll('.mode-tab').forEach(t => {
    t.classList.toggle('active', t.dataset.mode === mode);
  });

  // Show / hide mode-specific panels
  studyPanel.style.display = mode === 'study' ? 'flex' : 'none';
  gamePanel.style.display  = mode === 'game'  ? 'flex' : 'none';

  renderFloatIcons(cfg.icons);
}

/* ── FLOATING ICONS ── */
function renderFloatIcons(icons) {
  const container = document.getElementById('floatIcons');
  container.innerHTML = '';

  const positions = [
    { top: '8%',  left: '5%'  }, { top: '15%', left: '88%' },
    { top: '30%', left: '3%'  }, { top: '42%', left: '92%' },
    { top: '55%', left: '7%'  }, { top: '68%', left: '85%' },
    { top: '78%', left: '12%' }, { top: '88%', left: '78%' },
    { top: '22%', left: '45%' }, { top: '65%', left: '50%' },
    { top: '5%',  left: '55%' }, { top: '95%', left: '40%' },
    { top: '38%', left: '70%' }, { top: '72%', left: '35%' },
    { top: '50%', left: '80%' }
  ];

  positions.forEach((pos, i) => {
    const el = document.createElement('div');
    el.className         = 'fi';
    el.textContent       = icons[i % icons.length];
    el.style.top         = pos.top;
    el.style.left        = pos.left;
    el.style.animationDuration = (5 + Math.random() * 7) + 's';
    el.style.animationDelay   = (-Math.random() * 8) + 's';
    container.appendChild(el);
  });
}

/* ── WALLPAPER CLICK RIPPLE ── */
document.body.addEventListener('click', e => {
  if (e.target.closest('.btn, .mode-tab, .setter-num, .setter-toggle, input')) return;
  const r       = document.createElement('div');
  r.className   = 'ripple';
  r.style.left  = e.clientX + 'px';
  r.style.top   = e.clientY + 'px';
  document.body.appendChild(r);
  setTimeout(() => r.remove(), 900);
});

/* ── EVENT LISTENERS ── */
document.querySelectorAll('.mode-tab').forEach(tab => {
  tab.addEventListener('click', () => {
    reset();
    applyMode(tab.dataset.mode);
  });
});

startStopBtn.addEventListener('click', startStop);
lapBtn.addEventListener('click', addLap);
resetBtn.addEventListener('click', reset);

[setHoursEl, setMinutesEl, setSecondsEl].forEach(inp => {
  inp.addEventListener('change', () => {
    if (!running) updateDisplay(getDisplayMs());
  });
});

countdownToggle.addEventListener('change', () => {
  if (!running) updateDisplay(getDisplayMs());
});

/* ── INIT ── */
applyMode('sport');
updateDisplay(0);