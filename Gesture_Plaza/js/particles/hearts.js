/**
 * Floating Hearts System - 両手ハートジェスチャー用
 * ハートを作った位置から小さなハートが次々に生まれ、ふわふわ飛んでいく演出
 */

import { CONFIG } from '../config.js';

export class HeartsSystem {
  constructor() {
    this.particles = [];
  }

  /**
   * ハート群を発生させる
   * @param {number} x スクリーンX座標
   * @param {number} y スクリーンY座標
   */
  burst(x, y) {
    const cfg = CONFIG.particles.hearts;

    for (let i = 0; i < cfg.burstCount; i++) {
      const angle = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 1.4;
      const speed = cfg.floatSpeedMin + Math.random() * (cfg.floatSpeedMax - cfg.floatSpeedMin);
      const hues = [340, 350, 355, 10, 325, 45]; // ピンク、レッド、ゴールド
      const hue = hues[Math.floor(Math.random() * hues.length)];

      this.particles.push({
        x: x + (Math.random() - 0.5) * 20,
        y: y + (Math.random() - 0.5) * 20,
        vx: Math.cos(angle) * speed * cfg.spreadX * 0.4,
        vy: -Math.abs(Math.sin(angle) * speed) - 0.8,
        size: 14 + Math.random() * 18,
        rotation: (Math.random() - 0.5) * 0.4,
        vRot: (Math.random() - 0.5) * 0.04,
        wobblePhase: Math.random() * Math.PI * 2,
        wobbleSpeed: cfg.wobbleSpeed + Math.random() * 0.03,
        color: `hsl(${hue}, 95%, 65%)`,
        glowColor: `hsl(${hue}, 100%, 75%)`,
        alpha: 1.0,
        scale: 0.1,
        life: 1.8 + Math.random() * 0.8,
        maxLife: 2.6,
      });
    }
  }

  update(dt = 0.016) {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];

      p.life -= dt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }

      // 出現時のスケールイン
      if (p.scale < 1.0) {
        p.scale += (1.0 - p.scale) * 0.18;
      }

      // ゆらゆら浮遊
      p.wobblePhase += p.wobbleSpeed * dt * 60;
      p.x += (p.vx + Math.sin(p.wobblePhase) * 1.5) * dt * 60;
      p.y += p.vy * dt * 60;
      p.rotation += p.vRot * dt * 60;

      // 減速と自然な上昇気流
      p.vx *= 0.98;
      p.vy *= 0.985;
      p.vy -= 0.015; // 浮力

      p.alpha = Math.min(1.0, p.life / p.maxLife * 2.0);
    }
  }

  draw(ctx) {
    if (this.particles.length === 0) return;

    ctx.save();

    for (const p of this.particles) {
      if (p.alpha <= 0.02) continue;

      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rotation);
      ctx.scale(p.scale, p.scale);
      ctx.globalAlpha = p.alpha;

      if (CONFIG.performance.enableGlowEffects) {
        ctx.shadowBlur = 12;
        ctx.shadowColor = p.glowColor;
      }

      ctx.fillStyle = p.color;
      this._drawHeartPath(ctx, p.size);
      ctx.fill();

      // 内側のハイライト
      ctx.save();
      ctx.scale(0.4, 0.4);
      ctx.translate(-p.size * 0.4, -p.size * 0.4);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.5)';
      this._drawHeartPath(ctx, p.size);
      ctx.fill();
      ctx.restore();

      ctx.restore();
    }

    ctx.restore();
  }

  /**
   * (0, 0) を中心とした滑らかなベジェ曲線ハートを描画
   */
  _drawHeartPath(ctx, size) {
    const s = size / 30; // 基準サイズ30に対する比率
    ctx.beginPath();
    ctx.moveTo(0, 5 * s);
    // 左上の丸み
    ctx.bezierCurveTo(-15 * s, -12 * s, -30 * s, 8 * s, 0, 28 * s);
    // 右上の丸み
    ctx.bezierCurveTo(30 * s, 8 * s, 15 * s, -12 * s, 0, 5 * s);
    ctx.closePath();
  }

  clear() {
    this.particles = [];
  }
}

