import { CONFIG } from '../config.js';

const FLAKE_COUNT = 80;
const TAU = Math.PI * 2;
const SNOW_START_Y = -0.55;
const SNOW_TRAVEL = 1 - SNOW_START_Y;

function progress(elapsed, duration) {
  return duration > 0 ? Math.max(0, Math.min(1, elapsed / duration)) : Number(elapsed >= 0);
}

function snowSurface(x, height, accumulation) {
  const depth = 0.13 + 0.013 * Math.sin(x * TAU * 2) + 0.009 * Math.cos(x * TAU * 3);
  return height * (1 - depth * accumulation);
}

export class WinterEffect {
  constructor() {
    this.clear();
  }

  start() {
    const now = performance.now();
    if (this.startedAt !== null && now - this.startedAt < this.timeline.end * 1000) return;

    const { snowfallSeconds, accumulationSeconds, formationSeconds, holdSeconds, fadeOutSeconds } =
      CONFIG.particles.winter;
    const accumulationEnd = snowfallSeconds + accumulationSeconds;
    const formationEnd = accumulationEnd + formationSeconds;
    const fadeStart = formationEnd + holdSeconds;
    this.timeline = {
      snowfallEnd: snowfallSeconds,
      accumulationEnd,
      formationEnd,
      fadeStart,
      end: fadeStart + fadeOutSeconds,
    };
    this.startedAt = now;
    this.snowmanX = 0.3 + Math.random() * 0.4;
    this.flakes = Array.from({ length: FLAKE_COUNT }, () => ({
      x: Math.random(),
      y: SNOW_START_Y * Math.random(),
      speed: 0.09 + Math.random() * 0.11,
      radius: 3 + Math.random() * 3.5,
      phase: Math.random() * TAU,
      landingTime: 0.7 + Math.random() * 0.3,
    }));
  }

  draw(ctx, width, height, now) {
    if (this.startedAt === null) return;
    const seconds = Math.max(0, now - this.startedAt) / 1000;
    const { snowfallEnd, accumulationEnd, formationEnd, fadeStart, end } = this.timeline;
    if (seconds >= end) {
      this.clear();
      return;
    }

    const accumulation = progress(seconds - snowfallEnd, accumulationEnd - snowfallEnd);
    const formation = progress(seconds - accumulationEnd, formationEnd - accumulationEnd);
    const opacity = 1 - progress(seconds - fadeStart, end - fadeStart);
    ctx.save();
    if (accumulation > 0) {
      ctx.globalAlpha = opacity;
      this.drawSnowbank(ctx, width, height, accumulation);
    }
    if (seconds < accumulationEnd) {
      this.drawFlakes(ctx, width, height, seconds, snowfallEnd, accumulation);
    }
    if (formation > 0) {
      const growth = formation * formation * (3 - 2 * formation);
      const scale = Math.min(width, height) / 460 * growth;
      ctx.globalAlpha = opacity * Math.min(1, formation * 3);
      ctx.translate(width * this.snowmanX, snowSurface(this.snowmanX, height, 1));
      ctx.scale(scale, scale);
      ctx.translate(0, -43); // 胴体の底を雪面に合わせる
      this.drawSnowman(ctx);
    }
    ctx.restore();
  }

  drawFlakes(ctx, width, height, seconds, snowfallEnd, accumulation) {
    const fallTime = Math.min(seconds, snowfallEnd);
    const radiusScale = Math.max(0.75, Math.min(width, height) / 720);
    ctx.globalAlpha = 0.95;
    ctx.fillStyle = '#fff';
    ctx.strokeStyle = 'rgba(69, 109, 145, 0.6)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (const flake of this.flakes) {
      const fallingY = ((flake.y - SNOW_START_Y + fallTime * flake.speed) % SNOW_TRAVEL + SNOW_START_Y) * height;
      const landing = Math.min(1, accumulation / flake.landingTime);
      if (landing >= 1) continue;

      const x = flake.x * width + Math.sin(seconds * 1.4 + flake.phase) * 16;
      const radius = flake.radius * radiusScale;
      const surface = snowSurface(x / width, height, accumulation) - radius;
      const y = Math.min(fallingY, surface) + Math.max(0, surface - fallingY) * landing;
      ctx.moveTo(x + radius, y);
      ctx.arc(x, y, radius, 0, TAU);
    }
    ctx.stroke();
    ctx.fill();
  }

  drawSnowbank(ctx, width, height, accumulation) {
    const gradient = ctx.createLinearGradient(0, height * (1 - 0.16 * accumulation), 0, height);
    gradient.addColorStop(0, '#fff');
    gradient.addColorStop(1, '#bbd9f2');
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.moveTo(0, snowSurface(0, height, accumulation));
    for (let step = 1; step <= 48; step++) {
      const x = step / 48;
      ctx.lineTo(x * width, snowSurface(x, height, accumulation));
    }
    ctx.lineTo(width, height);
    ctx.lineTo(0, height);
    ctx.closePath();
    ctx.fill();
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
