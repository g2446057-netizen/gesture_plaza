/**
 * Canvas 2D Renderer
 * 厳選された3大コアジェスチャー (手を振る=虹色シャボン玉, ピース=避雷針落雷, 両手ハート=大粒ハート) の描画
 * 滞在時間最長の人 (Primary Person) のデバッグ表示対応
 */

import { CONFIG } from './config.js';
import { RainbowBubblesSystem } from './particles/bubbles.js';
import { ElectricLightningSystem } from './particles/lightning.js';
import { HeartsSystem } from './particles/hearts.js';
import { WinterEffect } from './particles/winter.js';

const HAND_CONNECTIONS = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [9, 10], [10, 11], [11, 12],
  [13, 14], [14, 15], [15, 16],
  [0, 17], [17, 18], [18, 19], [19, 20],
  [5, 9], [9, 13], [13, 17]
];

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');

    // 厳選されたパーティクルシステム
    this.bubbles = new RainbowBubblesSystem();      // 手を振る (虹色シャボン玉)
    this.lightning = new ElectricLightningSystem();  // ピース (ビリビリ電撃)
    this.hearts = new HeartsSystem();                // 両手ハート (大粒ハート)
    this.winter = new WinterEffect();

    this.width = canvas.width;
    this.height = canvas.height;
    this.videoWidth = 1280;
    this.videoHeight = 720;

    // object-fit: cover 補正パラメータ
    this.scale = 1.0;
    this.renderedW = canvas.width;
    this.renderedH = canvas.height;
    this.offsetX = 0;
    this.offsetY = 0;

    this.lastFrameTime = performance.now();
    this.fps = 0;
    this.fpsFilter = 30;
  }

  updateDimensions(canvasWidth, canvasHeight, videoWidth, videoHeight) {
    this.width = canvasWidth;
    this.height = canvasHeight;
    this.canvas.width = canvasWidth;
    this.canvas.height = canvasHeight;

    if (videoWidth && videoHeight) {
      this.videoWidth = videoWidth;
      this.videoHeight = videoHeight;
    }

    const vw = this.videoWidth;
    const vh = this.videoHeight;
    const cw = this.width;
    const ch = this.height;

    this.scale = Math.max(cw / vw, ch / vh);
    this.renderedW = vw * this.scale;
    this.renderedH = vh * this.scale;
    this.offsetX = (cw - this.renderedW) / 2;
    this.offsetY = (ch - this.renderedH) / 2;
  }

  resize(width, height) {
    this.updateDimensions(width, height, this.videoWidth, this.videoHeight);
  }

  toScreenCoords(normX, normY) {
    return {
      x: this.offsetX + normX * this.renderedW,
      y: this.offsetY + normY * this.renderedH,
    };
  }

  handleEvents(events) {
    for (const ev of events) {
      if (ev.type === 'peace') {
        // 排他描画: ピース落雷発動時は他エフェクトを即時クリア
        this.bubbles.clear();
        this.hearts.clear();

        const sIndex = this.toScreenCoords(ev.tipIndex.x, ev.tipIndex.y);
        const sMiddle = this.toScreenCoords(ev.tipMiddle.x, ev.tipMiddle.y);
        this.lightning.strike(sIndex, sMiddle);
      } else if (ev.type === 'heart') {
        // 排他描画: 両手ハート発動時は他エフェクトを即時クリア
        this.bubbles.clear();
        this.lightning.clear();

        const sPos = this.toScreenCoords(ev.position.x, ev.position.y);
        this.hearts.burst(sPos.x, sPos.y);
      }
    }
  }

  startWinter() {
    this.winter.start();
  }

  render(wavingHandPositions, handsResult, faces, dt, poses) {
    const now = performance.now();
    const frameDt = (now - this.lastFrameTime) / 1000;
    this.lastFrameTime = now;
    if (frameDt > 0) {
      this.fps = 1.0 / frameDt;
      this.fpsFilter = this.fpsFilter * 0.9 + this.fps * 0.1;
    }

    const effectiveDt = dt || Math.min(frameDt, 0.05);

    // 1. 画面クリア
    this.ctx.clearRect(0, 0, this.width, this.height);

    // 手振りのバブルが出ているときは、他のエフェクト残骸があればクリア
    if (wavingHandPositions && wavingHandPositions.length > 0) {
      if (this.lightning.strikes.length > 0) this.lightning.clear();
      if (this.hearts.particles.length > 0) this.hearts.clear();
    }

    // 手を振っている手のスクリーン座標リストを作成
    const sWavingHandPositions = (wavingHandPositions || []).map((pos) => {
      return this.toScreenCoords(pos.x, pos.y);
    });

    // 2. 各エフェクトの更新
    this.bubbles.update(sWavingHandPositions, effectiveDt);
    this.lightning.update(effectiveDt);
    this.hearts.update(effectiveDt);

    // 3. 各エフェクトの描画
    // (A) 虹色シャボン玉
    this.bubbles.draw(this.ctx);

    // (B) 両手ハート
    this.hearts.draw(this.ctx);

    // (C) ビリビリ電撃・稲妻
    this.lightning.draw(this.ctx);
    this.winter.draw(this.ctx, this.width, this.height, now);

    // 4. デバッグ描画
    if (CONFIG.debug.showLandmarks || CONFIG.debug.showFPS) {
      this._drawDebug(handsResult, faces, poses);
    }
  }

  _drawDebug(handsResult, faces, poses) {
    const ctx = this.ctx;
    ctx.save();

    // 手のランドマーク
    if (CONFIG.debug.showLandmarks && handsResult?.landmarks) {
      handsResult.landmarks.forEach((landmarks) => {
        ctx.strokeStyle = 'rgba(0, 255, 204, 0.7)';
        ctx.lineWidth = 2.5;

        for (const [i, j] of HAND_CONNECTIONS) {
          const p1 = this.toScreenCoords(landmarks[i].x, landmarks[i].y);
          const p2 = this.toScreenCoords(landmarks[j].x, landmarks[j].y);
          ctx.beginPath();
          ctx.moveTo(p1.x, p1.y);
          ctx.lineTo(p2.x, p2.y);
          ctx.stroke();
        }

        landmarks.forEach((lm, idx) => {
          const sp = this.toScreenCoords(lm.x, lm.y);
          ctx.beginPath();
          ctx.arc(sp.x, sp.y, idx === 4 || idx === 8 || idx === 12 ? 5 : 3, 0, Math.PI * 2);
          ctx.fillStyle = idx === 4 ? '#ff5252' : idx === 8 ? '#40c4ff' : idx === 12 ? '#ffff00' : '#ffffff';
          ctx.fill();
        });
      });
    }

    // Pose 骨格の描画 (デバッグ表示)
    if (CONFIG.debug.showLandmarks && poses) {
      const POSE_CONNECTIONS = [
        [0, 1], [1, 2], [2, 3], [3, 7],  // 右顔
        [0, 4], [4, 5], [5, 6], [6, 8],  // 左顔
        [9, 10],                           // 口
        [11, 12],                          // 肩
        [11, 13], [13, 15],               // 左腕
        [12, 14], [14, 16],               // 右腕
        [11, 23], [12, 24],               // 体幹
        [23, 24],                          // 腰
      ];
      const poseColors = ['#ff9f43', '#43ff9f', '#9f43ff', '#ff4393', '#43d4ff', '#ffd343'];

      poses.forEach((pose, poseIdx) => {
        const color = poseColors[poseIdx % poseColors.length];
        ctx.save();
        ctx.strokeStyle = color;
        ctx.lineWidth = 2;
        ctx.globalAlpha = 0.6;

        for (const [i, j] of POSE_CONNECTIONS) {
          if (i >= pose.length || j >= pose.length) continue;
          const p1 = this.toScreenCoords(pose[i].x, pose[i].y);
          const p2 = this.toScreenCoords(pose[j].x, pose[j].y);
          ctx.beginPath();
          ctx.moveTo(p1.x, p1.y);
          ctx.lineTo(p2.x, p2.y);
          ctx.stroke();
        }

        // 鼻 (顔中心) を丸で強調
        const noseSp = this.toScreenCoords(pose[0].x, pose[0].y);
        ctx.globalAlpha = 1.0;
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(noseSp.x, noseSp.y, 6, 0, Math.PI * 2);
        ctx.fill();

        // 手首 (15, 16) を四角で強調
        for (const wi of [15, 16]) {
          if (wi >= pose.length) continue;
          const wsp = this.toScreenCoords(pose[wi].x, pose[wi].y);
          ctx.fillRect(wsp.x - 5, wsp.y - 5, 10, 10);
        }

        ctx.font = 'bold 12px sans-serif';
        ctx.fillText(`POSE ${poseIdx}`, noseSp.x - 20, noseSp.y - 14);

        ctx.restore();
      });
    }

    // 顔の位置 (Poseから抽出, デバッグ表示)
    if (CONFIG.debug.showLandmarks && faces) {
      faces.forEach((fc) => {
        const sp = this.toScreenCoords(fc.x, fc.y);
        const radius = fc.w ? (fc.w * this.renderedW) / 2 : 18;
        ctx.save();
        ctx.strokeStyle = '#ff9f43';
        ctx.lineWidth = 2;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, radius, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      });
    }

    if (CONFIG.debug.showFPS) {
      ctx.fillStyle = 'rgba(0, 0, 0, 0.6)';
      ctx.fillRect(10, 10, 130, 32);
      ctx.fillStyle = '#00ffcc';
      ctx.font = 'bold 14px monospace';
      ctx.fillText(`FPS: ${Math.round(this.fpsFilter)}`, 20, 31);
    }

    ctx.restore();
  }

  clearAll() {
    this.bubbles.clear();
    this.lightning.clear();
    this.hearts.clear();
    this.winter.clear();
    this.ctx.clearRect(0, 0, this.width, this.height);
  }
}
