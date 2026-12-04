const WAVE_REFRESH_MS = 250;
const RECONNECT_MS = 3000;

export class WaveSync {
  constructor(url, floor, token, onWinter, onStatus) {
    this.url = url;
    this.floor = floor;
    this.token = token;
    this.onWinter = onWinter;
    this.onStatus = onStatus;
    this.socket = null;
    this.joined = false;
    this.lastActive = false;
    this.lastSentAt = 0;
    this.connect();
  }

  connect() {
    this.onStatus('接続中');
    const socket = new WebSocket(this.url);
    this.socket = socket;
    socket.addEventListener('open', () => {
      socket.send(JSON.stringify({ type: 'join', floor: this.floor, token: this.token }));
    });
    socket.addEventListener('message', ({ data }) => {
      let message;
      try {
        message = JSON.parse(data);
      } catch {
        return;
      }
      if (message?.type === 'joined') {
        this.joined = true;
        this.onStatus('接続済み');
      } else if (this.joined && message?.type === 'winter') {
        this.onWinter();
      }
    });
    socket.addEventListener('close', ({ code }) => {
      this.joined = false;
      this.lastActive = false;
      this.lastSentAt = 0;
      if (code === 1008) {
        this.onStatus('接続設定を確認');
        return;
      }
      this.onStatus('再接続待ち');
      setTimeout(() => this.connect(), RECONNECT_MS);
    });
  }

  update(active, now = performance.now()) {
    if (!this.joined || this.socket.readyState !== WebSocket.OPEN) return;
    if (active === this.lastActive && (!active || now - this.lastSentAt < WAVE_REFRESH_MS)) return;

    this.socket.send(JSON.stringify({ type: 'wave', active }));
    this.lastActive = active;
    this.lastSentAt = now;
  }
}
