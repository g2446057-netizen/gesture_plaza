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
 * 距離や画面サイズに依存しない完全自己相対比率判定:
 * - 指先(tip)が手首(wrist)から第2関節(pip)より十分遠い
 * - 指先(tip)が付け根(mcp)から第2関節(pip)より遠い (指が伸びている幾何学的特徴)
 */
export function isFingerExtended(landmarks, tipIdx, pipIdx, mcpIdx, wristIdx = 0) {
  const tip = landmarks[tipIdx];
  const pip = landmarks[pipIdx];
  const mcp = landmarks[mcpIdx];
  const wrist = landmarks[wristIdx];

  const dTipWrist = dist2d(tip, wrist);
  const dPipWrist = dist2d(pip, wrist);
  const dTipMcp = dist2d(tip, mcp);
  const dPipMcp = dist2d(pip, mcp);

  // 指先が手首から離れており、かつ付け根からも第2関節より外側に伸びている
  return dTipWrist > dPipWrist * 1.10 && dTipMcp > dPipMcp * 1.05;
}

/**
 * 指が曲がっている (握り込んでいる) かの判定
 * 距離や画面サイズに依存しない完全自己相対比率判定:
 * - 指先(tip)が手首(wrist)に巻き込まれている (第2関節とほぼ同等か近い)
 * - 指先(tip)から付け根(mcp)までの距離が短い
 */
export function isFingerCurled(landmarks, tipIdx, pipIdx, mcpIdx, wristIdx = 0) {
  const tip = landmarks[tipIdx];
  const pip = landmarks[pipIdx];
  const mcp = landmarks[mcpIdx];
  const wrist = landmarks[wristIdx];

  const dTipWrist = dist2d(tip, wrist);
  const dPipWrist = dist2d(pip, wrist);
  const dTipMcp = dist2d(tip, mcp);
  const dPipMcp = dist2d(pip, mcp);

  // 指先が第2関節より手首に近い、または付け根に巻き込まれている
  return dTipWrist < dPipWrist * 1.02 || dTipMcp < dPipMcp * 0.95;
}

/**
 * 1. ピースサイン (Peace / 避雷針 ⚡️) 判定
 * - 人差し指と中指がしっかり上向きに伸びている
 * - 薬指と小指がしっかり曲がっている
 * - 人差し指と中指の間に適度な開き (V字) がある
 */
export function checkPeaceSign(landmarks) {
  const wrist = landmarks[0];
  const middleMcp = landmarks[9];
  const palmSize = Math.max(0.04, dist2d(wrist, middleMcp));

  const indexExt = isFingerExtended(landmarks, 8, 6, 5);
  const middleExt = isFingerExtended(landmarks, 12, 10, 9);
  const ringCurled = isFingerCurled(landmarks, 16, 14, 13);
  const pinkyCurled = isFingerCurled(landmarks, 20, 18, 17);

  if (!indexExt || !middleExt || !ringCurled || !pinkyCurled) {
    return null;
  }

  // 指ハート混同防止: 親指と人差し指先端が近い場合はピースではない
  const dThumbIndex = dist2d(landmarks[4], landmarks[8]);
  if (dThumbIndex < palmSize * 0.45) {
    return null;
  }

  // 避雷針として機能するため、人差し指と中指の先端が手首より上にあること
  if (landmarks[8].y > wrist.y - palmSize * 0.3 || landmarks[12].y > wrist.y - palmSize * 0.3) {
    return null;
  }

  // 指の開き幅チェック (V字)
  const spread = dist2d(landmarks[8], landmarks[12]);
  if (spread < palmSize * 0.20) {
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

  // 手のひらの大きさを基準にする
  const palmA = dist2d(handA[5], handA[17]);
  const palmB = dist2d(handB[5], handB[17]);
  const palmSize = (palmA + palmB) / 2;

  // 手首同士が近すぎる場合は除外
  const minWristDistance = CONFIG.gestures.heart.minWristDistance;
  if (dWrist < minWristDistance) return null;

  // 指先同士が離れすぎていないことを確認
  if (dIndex > palmSize * 0.55 || dThumb > palmSize * 0.55) {
    return null;
  }

  const avgIndexY = (indexA.y + indexB.y) / 2;
  const avgThumbY = (thumbA.y + thumbB.y) / 2;

  // 人差し指が親指より十分上にあることを確認
  const verticalGap = avgThumbY - avgIndexY;
  if (verticalGap < palmSize * 0.25) return null;

  return {
    type: 'heart',
    position: {
      x: (indexA.x + indexB.x + thumbA.x + thumbB.x) / 4,
      y: (indexA.y + indexB.y + thumbA.y + thumbB.y) / 4,
    },
  };
}

/**
 * 4. バイバイ (手を振る 👋) のための「垂直パー (Vertical Open Palm)」判定
 * - 手が垂直に立っていること (腕を下ろした歩行時や、手が前に寝そべった状態を100%除外)
 * - 4本の指 (人差し指・中指・薬指・小指) がしっかり伸びており、ピースサインやグーを確実に除外
 */
export function isOpenHandForWave(landmarks) {
  const wrist = landmarks[0];
  const middleMcp = landmarks[9];
  const middleTip = landmarks[12];
  // 手のひらの基準サイズ (手首から中指付け根までの距離)
  const palmSize = Math.max(0.04, dist2d(wrist, middleMcp));

  // 1. 手が垂直に立っていることの厳密判定 (寝そべり手・歩行中の手を完全排除):
  // 垂直に立っていれば手首から中指先端への垂直高さの差 (dy) は palmSize の 0.7倍以上ある
  // 手が前に寝そべっていると dy が極端に小さくなり (palmSize * 0.5以下)、下向きなら負になる
  const dy = wrist.y - middleTip.y;
  if (dy < palmSize * 0.70) {
    return false;
  }

  // 人差し指・中指・薬指の各先端が手首より十分上にあること
  if (landmarks[8].y > wrist.y - palmSize * 0.5 || landmarks[16].y > wrist.y - palmSize * 0.5) {
    return false;
  }

  // 2. ピースサイン・グーの完全排除:
  // 薬指または小指が手首側に握り込まれている場合は除外
  if (isFingerCurled(landmarks, 16, 14, 13) || isFingerCurled(landmarks, 20, 18, 17)) {
    return false;
  }
  // ピースのときは中指先端(12)が伸びて薬指先端(16)が明らかに下にある
  if (landmarks[16].y > landmarks[12].y + palmSize * 0.40) {
    return false;
  }

  // 3. 親指が外側に開いていること (パーの手)
  const thumbTip = landmarks[4];
  const indexTip = landmarks[8];
  const indexMcp = landmarks[5];

  // 指ハート排除: 親指と人差し指先端が離れている
  if (dist2d(thumbTip, indexTip) < palmSize * 0.30) {
    return false;
  }
  // 親指が人差し指付け根から外に開いている
  if (dist2d(thumbTip, indexMcp) < palmSize * 0.18) {
    return false;
  }

  // 4. 4本の指 (人差し指・中指・薬指・小指) すべてが伸びていること (パー)
  const indexExt = isFingerExtended(landmarks, 8, 6, 5);
  const middleExt = isFingerExtended(landmarks, 12, 10, 9);
  const ringExt = isFingerExtended(landmarks, 16, 14, 13);
  const pinkyExt = isFingerExtended(landmarks, 20, 18, 17);

  return indexExt && middleExt && ringExt && pinkyExt;
}

/**
 * 5. 手を振る (Wave 👋) 判定器クラス (垂直手振り特化版)
 * - 手首に対する指先の相対左右スイング (パタパタ振り) と、手全体の左右スライドを両方検知
 * - 垂直に立てた手で自然にバイバイするだけで、即座に気持ちよくシャボン玉が湧き出る
 */
export class WaveDetector {
  constructor() {
    this.history = []; // { x, relX, time }
    this.lastWaveTime = 0;
    this.invalidFrames = 0;
  }

  update(landmarks, timestamp) {
    const config = CONFIG.gestures.wave;
    const wrist = landmarks[0];

    // 手首が肩・胸より下の位置にあるときは履歴クリア
    if (wrist.y > config.maxWristY) {
      this.history = [];
      this.invalidFrames = 0;
      return false;
    }

    // 垂直パーの姿勢チェック (寝そべった手やピースは即座に除外)
    if (!isOpenHandForWave(landmarks)) {
      this.invalidFrames++;
      if (this.invalidFrames > 3) {
        this.history = [];
      }
      return false;
    }
    this.invalidFrames = 0;

    const tipMiddle = landmarks[12];
    const middleMcp = landmarks[9];
    const palmSize = Math.max(0.04, dist2d(wrist, middleMcp));

    // 1. 最も大きく振れる「中指先端のX座標」
    const trackX = tipMiddle.x;

    // 2. 手首に対する中指先端の相対振れ幅 (手のひらサイズ基準で正規化)
    // 手首を軸に左右にパタパタ振ったとき、この値がプラスとマイナスに交互に大きく振れる
    const relX = (tipMiddle.x - wrist.x) / palmSize;

    this.history.push({ x: trackX, relX, time: timestamp });

    const cutoff = timestamp - 700;
    while (this.history.length > 0 && this.history[0].time < cutoff) {
      this.history.shift();
    }

    if (this.history.length < 5) return false;

    // (A) 手首を軸にしたパタパタ振りの切り返しチェック (Swing)
    let swingReversals = 0;
    let minRelX = 10.0;
    let maxRelX = -10.0;
    let lastSwingDir = 0;

    // (B) 画面全体の横スライド振りの切り返しチェック (Slide)
    let slideReversals = 0;
    let minX = 1.0;
    let maxX = 0.0;
    let lastSlideDir = 0;

    for (let i = 1; i < this.history.length; i++) {
      const prev = this.history[i - 1];
      const cur = this.history[i];

      // パタパタ振りの差分
      const dRelX = cur.relX - prev.relX;
      minRelX = Math.min(minRelX, cur.relX);
      maxRelX = Math.max(maxRelX, cur.relX);

      if (Math.abs(dRelX) >= 0.02) {
        const dir = dRelX > 0 ? 1 : -1;
        if (lastSwingDir !== 0 && dir !== lastSwingDir) {
          swingReversals++;
        }
        lastSwingDir = dir;
      }

      // 横スライド振りの差分
      const dX = cur.x - prev.x;
      minX = Math.min(minX, cur.x);
      maxX = Math.max(maxX, cur.x);

      if (Math.abs(dX) >= config.minVelocity) {
        const sDir = dX > 0 ? 1 : -1;
        if (lastSlideDir !== 0 && sDir !== lastSlideDir) {
          slideReversals++;
        }
        lastSlideDir = sDir;
      }
    }

    const swingAmplitude = maxRelX - minRelX;
    const slideAmplitude = maxX - minX;

    // パターン1: 手首を軸にして左右にパタパタ振るバイバイ
    const isWavingSwing = (swingReversals >= config.minReversals && swingAmplitude >= config.minSwingRatio);

    // パターン2: 手全体を左右に横スライドさせて振るバイバイ
    const isWavingSlide = (slideReversals >= config.minReversals && slideAmplitude >= config.minXDisplacement);

    const isWaving = isWavingSwing || isWavingSlide;

    if (isWaving) {
      this.lastWaveTime = timestamp;
    }

    return isWaving || (timestamp - this.lastWaveTime < config.activeDecayMs);
  }

  reset() {
    this.history = [];
    this.lastWaveTime = 0;
    this.invalidFrames = 0;
  }
}
