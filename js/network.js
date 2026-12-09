import { cryptoRandomInt } from './fairness.js';

const PEER_PREFIX = 'bingoroyale-v1-';

export function generateRoomCode() {
  const num = 1000 + cryptoRandomInt(9000);
  return `BINGO-${num}`;
}

/**
 * Capa de red P2P sobre WebRTC (PeerJS) para jugar en GitHub Pages sin backend.
 */
export class PeerRoom {
  constructor() {
    this.peer = null;
    this.conn = null;
    this.isHost = false;
    this.roomCode = null;
    this.handlers = {};
  }

  on(event, fn) {
    this.handlers[event] = fn;
  }

  _emit(event, payload) {
    if (this.handlers[event]) {
      this.handlers[event](payload);
    }
  }

  _ensurePeerJS() {
    if (typeof window.Peer === 'undefined') {
      throw new Error('No se pudo cargar el módulo P2P (PeerJS). Revisa tu conexión a internet o juega en Modo Local.');
    }
  }

  createRoom(roomCode = generateRoomCode()) {
    this._ensurePeerJS();
    this.destroy();
    this.isHost = true;
    this.roomCode = roomCode.toUpperCase().trim();
    const peerId = `${PEER_PREFIX}${this.roomCode}`;

    return new Promise((resolve, reject) => {
      const peer = new window.Peer(peerId, { debug: 1 });
      this.peer = peer;

      const timeout = setTimeout(() => {
        reject(new Error('Tiempo de espera agotado al conectar con el servidor P2P.'));
      }, 12000);

      peer.on('open', () => {
        clearTimeout(timeout);
        resolve(this.roomCode);
      });

      peer.on('connection', (conn) => {
        // Solo aceptamos un invitado para duelo 1v1
        if (this.conn && this.conn.open) {
          conn.on('open', () => {
            conn.send({ type: 'ROOM_FULL' });
            setTimeout(() => conn.close(), 300);
          });
          return;
        }
        this._attachConnection(conn);
      });

      peer.on('error', (err) => {
        clearTimeout(timeout);
        this._emit('error', err);
        reject(err);
      });
    });
  }

  joinRoom(roomCode) {
    this._ensurePeerJS();
    this.destroy();
    this.isHost = false;
    this.roomCode = roomCode.toUpperCase().trim();
    const targetPeerId = `${PEER_PREFIX}${this.roomCode}`;

    return new Promise((resolve, reject) => {
      const peer = new window.Peer(undefined, { debug: 1 });
      this.peer = peer;

      const timeout = setTimeout(() => {
        reject(new Error('No se encontró la sala o tardó demasiado en responder.'));
      }, 12000);

      peer.on('open', () => {
        const conn = peer.connect(targetPeerId, { reliable: true });
        this._attachConnection(conn);

        conn.on('open', () => {
          clearTimeout(timeout);
          resolve(this.roomCode);
        });

        conn.on('error', (err) => {
          clearTimeout(timeout);
          reject(err);
        });
      });

      peer.on('error', (err) => {
        clearTimeout(timeout);
        this._emit('error', err);
        reject(err);
      });
    });
  }

  _attachConnection(conn) {
    this.conn = conn;

    conn.on('open', () => {
      this._emit('connected');
    });

    conn.on('data', (data) => {
      if (data && data.type) {
        this._emit('message', data);
      }
    });

    conn.on('close', () => {
      this._emit('disconnected');
    });

    conn.on('error', (err) => {
      this._emit('error', err);
    });
  }

  send(data) {
    if (this.conn && this.conn.open) {
      this.conn.send(data);
      return true;
    }
    return false;
  }

  destroy() {
    if (this.conn) {
      try { this.conn.close(); } catch {}
      this.conn = null;
    }
    if (this.peer) {
      try { this.peer.destroy(); } catch {}
      this.peer = null;
    }
  }
}
