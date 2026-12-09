/**
 * Motor criptográfico de Bingo justo (CSPRNG + Compromiso SHA-256 + Validación estricta).
 */

export const BINGO_LETTERS = ['B', 'I', 'N', 'G', 'O'];

export function getBallLetter(num) {
  if (num >= 1 && num <= 15) return 'B';
  if (num >= 16 && num <= 30) return 'I';
  if (num >= 31 && num <= 45) return 'N';
  if (num >= 46 && num <= 60) return 'G';
  return 'O';
}

/**
 * Genera un entero uniforme en [0, max) sin sesgo de módulo usando rejection sampling.
 */
export function cryptoRandomInt(max) {
  if (max <= 0) throw new Error('max debe ser positivo');
  const range = 0x100000000; // 2^32
  const limit = range - (range % max);
  const buf = new Uint32Array(1);
  let value;
  do {
    window.crypto.getRandomValues(buf);
    value = buf[0];
  } while (value >= limit);
  return value % max;
}

/**
 * Baraja una copia de un arreglo con Fisher-Yates criptográfico.
 */
export function cryptoShuffle(array) {
  const copy = [...array];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = cryptoRandomInt(i + 1);
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function bytesToHex(bytes) {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export async function sha256Hex(text) {
  if (window.crypto?.subtle) {
    const encoded = new TextEncoder().encode(text);
    const hashBuffer = await window.crypto.subtle.digest('SHA-256', encoded);
    return bytesToHex(new Uint8Array(hashBuffer));
  }
  // Fallback determinístico simple solo si crypto.subtle no existe (ej. HTTP no-localhost)
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return 'fallback-' + (h >>> 0).toString(16).padStart(8, '0');
}

/**
 * Crea un mazo justo de 75 bolas con sal secreta y hash SHA-256 de compromiso.
 */
export async function createFairDeck() {
  const numbers = Array.from({ length: 75 }, (_, i) => i + 1);
  const deck = cryptoShuffle(numbers);
  const saltBytes = new Uint8Array(16);
  window.crypto.getRandomValues(saltBytes);
  const salt = bytesToHex(saltBytes);
  const revealPayload = `${salt}:${deck.join(',')}`;
  const commitmentHash = await sha256Hex(revealPayload);

  return {
    deck,
    salt,
    revealPayload,
    commitmentHash,
  };
}

/**
 * Genera un cartón 5x5 justo (arreglo plano de 25 posiciones por fila: row * 5 + col).
 * La posición 12 (fila 2, col 2) es FREE (null).
 */
export function generateFairCard() {
  const columns = [
    cryptoShuffle(Array.from({ length: 15 }, (_, i) => i + 1)).slice(0, 5),
    cryptoShuffle(Array.from({ length: 15 }, (_, i) => i + 16)).slice(0, 5),
    cryptoShuffle(Array.from({ length: 15 }, (_, i) => i + 31)).slice(0, 5),
    cryptoShuffle(Array.from({ length: 15 }, (_, i) => i + 46)).slice(0, 5),
    cryptoShuffle(Array.from({ length: 15 }, (_, i) => i + 61)).slice(0, 5),
  ];

  const grid = new Array(25);
  for (let row = 0; row < 5; row++) {
    for (let col = 0; col < 5; col++) {
      const idx = row * 5 + col;
      grid[idx] = idx === 12 ? null : columns[col][row];
    }
  }
  return grid;
}

const WIN_LINES = [
  // Filas
  [0, 1, 2, 3, 4],
  [5, 6, 7, 8, 9],
  [10, 11, 12, 13, 14],
  [15, 16, 17, 18, 19],
  [20, 21, 22, 23, 24],
  // Columnas
  [0, 5, 10, 15, 20],
  [1, 6, 11, 16, 21],
  [2, 7, 12, 17, 22],
  [3, 8, 13, 18, 23],
  [4, 9, 14, 19, 24],
  // Diagonales
  [0, 6, 12, 18, 24],
  [4, 8, 12, 16, 20],
];

const PATTERN_GROUPS = {
  line: WIN_LINES,
  corners: [[0, 4, 12, 20, 24]],
  x: [[0, 4, 6, 8, 12, 16, 18, 20, 24]],
  blackout: [Array.from({ length: 25 }, (_, i) => i)],
};

export const PATTERN_LABELS = {
  line: 'Línea',
  corners: '4 Esquinas + Centro',
  x: 'Forma de X',
  blackout: 'Cartón Lleno',
};

/**
 * Evalúa si el arreglo booleano `marked` (25 elementos) cumple el patrón.
 */
export function checkPattern(marked, pattern = 'line') {
  const groups = PATTERN_GROUPS[pattern] || PATTERN_GROUPS.line;
  let minMissing = Infinity;

  for (const group of groups) {
    let missing = 0;
    for (const idx of group) {
      if (!marked[idx]) missing++;
    }
    if (missing < minMissing) minMissing = missing;
    if (missing === 0) {
      return { won: true, winningCells: group, remainingToWin: 0 };
    }
  }

  return { won: false, winningCells: [], remainingToWin: minMissing };
}

/**
 * Valida estrictamente un reclamo de Bingo contra el historial real de bolas cantadas.
 */
export function validateBingoClaim(cardGrid, marked, drawnNumbers, pattern = 'line') {
  const drawnSet = new Set(drawnNumbers);
  // Primero nos aseguramos de que solo cuenten casillas válidas (FREE o cuyo número ya salió)
  const verifiedMarked = cardGrid.map((num, idx) => {
    if (idx === 12) return true;
    return Boolean(marked[idx]) && drawnSet.has(num);
  });

  return checkPattern(verifiedMarked, pattern);
}
