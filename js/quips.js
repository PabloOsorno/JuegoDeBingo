/**
 * Frases y apodos divertidos del cantador para darle vida al bombo.
 */

const SPECIAL_QUIPS = {
  1: '¡El primero de la fila!',
  2: 'El patito solitario',
  5: 'Por el cielo te la doy',
  7: 'El número de la suerte',
  10: '¡Un diez perfecto!',
  11: 'Las piernitas',
  13: '¿Mala suerte o buena suerte?',
  14: 'San Valentín en el bombo',
  15: 'La niña bonita',
  18: 'Ya es mayor de edad',
  21: '¡Blackjack!',
  22: 'Los dos patitos',
  25: 'Bodas de plata',
  30: 'Treinta y contando',
  33: 'La edad de Cristo',
  40: 'Los cuarenta principales',
  44: 'Las dos sillas',
  50: 'Medio siglo ya',
  55: 'Los gemelos',
  60: '¡A toda máquina!',
  66: 'La ruta sesenta y seis',
  69: '¡Uy, qué número!',
  70: 'Ya casi se acaba el bombo',
  75: '¡La última del bombo!',
};

const GENERIC_QUIPS = [
  '¿Lo tienes en tu cartón?',
  '¡Ojo al dato!',
  'Que no se te pase',
  'Míralo bien...',
  '¿Falta poco o qué?',
  'Salió calentito',
  'Revisa esa columna',
];

export function getBallQuip(num) {
  if (SPECIAL_QUIPS[num]) return SPECIAL_QUIPS[num];
  return GENERIC_QUIPS[num % GENERIC_QUIPS.length];
}
