/**
 * Gesture Detector
 * 厳選された4つのコアジェスチャーの高精度・誤反応防止ロジック
 */

import { CONFIG } from './config.js';

export function dist2d(p1, p2) {
  return Math.hypot(p1.x - p2.x, p1.y - p2.y);
}

/**
 * 指が伸びているかの判定 (Index, Middle, Ring, Pinky)
 */
export function isFingerExtended(landmarks, tipIdx, pipIdx, mcpIdx, wristIdx = 0) {
  const tip = landmarks[tipIdx];
  const pip = landmarks[pipIdx];
  const mcp = landmarks[mcpIdx];
  const wrist = landmarks[wristIdx];

  const dTipWrist = dist2d(tip, wrist);
  const dPipWrist = dist2d(pip, wrist);
  const dTipMcp = dist2d(tip, mcp);

  return dTipWrist > dPipWrist * 1.12 && dTipMcp > 0.09;
}

/**
 * 指が曲がっている (握り込んでいる) かの判定
 */
export function isFingerCurled(landmarks, tipIdx, pipIdx, mcpIdx, wristIdx = 0) {
  const tip = landmarks[tipIdx];
  const pip = landmarks[pipIdx];
  const mcp = landmarks[mcpIdx];
  const wrist = landmarks[wristIdx];

  const dTipWrist = dist2d(tip, wrist);
  const dPipWrist = dist2d(pip, wrist);
  const dTipMcp = dist2d(tip, mcp);

  return dTipWrist < dPipWrist * 1.05 || dTipMcp < 0.08;
}

/**
 * 1. ピースサイン (Peace / 避雷針 ⚡️) 判定
 * - 人差し指と中指がしっかり上向きに伸びている
 * - 薬指と小指がしっかり曲がっている
 * - 人差し指と中指の間に適度な開き (V字) がある
 */
export function checkPeaceSign(landmarks) {
  const indexExt = isFingerExtended(landmarks, 8, 6, 5);
  const middleExt = isFingerExtended(landmarks, 12, 10, 9);
  const ringCurled = isFingerCurled(landmarks, 16, 14, 13);
  const pinkyCurled = isFingerCurled(landmarks, 20, 18, 17);

  if (!indexExt || !middleExt || !ringCurled || !pinkyCurled) {
    return null;
  }

  // 指ハート混同防止: 親指と人差し指先端が近い場合は絶対にピースではない (指ハートの可能性)
  const dThumbIndex = dist2d(landmarks[4], landmarks[8]);
  if (dThumbIndex < 0.085) {
    return null;
  }

  // 避雷針として機能するため、人差し指と中指の先端が手首より十分上にあること
  const wrist = landmarks[0];
  if (landmarks[8].y > wrist.y - 0.06 || landmarks[12].y > wrist.y - 0.06) {
    return null;
  }

  // 指の開き幅チェック (V字)
  const spread = dist2d(landmarks[8], landmarks[12]);
  if (spread < CONFIG.gestures.peace.fingerSpreadMin) {
    return null;
  }

  return {
    type: 'peace',
    position: {
      x: (landmarks[8].x + landmarks[12].x) / 2,
      y: (landmarks[8].y + landmarks[12].y) / 2,
    },
    tipIndex: landmarks[8],
    tipMiddle: landmarks[12],
  };
}

/**
 * 2. 両手ハート (Two-hand Heart 💖) 判定
 */
export function checkTwoHandHeart(handA, handB) {
  const indexA = handA[8];
  const indexB = handB[8];
  const thumbA = handA[4];
  const thumbB = handB[4];
  const wristA = handA[0];
  const wristB = handB[0];

  const dIndex = dist2d(indexA, indexB);
  const dThumb = dist2d(thumbA, thumbB);
  const dWrist = dist2d(wristA, wristB);

  const maxDist = CONFIG.gestures.heart.maxTipDistance;
  const minDist = CONFIG.gestures.heart.minWristDistance;

  if (dIndex > maxDist || dThumb > maxDist || dWrist < minDist) return null;

  const avgIndexY = (indexA.y + indexB.y) / 2;
  const avgThumbY = (thumbA.y + thumbB.y) / 2;

  if (avgIndexY >= avgThumbY - 0.015) return null;

  return {
    type: 'heart',
    position: {
      x: (indexA.x + indexB.x + thumbA.x + thumbB.x) / 4,
      y: (indexA.y + indexB.y + thumbA.y + thumbB.y) / 4,
    },
  };
}

/**
 * 4. バイバイ (手を振る 👋) のための「手をパーにしている (全指開放)」厳格判定
 * - 親指・人差し指・中指・薬指・小指の5本すべてがしっかり開いて伸びていること (パー)
 * - 曲がっている (Curled) 指が1本もないこと
 * - 指先が手首より上にあること (バイバイの構え)
 * - 指ハートやピース、グーは100%除外
 */
export function isOpenHandForWave(landmarks) {
  const wrist = landmarks[0];

  // 1. 各指先が手首より上にあること (手を立てているバイバイの構え)
  if (
    landmarks[8].y > wrist.y ||
    landmarks[12].y > wrist.y ||
    landmarks[16].y > wrist.y ||
    landmarks[20].y > wrist.y
  ) {
    return false;
  }

  // 2. 親指が外側にしっかり開いていること (パーの手)
  const thumbTip = landmarks[4];
  const indexMcp = landmarks[5];
  const indexTip = landmarks[8];

  // 人差し指の付け根から親指が外側に開いていること
  if (dist2d(thumbTip, indexMcp) < 0.075) {
    return false;
  }
  // 指ハート混同防止: 親指先端と人差し指先端が十分離れていること
  if (dist2d(thumbTip, indexTip) < 0.09) {
    return false;
  }

  // 3. 4本の指 (人差し指・中指・薬指・小指) すべてがしっかり伸びていること (パー)
  const indexExt = isFingerExtended(landmarks, 8, 6, 5);
  const middleExt = isFingerExtended(landmarks, 12, 10, 9);
  const ringExt = isFingerExtended(landmarks, 16, 14, 13);
  const pinkyExt = isFingerExtended(landmarks, 20, 18, 17);

  if (!indexExt || !middleExt || !ringExt || !pinkyExt) {
    return false; // 1本でも指が伸びていなければパーではない！
  }

  // 4. 曲がっている (Curled) 指が1本もないこと
  const indexCurled = isFingerCurled(landmarks, 8, 6, 5);
  const middleCurled = isFingerCurled(landmarks, 12, 10, 9);
  const ringCurled = isFingerCurled(landmarks, 16, 14, 13);
  const pinkyCurled = isFingerCurled(landmarks, 20, 18, 17);

  if (indexCurled || middleCurled || ringCurled || pinkyCurled) {
    return false;
  }

  return true;
}

/**
 * 5. 手を振る (Wave 👋) 判定器クラス (強化版)
 * - 手のひらがしっかり開いていること (isOpenHandForWave)
 * - 手首・手のひらが肩〜胸の高さ以上にあること (maxWristY)
 * - 手のひら中心と手首の左右の往復がスムーズに検出された時に判定
 */
export class WaveDetector {
  constructor() {
    this.history = [];
    this.lastWaveTime = 0;
  }

  update(landmarks, timestamp) {
    const config = CONFIG.gestures.wave;
    const wrist = landmarks[0];

    // 手首が肩・胸より下の位置にあるときは、手を振った判定を一切行わず履歴もクリア
    if (wrist.y > config.maxWristY) {
      this.history = [];
      return false;
    }

    // 手のひらが開いていない (指ハート、ピース、グーなど) 場合は絶対にバイバイではない！
    if (!isOpenHandForWave(landmarks)) {
      this.history = [];
      return false;
    }

    // 手のひら中心点 (Palm Center) の座標を追跡 (手首だけでなく手のひら全体の動きを捉える)
    const palmX = (landmarks[0].x + landmarks[9].x) / 2;
    const palmY = (landmarks[0].y + landmarks[9].y) / 2;

    this.history.push({ x: palmX, y: palmY, time: timestamp });

    const cutoff = timestamp - 700;
    while (this.history.length > 0 && this.history[0].time < cutoff) {
      this.history.shift();
    }

    if (this.history.length < 5) return false;

    let reversals = 0;
    let minX = 1.0;
    let maxX = 0.0;
    let lastDirection = 0;

    for (let i = 1; i < this.history.length; i++) {
      const prev = this.history[i - 1];
      const cur = this.history[i];
      const dx = cur.x - prev.x;

      minX = Math.min(minX, cur.x);
      maxX = Math.max(maxX, cur.x);

      if (Math.abs(dx) >= config.minVelocity) {
        const curDirection = dx > 0 ? 1 : -1;
        if (lastDirection !== 0 && curDirection !== lastDirection) {
          reversals++;
        }
        lastDirection = curDirection;
      }
    }

    const amplitude = maxX - minX;
    // しっかり振幅 (ストローク) があり、往復回数を満たしているか
    const isWaving = reversals >= config.minReversals && amplitude >= config.minDisplacement;

    if (isWaving) {
      this.lastWaveTime = timestamp;
    }

    return isWaving || (timestamp - this.lastWaveTime < config.activeDecayMs);
  }

  reset() {
    this.history = [];
    this.lastWaveTime = 0;
  }
}
