/**
 * Lightning Rod Strike System - ピースサイン (Peace / 避雷針 ⚡️) 用
 * ピースサインを避雷針と見立て、画面の最上空から指先めがけて
 * 激しい雷が「ドガーーーン！！」と落ちて直撃する大迫力演出
 */

import { CONFIG } from '../config.js';

export class ElectricLightningSystem {
  constructor() {
    this.strikes = [];
    this.screenFlashAlpha = 0.0;
  }

  /**
   * 避雷針 (ピースサインの指先) めがけて落雷を発生
   * @param {{x: number, y: number}} tipIndex 人差し指先端スクリーン座標
   * @param {{x: number, y: number}} tipMiddle 中指先端スクリーン座標
   */
  strike(tipIndex, tipMiddle) {
    const cfg = CONFIG.particles.lightning;

    const targetX = (tipIndex.x + tipMiddle.x) / 2;
    const targetY = (tipIndex.y + tipMiddle.y) / 2;

    // 画面上空のスタート位置 (ピースサインの真上付近から落ちてくる)
    const startX = targetX + (Math.random() - 0.5) * 80;
    const startY = -20;

    // 1. メイン落雷ボルト (極太ジグザグ稲妻)
    const mainBolt = this._generateBoltPoints(startX, startY, targetX, targetY, 14, 38);

    // 2. 枝分かれ稲妻 (フォークボルト)
    const branchBolts = [];
    for (let i = 0; i < 3; i++) {
      const splitIdx = Math.floor(mainBolt.length * (0.3 + Math.random() * 0.4));
      const pt = mainBolt[splitIdx];
      const branchAngle = Math.PI / 2 + (Math.random() - 0.5) * 1.2;
      const branchLen = 60 + Math.random() * 80;
      const bEndX = pt.x + Math.cos(branchAngle) * branchLen;
      const bEndY = pt.y + Math.sin(branchAngle) * branchLen;
      branchBolts.push(this._generateBoltPoints(pt.x, pt.y, bEndX, bEndY, 6, 20));
    }

    // 3. 着弾衝撃波リング
    const shockwaves = [
      { x: targetX, y: targetY, radius: 10, maxRadius: 130, alpha: 1.0, color: '#00f0ff' },
      { x: targetX, y: targetY, radius: 5, maxRadius: 85, alpha: 1.0, color: '#ffffff' },
    ];

    // 4. プラズマ火花スパーク (指先から飛び散る粒子)
    const sparks = [];
    for (let j = 0; j < cfg.sparkCount; j++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 4 + Math.random() * 10;
      sparks.push({
        x: targetX,
        y: targetY,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 1.5,
        size: 2.5 + Math.random() * 4,
        color: Math.random() < 0.6 ? '#00f0ff' : Math.random() < 0.85 ? '#e056fd' : '#ffffff',
        alpha: 1.0,
        life: 0.4 + Math.random() * 0.35,
        maxLife: 0.75,
      });
    }

    // 画面一瞬のフラッシュ
    this.screenFlashAlpha = cfg.flashIntensity;

    this.strikes.push({
      targetX,
      targetY,
      tipIndex,
      tipMiddle,
      mainBolt,
      branchBolts,
      shockwaves,
      sparks,
      life: cfg.strikeDuration,
      maxLife: cfg.strikeDuration,
    });
  }

  update(dt = 0.016) {
    // フラッシュの減衰
    if (this.screenFlashAlpha > 0) {
      this.screenFlashAlpha = Math.max(0, this.screenFlashAlpha - dt * 2.8);
    }

    for (let i = this.strikes.length - 1; i >= 0; i--) {
      const s = this.strikes[i];
      s.life -= dt;

      if (s.life <= 0) {
        this.strikes.splice(i, 1);
        continue;
      }

      // ショックウェーブ更新
      for (const sw of s.shockwaves) {
        sw.radius += (sw.maxRadius - sw.radius) * 0.24;
        sw.alpha = Math.max(0, s.life / s.maxLife);
      }

      // スパーク更新
      for (const sp of s.sparks) {
        sp.life -= dt;
        sp.x += sp.vx * dt * 60;
        sp.y += sp.vy * dt * 60;
        sp.vx *= 0.93;
        sp.vy *= 0.93;
        sp.alpha = Math.max(0, sp.life / sp.maxLife);
      }
    }
  }

  draw(ctx) {
    // 1. 画面落雷フラッシュ (一瞬だけ画面全体がパッと青白く光る)
    if (this.screenFlashAlpha > 0.01) {
      ctx.save();
      ctx.fillStyle = `rgba(220, 245, 255, ${this.screenFlashAlpha})`;
      ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
      ctx.restore();
    }

    if (this.strikes.length === 0) return;

    ctx.save();

    for (const s of this.strikes) {
      const alpha = Math.min(1.0, (s.life / s.maxLife) * 1.8);
      if (alpha <= 0.02) continue;

      ctx.save();
      ctx.globalAlpha = alpha;

      // (A) 避雷針への直撃メイン落雷ボルト
      this._drawBolt(ctx, s.mainBolt, 6.0, 2.4, '#00e5ff', '#ffffff');

      // (B) 枝分かれボルト
      for (const b of s.branchBolts) {
        this._drawBolt(ctx, b, 3.5, 1.4, '#a29bfe', '#ffffff');
      }

      // (C) ピースの2本指先 (避雷針) 間のアーク放電
      for (let a = 0; a < 2; a++) {
        const midX = (s.tipIndex.x + s.tipMiddle.x) / 2 + (Math.random() - 0.5) * 14;
        const midY = (s.tipIndex.y + s.tipMiddle.y) / 2 + (Math.random() - 0.5) * 14;
        ctx.strokeStyle = '#00f0ff';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(s.tipIndex.x, s.tipIndex.y);
        ctx.lineTo(midX, midY);
        ctx.lineTo(s.tipMiddle.x, s.tipMiddle.y);
        ctx.stroke();
      }

      // (D) 着弾ショックウェーブ
      for (const sw of s.shockwaves) {
        ctx.strokeStyle = sw.color;
        ctx.lineWidth = 3.5;
        ctx.shadowBlur = 18;
        ctx.shadowColor = sw.color;
        ctx.beginPath();
        ctx.arc(sw.x, sw.y, sw.radius, 0, Math.PI * 2);
        ctx.stroke();
      }

      // (E) スパーク火花
      for (const sp of s.sparks) {
        if (sp.alpha <= 0.02) continue;
        ctx.save();
        ctx.globalAlpha = sp.alpha * alpha;
        ctx.fillStyle = sp.color;
        ctx.shadowBlur = 10;
        ctx.shadowColor = sp.color;
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, sp.size, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      ctx.restore();
    }

    ctx.restore();
  }

  _generateBoltPoints(x1, y1, x2, y2, segments, maxDisplacement) {
    const points = [{ x: x1, y: y1 }];
    const dx = (x2 - x1) / segments;
    const dy = (y2 - y1) / segments;

    for (let i = 1; i < segments; i++) {
      const normalX = -dy;
      const normalY = dx;
      const normalLen = Math.hypot(normalX, normalY) || 1;
      const nx = normalX / normalLen;
      const ny = normalY / normalLen;

      const offset = (Math.random() - 0.5) * maxDisplacement;
      points.push({
        x: x1 + dx * i + nx * offset,
        y: y1 + dy * i + ny * offset,
      });
    }
    points.push({ x: x2, y: y2 });
    return points;
  }

  _drawBolt(ctx, points, outerWidth, innerWidth, glowColor, coreColor) {
    if (points.length < 2) return;

    ctx.save();
    // 外側ネオングロー
    ctx.strokeStyle = glowColor;
    ctx.lineWidth = outerWidth;
    ctx.shadowBlur = 22;
    ctx.shadowColor = glowColor;
    ctx.beginPath();
    ctx.moveTo(points[0].x, points[0].y);
    for (let i = 1; i < points.length; i++) {
      ctx.lineTo(points[i].x, points[i].y);
    }
    ctx.stroke();

    // 内側ホワイトコア (眩しい雷光)
    ctx.strokeStyle = coreColor;
    ctx.lineWidth = innerWidth;
    ctx.shadowBlur = 0;
    ctx.stroke();
    ctx.restore();
  }

  clear() {
    this.strikes = [];
    this.screenFlashAlpha = 0.0;
  }
}
