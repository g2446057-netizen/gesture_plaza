/**
 * Rainbow Bubbles System - 手を振る (Wave) 用
 * 手を振った場所から透明感あふれる虹色シャボン玉が生まれ、ふわりと舞い上がる。
 */

import { CONFIG } from '../config.js';

export class RainbowBubblesSystem {
  constructor() {
    this.bubbles = [];
    this.drops = []; // 弾けたときの光のしずく
  }

  /**
   * 毎フレームの更新と手の位置からの生成
   * @param {Array<{x: number, y: number}>} wavingHandPositions 手を振っている手のスクリーン座標リスト
   * @param {number} dt 経過時間（秒）
   */
  update(wavingHandPositions, dt = 0.016) {
    const cfg = CONFIG.particles.bubbles;

    // 手を振った場所からシャボン玉を生成
    if (wavingHandPositions && wavingHandPositions.length > 0) {
      for (const pos of wavingHandPositions) {
        for (let i = 0; i < cfg.baseSpawnRate; i++) {
          if (this.bubbles.length >= cfg.maxTotal) break;
          // 手の位置を中心とした散らばり
          const startX = pos.x + (Math.random() - 0.5) * 60;
          const startY = pos.y + (Math.random() - 0.5) * 60;
          this.bubbles.push(this._createBubble(startX, startY));
        }
      }
    }

    // シャボン玉の更新
    for (let i = this.bubbles.length - 1; i >= 0; i--) {
      const b = this.bubbles[i];
      b.life -= dt;

      // 寿命を迎えたときに弾ける
      if (b.life <= 0) {
        this._popBubble(b);
        this.bubbles.splice(i, 1);
        continue;
      }

      // 浮遊物理演算 (上への浮力 + 左右のゆらゆら揺れ)
      b.wobblePhase += b.wobbleSpeed * dt * 60;
      b.x += (b.vx + Math.sin(b.wobblePhase) * b.wobbleAmp) * dt * 60;
      b.y += b.vy * dt * 60;

      // 画面上部から出たら削除
      if (b.y < -b.size * 2) {
        this.bubbles.splice(i, 1);
        continue;
      }

      // 出現時のスケールイン
      if (b.scale < 1.0) {
        b.scale += (1.0 - b.scale) * 0.15;
      }

      b.alpha = Math.min(1.0, (b.life / b.maxLife) * 1.5);
    }

    // 弾けたしずくの更新
    for (let i = this.drops.length - 1; i >= 0; i--) {
      const d = this.drops[i];
      d.life -= dt;
      if (d.life <= 0) {
        this.drops.splice(i, 1);
        continue;
      }
      d.x += d.vx * dt * 60;
      d.y += d.vy * dt * 60;
      d.vy += 0.12; // 重力
    }
  }

  _createBubble(x, y) {
    const hue = Math.floor(Math.random() * 360);

    return {
      x,
      y,
      vx: (Math.random() - 0.5) * 1.8,
      vy: -1.2 - Math.random() * 2.2, // 上昇
      size: 18 + Math.random() * 26,
      scale: 0.1,
      wobblePhase: Math.random() * Math.PI * 2,
      wobbleSpeed: 0.03 + Math.random() * 0.04,
      wobbleAmp: 1.2 + Math.random() * 1.5,
      hue,
      alpha: 1.0,
      life: 3.5 + Math.random() * 2.0,
      maxLife: 4.5,
    };
  }

  _popBubble(b) {
    // パチンと弾けた瞬間に周囲へ飛び散る虹色の光のしずく
    const count = 8;
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2 + Math.random() * 0.2;
      const speed = 2 + Math.random() * 3;
      this.drops.push({
        x: b.x,
        y: b.y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        size: 2 + Math.random() * 2,
        color: `hsla(${(b.hue + i * 20) % 360}, 100%, 75%, 0.9)`,
        life: 0.5,
        maxLife: 0.5,
      });
    }
  }

  draw(ctx) {
    if (this.bubbles.length === 0 && this.drops.length === 0) return;

    ctx.save();

    // 1. シャボン玉の描画
    for (const b of this.bubbles) {
      if (b.alpha <= 0.02) continue;

      const r = b.size * b.scale;
      if (r <= 1) continue;

      ctx.save();
      ctx.translate(b.x, b.y);
      ctx.globalAlpha = b.alpha;

      // (A) シャボン玉の本体 (透明な球体と虹色のリム光)
      const grad = ctx.createRadialGradient(
        -r * 0.25, -r * 0.25, r * 0.1,
        0, 0, r
      );
      grad.addColorStop(0, 'rgba(255, 255, 255, 0.08)');
      grad.addColorStop(0.65, `hsla(${b.hue}, 90%, 65%, 0.12)`);
      grad.addColorStop(0.85, `hsla(${(b.hue + 60) % 360}, 95%, 70%, 0.4)`);
      grad.addColorStop(1, `hsla(${(b.hue + 140) % 360}, 100%, 80%, 0.85)`);

      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();

      // (B) 虹色の外枠輪郭線
      ctx.strokeStyle = `hsla(${b.hue}, 100%, 80%, 0.65)`;
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // (C) 左上の白い三日月ハイライト (光の反射)
      ctx.save();
      ctx.shadowBlur = 0;
      ctx.fillStyle = 'rgba(255, 255, 255, 0.75)';
      ctx.beginPath();
      ctx.ellipse(-r * 0.38, -r * 0.38, r * 0.32, r * 0.14, Math.PI / 4, 0, Math.PI * 2);
      ctx.fill();

      // (D) 右下の小さな補助ハイライト (柔らかな照り返し)
      ctx.fillStyle = 'rgba(255, 255, 255, 0.4)';
      ctx.beginPath();
      ctx.ellipse(r * 0.4, r * 0.4, r * 0.16, r * 0.08, Math.PI / 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      ctx.restore();
    }

    // 2. 弾けた光のしずくの描画
    for (const d of this.drops) {
      const alpha = d.life / d.maxLife;
      if (alpha <= 0.02) continue;

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = d.color;
      if (CONFIG.performance.enableGlowEffects) {
        ctx.shadowBlur = 8;
        ctx.shadowColor = d.color;
      }
      ctx.beginPath();
      ctx.arc(d.x, d.y, d.size, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    ctx.restore();
  }

  clear() {
    this.bubbles = [];
    this.drops = [];
  }
}

