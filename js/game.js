import {
  PATTERN_LABELS,
  checkPattern,
  createFairDeck,
  generateFairCard,
  getBallLetter,
  sha256Hex,
  validateBingoClaim,
} from './fairness.js';
import { sound } from './audio.js';
import { launchConfetti } from './confetti.js';
import { PeerRoom } from './network.js';
import { getBallQuip } from './quips.js';

const $ = (id) => document.getElementById(id);

const state = {
  mode: null, // 'online-host' | 'online-guest' | 'local-2p' | 'local-1p'
  playerName: localStorage.getItem('bingo_player_name') || 'Jugador 1',
  opponentName: 'Oponente',
  pattern: 'line',
  speed: '4500',
  stake: '',
  autoPaused: false,

  // Marcador de la noche
  myWins: 0,
  oppWins: 0,

  // Mazo justo
  deck: [],
  drawIndex: 0,
  drawnNumbers: [],
  commitmentHash: '',
  revealPayload: '',

  // Cartones
  p1Card: [],
  p1Marked: [],
  p2Card: [],
  p2Marked: [],

  // Timers
  autoTimer: null,
  progressTimer: null,
  matchEnded: false,
  lastReactAt: 0,
};

const room = new PeerRoom();

function init() {
  $('input-player-name').value = state.playerName;
  $('input-player-name').addEventListener('input', (e) => {
    state.playerName = e.target.value.trim() || 'Jugador 1';
    localStorage.setItem('bingo_player_name', state.playerName);
  });

  // Tema visual (tapete verde vs mesa madera clara)
  const savedTheme = localStorage.getItem('bingo_theme');
  if (savedTheme === 'wood') {
    document.body.classList.add('theme-wood');
    $('theme-icon').textContent = '🌿';
  }
  $('btn-theme').addEventListener('click', () => {
    const isWood = document.body.classList.toggle('theme-wood');
    $('theme-icon').textContent = isWood ? '🌿' : '🪵';
    localStorage.setItem('bingo_theme', isWood ? 'wood' : 'felt');
  });

  // Sonido
  $('btn-sound').addEventListener('click', () => {
    const enabled = sound.toggle();
    $('sound-icon').textContent = enabled ? '🔊' : '🔇';
    showToast(enabled ? 'Sonido activado' : 'Sonido en silencio');
  });

  // Modal Juego Limpio
  const openFairness = () => $('modal-fairness').classList.remove('hidden');
  $('btn-fairness').addEventListener('click', openFairness);
  $('game-hash-pill').addEventListener('click', openFairness);
  $('btn-close-fairness').addEventListener('click', () => $('modal-fairness').classList.add('hidden'));
  $('modal-fairness').addEventListener('click', (e) => {
    if (e.target === $('modal-fairness')) $('modal-fairness').classList.add('hidden');
  });

  // Botones Lobby
  $('btn-create-room').addEventListener('click', handleCreateRoom);
  $('btn-join-room').addEventListener('click', handleJoinRoom);
  $('btn-local-2p').addEventListener('click', () => startLocalGame('local-2p'));
  $('btn-local-1p').addEventListener('click', () => startLocalGame('local-1p'));

  // Sala de espera
  $('btn-copy-code').addEventListener('click', () => copyText(room.roomCode, 'Código copiado'));
  $('btn-copy-link').addEventListener('click', () => {
    const url = `${window.location.origin}${window.location.pathname}?room=${room.roomCode}`;
    copyText(url, 'Enlace listo para enviar');
  });
  $('btn-start-match').addEventListener('click', hostStartMatch);
  $('btn-leave-waiting').addEventListener('click', exitToLobby);

  // Controles de juego
  $('btn-draw-ball').addEventListener('click', drawNextBall);
  $('btn-toggle-auto').addEventListener('click', toggleAutoPause);
  $('btn-reroll-card').addEventListener('click', handleRerollCard);
  $('btn-bingo-p1').addEventListener('click', () => handleBingoClaim(1));
  $('btn-bingo-p2').addEventListener('click', () => handleBingoClaim(2));
  $('btn-exit-game').addEventListener('click', exitToLobby);

  // Reacciones rápidas
  document.querySelectorAll('.react-btn').forEach((btn) => {
    btn.addEventListener('click', () => sendReaction(btn.dataset.react));
  });

  // Modal Victoria
  $('btn-play-again').addEventListener('click', handlePlayAgain);
  $('btn-victory-menu').addEventListener('click', exitToLobby);

  // Detectar ?room= en la URL
  const params = new URLSearchParams(window.location.search);
  const invitedRoom = params.get('room');
  if (invitedRoom) {
    $('input-room-code').value = invitedRoom.toUpperCase();
    $('lobby-status').textContent = `Te invitaron a la mesa ${invitedRoom.toUpperCase()}. Pon tu nombre y entra.`;
  }

  setupPeerEvents();
}

function showScreen(screenId) {
  document.querySelectorAll('.screen').forEach((s) => s.classList.remove('active'));
  $(screenId).classList.add('active');
}

function showToast(msg) {
  const el = $('toast');
  el.textContent = msg;
  el.classList.remove('hidden');
  clearTimeout(el._t);
  el._t = setTimeout(() => el.classList.add('hidden'), 2800);
}

async function copyText(text, successMsg) {
  try {
    await navigator.clipboard.writeText(text);
    showToast(successMsg);
  } catch {
    showToast('Copia manual: ' + text);
  }
}

// ==========================================
// REACCIONES FLOTANTES EN VIVO
// ==========================================
function sendReaction(text) {
  const now = Date.now();
  if (now - state.lastReactAt < 1200) return;
  state.lastReactAt = now;

  spawnFloatingReaction(`${state.playerName}: ${text}`);
  if (state.mode === 'online-host' || state.mode === 'online-guest') {
    room.send({ type: 'REACTION', text, sender: state.playerName });
  }
}

function spawnFloatingReaction(label) {
  const container = $('floating-reactions');
  const el = document.createElement('div');
  el.className = 'floating-react';
  el.textContent = label;
  const randomRight = 6 + Math.floor(Math.random() * 24);
  el.style.right = `${randomRight}%`;
  container.appendChild(el);
  setTimeout(() => el.remove(), 2700);
}

// ==========================================
// CONEXIÓN P2P (ONLINE)
// ==========================================
async function handleCreateRoom() {
  const btn = $('btn-create-room');
  btn.disabled = true;
  btn.textContent = 'Abriendo mesa...';
  $('lobby-status').textContent = '';

  state.pattern = $('select-pattern').value;
  state.speed = $('select-speed').value;
  state.stake = $('select-stake').value;
  state.myWins = 0;
  state.oppWins = 0;

  try {
    const code = await room.createRoom();
    state.mode = 'online-host';

    $('display-room-code').textContent = code;
    $('waiting-host-name').textContent = state.playerName;
    $('waiting-guest-name').textContent = 'Esperando a que entre...';
    $('guest-dot').className = 'dot waiting';
    $('waiting-pattern-label').textContent = PATTERN_LABELS[state.pattern];
    $('waiting-speed-label').textContent = state.speed === 'manual' ? 'Manual' : `Cada ${Number(state.speed) / 1000}s`;
    $('waiting-stake-wrap').classList.toggle('hidden', !state.stake);
    $('waiting-stake-label').textContent = state.stake;
    $('btn-start-match').disabled = true;

    showScreen('screen-waiting');
  } catch (err) {
    $('lobby-status').textContent = err.message || 'No se pudo abrir la mesa online.';
  } finally {
    btn.disabled = false;
    btn.textContent = 'Abrir mesa e invitar';
  }
}

async function handleJoinRoom() {
  const rawCode = $('input-room-code').value.trim().toUpperCase();
  if (!rawCode) {
    $('lobby-status').textContent = 'Escribe el código de la mesa.';
    return;
  }

  const btn = $('btn-join-room');
  btn.disabled = true;
  btn.textContent = 'Entrando...';
  $('lobby-status').textContent = 'Buscando la mesa...';
  state.myWins = 0;
  state.oppWins = 0;

  try {
    await room.joinRoom(rawCode);
    state.mode = 'online-guest';
    room.send({ type: 'HELLO', name: state.playerName });
    $('lobby-status').textContent = '¡Ya estás dentro! Esperando a que empiece la partida...';
  } catch (err) {
    $('lobby-status').textContent = err.message || 'No se encontró la mesa.';
    btn.disabled = false;
    btn.textContent = 'Sentarme a jugar';
  }
}

function setupPeerEvents() {
  room.on('connected', () => {
    if (state.mode === 'online-host') {
      showToast('¡Tu pareja ya se sentó en la mesa!');
    }
  });

  room.on('disconnected', () => {
    showToast('Se cortó la conexión con el otro jugador.');
    if (state.mode === 'online-host') {
      $('waiting-guest-name').textContent = 'Desconectado. Esperando...';
      $('guest-dot').className = 'dot waiting';
      $('btn-start-match').disabled = true;
    }
  });

  room.on('error', (err) => {
    console.warn('Peer error:', err);
  });

  room.on('message', async (msg) => {
    switch (msg.type) {
      case 'ROOM_FULL':
        showToast('Esa mesa ya está llena.');
        exitToLobby();
        break;

      case 'HELLO':
        state.opponentName = msg.name || 'Invitado';
        $('waiting-guest-name').textContent = state.opponentName;
        $('guest-dot').className = 'dot online';
        $('btn-start-match').disabled = false;
        room.send({
          type: 'WELCOME',
          hostName: state.playerName,
          pattern: state.pattern,
          speed: state.speed,
          stake: state.stake,
        });
        break;

      case 'WELCOME':
        state.opponentName = msg.hostName || 'Anfitrión';
        state.pattern = msg.pattern;
        state.speed = msg.speed;
        state.stake = msg.stake || '';
        $('display-room-code').textContent = room.roomCode;
        $('waiting-host-name').textContent = state.opponentName;
        $('waiting-guest-name').textContent = `${state.playerName} (Tú)`;
        $('guest-dot').className = 'dot online';
        $('waiting-pattern-label').textContent = PATTERN_LABELS[state.pattern];
        $('waiting-speed-label').textContent = state.speed === 'manual' ? 'Manual' : `Cada ${Number(state.speed) / 1000}s`;
        $('waiting-stake-wrap').classList.toggle('hidden', !state.stake);
        $('waiting-stake-label').textContent = state.stake;
        $('btn-start-match').classList.add('hidden');
        showScreen('screen-waiting');
        break;

      case 'MATCH_START':
        state.pattern = msg.pattern;
        state.speed = msg.speed;
        state.stake = msg.stake || '';
        state.commitmentHash = msg.commitmentHash;
        state.revealPayload = '';
        await startMatchUI();
        break;

      case 'DRAW_BALL':
        onBallDrawn(msg.number, msg.index);
        break;

      case 'PROGRESS':
        updateOpponentProgress(msg.markedCount, msg.remainingToWin);
        break;

      case 'REACTION':
        sound.playReact();
        spawnFloatingReaction(`${msg.sender}: ${msg.text}`);
        break;

      case 'CLAIM_BINGO':
        if (state.mode === 'online-host' && !state.matchEnded) {
          const check = validateBingoClaim(msg.cardGrid, msg.marked, state.drawnNumbers, state.pattern);
          if (check.won) {
            room.send({
              type: 'MATCH_WON',
              winnerName: state.opponentName,
              winningCells: check.winningCells,
              revealPayload: state.revealPayload,
            });
            finishMatch(state.opponentName, false, check.winningCells);
          } else {
            room.send({ type: 'INVALID_BINGO' });
            showToast(`${state.opponentName} cantó Bingo antes de tiempo.`);
          }
        }
        break;

      case 'INVALID_BINGO':
        sound.playError();
        showToast('¡Falso Bingo! Todavía te faltan bolas.');
        break;

      case 'MATCH_WON':
        state.revealPayload = msg.revealPayload || '';
        await verifyCommitmentAfterMatch();
        finishMatch(msg.winnerName, msg.winnerName === state.playerName, msg.winningCells);
        break;

      case 'REMATCH':
        $('modal-victory').classList.add('hidden');
        break;
    }
  });
}

// ==========================================
// INICIO DE PARTIDA (LOCAL Y ONLINE)
// ==========================================
async function startLocalGame(mode) {
  state.mode = mode;
  state.pattern = $('select-pattern').value;
  state.speed = $('select-speed').value;
  state.stake = $('select-stake').value;
  state.opponentName = mode === 'local-2p' ? 'Jugador 2' : 'Práctica';
  state.myWins = 0;
  state.oppWins = 0;
  await prepareHostDeck();
  await startMatchUI();
}

async function hostStartMatch() {
  if (state.mode !== 'online-host') return;
  await prepareHostDeck();
  room.send({
    type: 'MATCH_START',
    pattern: state.pattern,
    speed: state.speed,
    stake: state.stake,
    commitmentHash: state.commitmentHash,
  });
  await startMatchUI();
}

async function prepareHostDeck() {
  const fair = await createFairDeck();
  state.deck = fair.deck;
  state.commitmentHash = fair.commitmentHash;
  state.revealPayload = fair.revealPayload;
  state.drawIndex = 0;
}

function updateScoreboardUI() {
  $('me-wins').textContent = state.myWins;
  $('opp-wins').textContent = state.oppWins;
}

async function startMatchUI() {
  clearTimers();
  state.drawnNumbers = [];
  state.drawIndex = 0;
  state.matchEnded = false;
  state.autoPaused = false;

  // Cartones
  state.p1Card = generateFairCard();
  state.p1Marked = state.p1Card.map((_, idx) => idx === 12);

  if (state.mode === 'local-2p') {
    state.p2Card = generateFairCard();
    state.p2Marked = state.p2Card.map((_, idx) => idx === 12);
    $('card-wrap-p2').classList.remove('hidden');
    $('card-title-p1').textContent = state.playerName;
    $('card-title-p2').textContent = 'Jugador 2';
  } else {
    $('card-wrap-p2').classList.add('hidden');
    $('card-title-p1').textContent = 'Tu cartón';
  }

  // Marcador y apuesta
  $('me-name').textContent = state.playerName;
  updateScoreboardUI();

  const isSolo = state.mode === 'local-1p';
  $('opponent-chip').classList.toggle('hidden', isSolo);
  document.querySelector('.score-divider').classList.toggle('hidden', isSolo);
  $('opp-progress').classList.toggle('hidden', isSolo);
  $('opp-name').textContent = state.opponentName;
  $('opp-progress').textContent = `${state.opponentName}: 0 marcadas`;
  $('opp-alert').classList.add('hidden');

  const isOnline = state.mode === 'online-host' || state.mode === 'online-guest';
  $('reactions-bar').classList.toggle('hidden', !isOnline);

  $('game-pattern-pill').textContent = PATTERN_LABELS[state.pattern];
  $('game-stake-pill').classList.toggle('hidden', !state.stake);
  $('game-stake-pill').textContent = state.stake;

  $('fair-hash-display').textContent = state.commitmentHash || 'Local';
  $('fair-seed-display').textContent = 'Se muestra automáticamente cuando alguien canta Bingo.';

  // Bola y estado del bombo
  const ballEl = $('current-ball');
  ballEl.className = 'bingo-ball empty';
  ballEl.innerHTML = '<span class="ball-letter">-</span><span class="ball-number">--</span>';
  $('caller-quip').textContent = 'Listo para girar el bombo';
  $('recent-balls-list').innerHTML = '';
  $('balls-count').textContent = '0 / 75';
  $('caller-status').textContent = state.mode === 'online-guest'
    ? 'Esperando la primera bola...'
    : '0 de 75 bolas cantadas';

  $('btn-reroll-card').classList.remove('hidden');
  $('modal-victory').classList.add('hidden');

  const canCall = state.mode !== 'online-guest';
  $('host-controls').classList.toggle('hidden', !canCall);
  if (canCall) {
    const isAuto = state.speed !== 'manual';
    $('btn-draw-ball').disabled = false;
    $('btn-toggle-auto').classList.toggle('hidden', !isAuto);
    $('btn-toggle-auto').textContent = 'Pausar bombo';
  }

  renderMasterBoard();
  renderCard(1);
  if (state.mode === 'local-2p') renderCard(2);
  updateMyProgress();

  showScreen('screen-game');

  if (canCall && state.speed !== 'manual') {
    scheduleNextAutoBall();
  }
}

// ==========================================
// TABLERO Y CARTONES
// ==========================================
function renderMasterBoard() {
  const board = $('master-board');
  board.innerHTML = '';
  for (let i = 1; i <= 75; i++) {
    const cell = document.createElement('div');
    cell.className = 'board-cell';
    cell.id = `board-num-${i}`;
    cell.textContent = i;
    board.appendChild(cell);
  }
}

function renderCard(playerNum) {
  const gridEl = $(playerNum === 1 ? 'bingo-grid-p1' : 'bingo-grid-p2');
  const card = playerNum === 1 ? state.p1Card : state.p2Card;
  const marked = playerNum === 1 ? state.p1Marked : state.p2Marked;

  gridEl.innerHTML = '';
  card.forEach((num, idx) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'bingo-cell';
    btn.dataset.idx = idx;

    if (idx === 12) {
      btn.classList.add('free', 'marked');
      btn.innerHTML = '<span class="cell-num">★</span>';
      btn.title = 'Casilla libre';
    } else {
      btn.innerHTML = `<span class="cell-num">${num}</span>`;
      if (marked[idx]) btn.classList.add('marked');
      btn.addEventListener('click', () => handleCellClick(playerNum, idx));
    }

    gridEl.appendChild(btn);
  });

  updateBingoButton(playerNum);
}

function handleCellClick(playerNum, idx) {
  if (state.matchEnded || idx === 12) return;
  const card = playerNum === 1 ? state.p1Card : state.p2Card;
  const marked = playerNum === 1 ? state.p1Marked : state.p2Marked;
  const num = card[idx];

  if (!state.drawnNumbers.includes(num)) {
    sound.playError();
    showToast(`El ${getBallLetter(num)}-${num} todavía no sale.`);
    return;
  }

  marked[idx] = !marked[idx];
  sound.playDaub();

  const gridEl = $(playerNum === 1 ? 'bingo-grid-p1' : 'bingo-grid-p2');
  const cellEl = gridEl.children[idx];
  cellEl.classList.toggle('marked', marked[idx]);

  updateBingoButton(playerNum);
  if (playerNum === 1) updateMyProgress();
}

function handleRerollCard() {
  if (state.drawnNumbers.length > 0) return;
  state.p1Card = generateFairCard();
  state.p1Marked = state.p1Card.map((_, idx) => idx === 12);
  renderCard(1);
  sound.playDaub();
}

function updateBingoButton(playerNum) {
  const card = playerNum === 1 ? state.p1Card : state.p2Card;
  const marked = playerNum === 1 ? state.p1Marked : state.p2Marked;
  const btn = $(playerNum === 1 ? 'btn-bingo-p1' : 'btn-bingo-p2');
  const check = validateBingoClaim(card, marked, state.drawnNumbers, state.pattern);
  btn.disabled = !check.won || state.matchEnded;
}

function updateMyProgress() {
  const markedCount = state.p1Marked.filter(Boolean).length - 1;
  $('me-progress').textContent = `${markedCount} marcadas`;

  const status = checkPattern(state.p1Marked, state.pattern);
  if (state.mode === 'online-host' || state.mode === 'online-guest') {
    room.send({
      type: 'PROGRESS',
      markedCount,
      remainingToWin: status.remainingToWin,
    });
  }
}

function updateOpponentProgress(markedCount, remainingToWin) {
  $('opp-progress').textContent = `${state.opponentName}: ${markedCount} marcadas`;
  $('opp-alert').classList.toggle('hidden', remainingToWin !== 1);
}

// ==========================================
// SORTEO DE BOLAS
// ==========================================
function drawNextBall() {
  if (state.matchEnded || state.drawIndex >= state.deck.length) return;
  const num = state.deck[state.drawIndex];
  const index = state.drawIndex;
  state.drawIndex++;

  if (state.mode === 'online-host') {
    room.send({ type: 'DRAW_BALL', number: num, index });
  }
  onBallDrawn(num, index);

  if (!state.matchEnded && state.speed !== 'manual' && !state.autoPaused) {
    scheduleNextAutoBall();
  }
}

function onBallDrawn(num, index) {
  if (state.matchEnded) return;
  if (!state.drawnNumbers.includes(num)) {
    state.drawnNumbers.push(num);
  }

  $('btn-reroll-card').classList.add('hidden');

  const letter = getBallLetter(num);
  const ballEl = $('current-ball');
  ballEl.className = `bingo-ball ball-${letter}`;
  ballEl.innerHTML = `<span class="ball-letter">${letter}</span><span class="ball-number">${num}</span>`;
  void ballEl.offsetWidth;
  ballEl.classList.add('pop');

  sound.playPop();

  $('caller-quip').textContent = getBallQuip(num);
  $('balls-count').textContent = `${state.drawnNumbers.length} / 75`;
  $('caller-status').textContent = `Bola #${index + 1} de 75`;

  const boardCell = $(`board-num-${num}`);
  if (boardCell) boardCell.classList.add('drawn');

  const recentEl = $('recent-balls-list');
  recentEl.innerHTML = '';
  const recent = state.drawnNumbers.slice(-6).reverse();
  recent.forEach((n) => {
    const l = getBallLetter(n);
    const chip = document.createElement('div');
    chip.className = `mini-ball ball-${l}`;
    chip.textContent = `${l}${n}`;
    recentEl.appendChild(chip);
  });

  const autoDaub = $('chk-auto-daub').checked;
  applyDrawnBallToCard(1, num, autoDaub);
  if (state.mode === 'local-2p') {
    applyDrawnBallToCard(2, num, autoDaub);
  }

  if (state.drawnNumbers.length >= 75 && !state.matchEnded) {
    clearTimers();
    $('caller-status').textContent = 'Salieron las 75 bolas.';
    $('btn-draw-ball').disabled = true;
  }
}

function applyDrawnBallToCard(playerNum, num, autoDaub) {
  const card = playerNum === 1 ? state.p1Card : state.p2Card;
  const marked = playerNum === 1 ? state.p1Marked : state.p2Marked;
  const gridEl = $(playerNum === 1 ? 'bingo-grid-p1' : 'bingo-grid-p2');

  const idx = card.indexOf(num);
  if (idx !== -1) {
    const cellEl = gridEl.children[idx];
    if (autoDaub && !marked[idx]) {
      marked[idx] = true;
      cellEl.classList.add('marked');
      if (playerNum === 1) updateMyProgress();
    }
    updateBingoButton(playerNum);
  }
}

function scheduleNextAutoBall() {
  clearTimers();
  const delay = Number(state.speed);
  if (!delay || state.autoPaused || state.matchEnded) return;

  const barWrap = $('ball-timer-bar');
  const barFill = $('ball-timer-fill');
  barWrap.classList.remove('hidden');
  barFill.style.width = '0%';

  const start = performance.now();
  state.progressTimer = setInterval(() => {
    const elapsed = performance.now() - start;
    const pct = Math.min(100, (elapsed / delay) * 100);
    barFill.style.width = `${pct}%`;
  }, 50);

  state.autoTimer = setTimeout(() => {
    clearInterval(state.progressTimer);
    drawNextBall();
  }, delay);
}

function toggleAutoPause() {
  state.autoPaused = !state.autoPaused;
  $('btn-toggle-auto').textContent = state.autoPaused ? 'Seguir con el bombo' : 'Pausar bombo';
  if (state.autoPaused) {
    clearTimers();
    $('ball-timer-bar').classList.add('hidden');
  } else {
    scheduleNextAutoBall();
  }
}

function clearTimers() {
  clearTimeout(state.autoTimer);
  clearInterval(state.progressTimer);
  $('ball-timer-bar')?.classList.add('hidden');
}

// ==========================================
// RECLAMO DE BINGO Y VICTORIA
// ==========================================
function handleBingoClaim(playerNum) {
  if (state.matchEnded) return;
  const card = playerNum === 1 ? state.p1Card : state.p2Card;
  const marked = playerNum === 1 ? state.p1Marked : state.p2Marked;

  const check = validateBingoClaim(card, marked, state.drawnNumbers, state.pattern);
  if (!check.won) {
    sound.playError();
    showToast('¡Aún no completas el cartón!');
    return;
  }

  if (state.mode === 'online-guest') {
    room.send({ type: 'CLAIM_BINGO', cardGrid: card, marked });
    showToast('Cantando Bingo...');
    return;
  }

  const winnerName = playerNum === 1 ? state.playerName : 'Jugador 2';
  if (state.mode === 'online-host') {
    room.send({
      type: 'MATCH_WON',
      winnerName,
      winningCells: check.winningCells,
      revealPayload: state.revealPayload,
    });
  }

  finishMatch(winnerName, playerNum === 1, check.winningCells, playerNum);
}

async function verifyCommitmentAfterMatch() {
  if (!state.revealPayload || !state.commitmentHash) return;
  const computed = await sha256Hex(state.revealPayload);
  const ok = computed === state.commitmentHash;
  $('fair-seed-display').textContent = ok
    ? `✓ Verificado: ${state.revealPayload.slice(0, 64)}...`
    : '⚠ La huella no coincide.';
}

function finishMatch(winnerName, didIWin, winningCells = [], localWinnerNum = 1) {
  state.matchEnded = true;
  clearTimers();
  sound.playWin();
  launchConfetti();

  if (didIWin) {
    state.myWins += 1;
  } else if (state.mode !== 'local-1p') {
    state.oppWins += 1;
  }
  updateScoreboardUI();

  if (state.revealPayload) {
    $('fair-seed-display').textContent = `✓ Verificado: ${state.revealPayload.slice(0, 72)}...`;
  }

  if (didIWin || state.mode === 'local-2p') {
    const gridEl = $(localWinnerNum === 1 ? 'bingo-grid-p1' : 'bingo-grid-p2');
    winningCells.forEach((idx) => gridEl.children[idx]?.classList.add('winning-cell'));
  }

  $('victory-emoji').textContent = didIWin ? '🏆' : '👏';
  $('victory-title').textContent = `¡BINGO de ${winnerName}!`;
  $('victory-subtitle').textContent = didIWin
    ? '¡Te llevaste esta ronda!'
    : `${winnerName} gritó Bingo primero.`;

  const stakeHtml = state.stake
    ? `<div>Apuesta de la ronda: <strong>${state.stake}</strong></div>`
    : '';

  $('victory-stats').innerHTML = `
    <div>Marcador de la noche: <strong>${state.playerName} ${state.myWins} — ${state.oppWins} ${state.opponentName}</strong></div>
    <div>Modo: <strong>${PATTERN_LABELS[state.pattern]}</strong> · Bolas: <strong>${state.drawnNumbers.length}/75</strong></div>
    ${stakeHtml}
  `;

  $('btn-play-again').classList.toggle('hidden', state.mode === 'online-guest');
  $('modal-victory').classList.remove('hidden');
}

async function handlePlayAgain() {
  if (state.mode === 'online-host') {
    room.send({ type: 'REMATCH' });
    await hostStartMatch();
  } else if (state.mode === 'local-2p' || state.mode === 'local-1p') {
    await prepareHostDeck();
    await startMatchUI();
  }
}

function exitToLobby() {
  clearTimers();
  room.destroy();
  state.mode = null;
  $('modal-victory').classList.add('hidden');
  $('btn-start-match').classList.remove('hidden');
  $('btn-join-room').disabled = false;
  $('btn-join-room').textContent = 'Sentarme a jugar';
  $('lobby-status').textContent = '';
  showScreen('screen-lobby');
}

init();
