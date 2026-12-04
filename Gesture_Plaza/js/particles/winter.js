const DURATION_MS = 5000;
const FLAKE_COUNT = 80;
const TAU = Math.PI * 2;

export class WinterEffect {
  constructor() {
    this.clear();
  }

  start() {
    this.startedAt = performance.now();
    this.snowmanX = 0.3 + Math.random() * 0.4;
    this.flakes = Array.from({ length: FLAKE_COUNT }, () => ({
      x: Math.random(),
      y: -Math.random() * 0.65,
      speed: 0.12 + Math.random() * 0.22,
      radius: 1 + Math.random() * 3,
      phase: Math.random() * TAU,
    }));
  }

  draw(ctx, width, height, now) {
    if (this.startedAt === null) return;
    const elapsed = now - this.startedAt;
    if (elapsed >= DURATION_MS) {
      this.clear();
      return;
    }

    const seconds = Math.max(0, elapsed) / 1000;
    const fade = Math.min(1, (DURATION_MS - elapsed) / 750);
    ctx.save();
    ctx.globalAlpha = fade * 0.85;
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    for (const flake of this.flakes) {
      const y = ((flake.y + seconds * flake.speed + 0.65) % 1.65 - 0.65) * height;
      const x = flake.x * width + Math.sin(seconds * 2 + flake.phase) * 18;
      ctx.moveTo(x + flake.radius, y);
      ctx.arc(x, y, flake.radius, 0, TAU);
    }
    ctx.fill();

    const entrance = Math.min(1, seconds / 0.65);
    const overshoot = 1.7;
    const jump = 1 + (overshoot + 1) * (entrance - 1) ** 3 + overshoot * (entrance - 1) ** 2;
    const scale = Math.min(width, height) / 460;
    ctx.globalAlpha = fade;
    ctx.translate(width * this.snowmanX, height + (height * 0.76 - height) * jump);
    ctx.scale(scale, scale);
    this.drawSnowman(ctx);
    ctx.restore();
  }

  drawSnowman(ctx) {
    const circle = (x, y, radius, color) => {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, TAU);
      ctx.fill();
    };

    ctx.strokeStyle = '#824821';
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-25, -5);
    ctx.lineTo(-48, -22);
    ctx.lineTo(-52, -33);
    ctx.moveTo(25, -5);
    ctx.lineTo(48, -25);
    ctx.lineTo(54, -35);
    ctx.stroke();

    circle(0, 12, 31, '#d9efff');
    circle(0, -29, 23, '#f8fdff');
    circle(-8, -33, 2.7, '#20364d');
    circle(8, -33, 2.7, '#20364d');
    circle(0, 10, 3, '#20364d');
    circle(0, 23, 3, '#20364d');

    ctx.fillStyle = '#ff8a39';
    ctx.beginPath();
    ctx.moveTo(0, -29);
    ctx.lineTo(15, -24);
    ctx.lineTo(0, -21);
    ctx.fill();

    ctx.fillStyle = '#e74959';
    ctx.fillRect(-23, -14, 46, 8);
    ctx.fillRect(13, -9, 8, 22);
    ctx.fillStyle = '#20364d';
    ctx.fillRect(-16, -68, 32, 22);
    ctx.fillRect(-25, -48, 50, 6);
  }

  clear() {
    this.startedAt = null;
    this.flakes = [];
  }
}
