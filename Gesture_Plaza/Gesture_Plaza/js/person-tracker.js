/**
 * Person Tracker & Gesture State Manager (Pose-Aware Edition)
 * - PoseLandmarker の全身骨格から「どの頭にどの手が繋がっているか」を物理的に確定
 * - 複数人がいても、自分の手と自分の顔の正確なペアリングでジェスチャー判定
 * - バイバイ (Wave): 自分の顔の近くで垂直パーの手振り → 虹色シャボン玉
 * - ピース (Peace): 0.5秒間静止キープ → 避雷針落雷
 * - 両手ハート (Heart): 両手によるハート
 * - 各ジェスチャーの有効/無効トグル (enabledGestures) に完全対応
 */

import { CONFIG } from './config.js';
import {
  dist2d,
  checkPeaceSign,
  checkTwoHandHeart,
  isOpenHandForWave,
  WaveDetector,
} from './gesture-detector.js';

export class PersonTracker {
  constructor() {
    this.waveDetectors = new Map(); // handIndex -> WaveDetector
    this.handStates = new Map();    // handIndex -> { peaceStartTime, peaceStartPos, peaceTriggered }
    this.twoHandHeartHold = 0;
    this.lastTwoHandHeartTime = 0;

    // 排他制御ステートマシン
    this.activeGesture = 'none';    // 'none' | 'peace' | 'heart' | 'wave'
    this.waveLockUntil = 0;         // ポーズ解除後の手振り誤爆ブロック時刻

    // UI調整用: 現在の顔と手の最短実測距離比率
    this.currentMeasuredDistance = null;
  }

  /**
   * Pose の手首位置 (landmark 15=左手首, 16=右手首) と
   * HandLandmarker の手首位置 (landmark 0) をマッチングして
   * 各手がどの人 (Pose) に属するかを確定させる
   */
  _matchHandsToPoses(landmarksList, poseLandmarks) {
    // 各手に対して、最も近い Pose の手首とマッチさせる
    // 結果: handIndex -> { poseIndex, nose: {x, y}, faceWidth }
    const matches = new Map();

    if (!poseLandmarks || poseLandmarks.length === 0) {
      return matches; // Pose が取れていない場合は空
    }

    // 各 Pose の手首位置と顔情報を事前計算
    const poseInfos = poseLandmarks.map((pose) => {
      const nose = pose[0];          // 鼻
      const leftEar = pose[7];       // 左耳
      const rightEar = pose[8];      // 右耳
      const leftWrist = pose[15];    // 左手首
      const rightWrist = pose[16];   // 右手首
      const leftShoulder = pose[11]; // 左肩
      const rightShoulder = pose[12];// 右肩

      // 顔の横幅: 左耳と右耳の距離 (Pose の顔サイズ推定)
      const faceWidth = dist2d(leftEar, rightEar);

      return {
        nose: { x: nose.x, y: nose.y },
        faceWidth: Math.max(0.04, faceWidth),
        wrists: [
          { x: leftWrist.x, y: leftWrist.y },   // 左手首
          { x: rightWrist.x, y: rightWrist.y },  // 右手首
        ],
        shoulders: [
          { x: leftShoulder.x, y: leftShoulder.y },
          { x: rightShoulder.x, y: rightShoulder.y },
        ],
      };
    });

    // 各 HandLandmarker の手首を、最も近い Pose 手首にマッチング
    const usedPoseWrists = new Set(); // 同じ Pose 手首が二重使用されないように

    landmarksList.forEach((landmarks, handIdx) => {
      const handWrist = landmarks[0]; // HandLandmarker の手首

      let bestDist = Infinity;
      let bestPoseIdx = -1;

      for (let pi = 0; pi < poseInfos.length; pi++) {
        const pInfo = poseInfos[pi];
        for (let wi = 0; wi < pInfo.wrists.length; wi++) {
          const key = `${pi}-${wi}`;
          if (usedPoseWrists.has(key)) continue;

          const d = dist2d(handWrist, pInfo.wrists[wi]);
          if (d < bestDist) {
            bestDist = d;
            bestPoseIdx = pi;
          }
        }
      }

      // マッチング成功 (距離が合理的な範囲: 画面の15%以内)
      if (bestPoseIdx >= 0 && bestDist < 0.15) {
        const pInfo = poseInfos[bestPoseIdx];
        matches.set(handIdx, {
          poseIndex: bestPoseIdx,
          nose: pInfo.nose,
          faceWidth: pInfo.faceWidth,
          shoulders: pInfo.shoulders,
        });
      }
    });

    return matches;
  }

  update(detectResult, timestamp, videoWidth = 1280, videoHeight = 720) {
    const handsResult = detectResult?.hands;
    const posesResult = detectResult?.poses;
    const landmarksList = handsResult?.landmarks || [];
    const poseLandmarks = posesResult?.landmarks || [];

    // Pose から各人の顔情報を抽出 (デバッグ表示 & フォールバック用)
    const faces = [];
    for (const pose of poseLandmarks) {
      const nose = pose[0];
      const leftEar = pose[7];
      const rightEar = pose[8];
      const faceW = Math.max(0.04, dist2d(leftEar, rightEar));
      faces.push({ x: nose.x, y: nose.y, w: faceW });
    }

    // 手が画面内にない場合の初期化
    if (landmarksList.length === 0) {
      this.activeGesture = 'none';
      this.twoHandHeartHold = 0;
      this.handStates.clear();
      this.waveDetectors.forEach((d) => d.reset());
      this.currentMeasuredDistance = null;
      return {
        events: [],
        wavingPeopleCount: 0,
        wavingHandPositions: [],
        handsCount: 0,
        activeGesture: 'none',
        faces,
        poses: poseLandmarks,
        currentMeasuredRatio: null,
      };
    }

    // ★ 核心: HandLandmarker の手を PoseLandmarker の骨格にマッチング
    const handPoseMatches = this._matchHandsToPoses(landmarksList, poseLandmarks);

    const postLockDuration = CONFIG.gestures.exclusive?.postGestureLockMs || 400;

    // =========================================================================
    // 状態 A: 既にジェスチャーがアクティブな場合 (維持判定 & 他ジェスチャーの完全遮断)
    // =========================================================================

    // 1. ピースサイン維持中 (Peace Active)
    if (this.activeGesture === 'peace') {
      let isStillHolding = false;
      for (let i = 0; i < landmarksList.length; i++) {
        if (checkPeaceSign(landmarksList[i])) {
          isStillHolding = true;
          break;
        }
      }

      if (isStillHolding) {
        this.waveDetectors.forEach((d) => d.reset());
        this.waveLockUntil = timestamp + postLockDuration;
        return {
          events: [],
          wavingPeopleCount: 0,
          wavingHandPositions: [],
          handsCount: landmarksList.length,
          activeGesture: 'peace',
          faces,
          poses: poseLandmarks,
          currentMeasuredRatio: this.currentMeasuredDistance,
        };
      } else {
        this.activeGesture = 'none';
        this.waveLockUntil = timestamp + postLockDuration;
        this._resetAllHolds();
      }
    }

    // 2. 両手ハート維持中 (Heart Active)
    if (this.activeGesture === 'heart') {
      let isStillHolding = false;
      if (landmarksList.length >= 2) {
        for (let i = 0; i < landmarksList.length; i++) {
          for (let j = i + 1; j < landmarksList.length; j++) {
            if (checkTwoHandHeart(landmarksList[i], landmarksList[j])) {
              isStillHolding = true;
              break;
            }
          }
          if (isStillHolding) break;
        }
      }

      if (isStillHolding) {
        this.waveDetectors.forEach((d) => d.reset());
        this.waveLockUntil = timestamp + postLockDuration;
        return {
          events: [],
          wavingPeopleCount: 0,
          wavingHandPositions: [],
          handsCount: landmarksList.length,
          activeGesture: 'heart',
          faces,
          poses: poseLandmarks,
          currentMeasuredRatio: this.currentMeasuredDistance,
        };
      } else {
        this.activeGesture = 'none';
        this.twoHandHeartHold = 0;
        this.waveLockUntil = timestamp + postLockDuration;
      }
    }

    // =========================================================================
    // 状態 B: アクティブなジェスチャーがない場合 (新規ジェスチャーの判定)
    // 優先順位: 1. 両手ハート -> 2. 0.5秒静止ピース -> 3. 顔の近くでパーの手振り
    // =========================================================================
    const events = [];

    // --- 1. 両手ハート判定 ---
    if (CONFIG.enabledGestures.heart && landmarksList.length >= 2) {
      let heartCandidate = null;
      for (let i = 0; i < landmarksList.length; i++) {
        for (let j = i + 1; j < landmarksList.length; j++) {
          const h = checkTwoHandHeart(landmarksList[i], landmarksList[j]);
          if (h) {
            heartCandidate = h;
            break;
          }
        }
        if (heartCandidate) break;
      }

      if (heartCandidate) {
        this.twoHandHeartHold++;
        if (this.twoHandHeartHold >= CONFIG.gestures.heart.holdFramesRequired) {
          this.activeGesture = 'heart';
          this.waveLockUntil = timestamp + postLockDuration;
          this._resetAllHolds();
          this.waveDetectors.forEach((d) => d.reset());

          if (timestamp - this.lastTwoHandHeartTime > CONFIG.gestures.heart.cooldownMs) {
            this.lastTwoHandHeartTime = timestamp;
            events.push({
              type: 'heart',
              position: heartCandidate.position,
            });
          }

          return {
            events,
            wavingPeopleCount: 0,
            wavingHandPositions: [],
            handsCount: landmarksList.length,
            activeGesture: 'heart',
            faces,
            poses: poseLandmarks,
            currentMeasuredRatio: this.currentMeasuredDistance,
          };
        }
      } else {
        this.twoHandHeartHold = 0;
      }
    } else {
      this.twoHandHeartHold = 0;
    }

    // --- 2. ピースサイン判定 (0.5秒間静止キープで発動) ---
    if (CONFIG.enabledGestures.peace) {
      let activePeaceHandIdx = -1;
      let peaceEventData = null;

      landmarksList.forEach((landmarks, idx) => {
        const p = checkPeaceSign(landmarks);
        let state = this._getHandState(idx);

        if (p) {
          const curPos = p.position;

          if (state.peaceStartTime === 0) {
            state.peaceStartTime = timestamp;
            state.peaceStartPos = curPos;
          } else {
            const moveDist = dist2d(curPos, state.peaceStartPos);
            if (moveDist > CONFIG.gestures.peace.maxMovement) {
              state.peaceStartTime = timestamp;
              state.peaceStartPos = curPos;
            } else {
              const elapsed = timestamp - state.peaceStartTime;
              if (elapsed >= CONFIG.gestures.peace.holdDurationMs && !state.peaceTriggered) {
                state.peaceTriggered = true;
                activePeaceHandIdx = idx;
                peaceEventData = {
                  type: 'peace',
                  position: p.position,
                  tipIndex: p.tipIndex,
                  tipMiddle: p.tipMiddle,
                  handIndex: idx,
                };
              }
            }
          }
        } else {
          state.peaceStartTime = 0;
          state.peaceStartPos = null;
          state.peaceTriggered = false;
        }
      });

      if (peaceEventData) {
        this.activeGesture = 'peace';
        this.waveLockUntil = timestamp + postLockDuration;
        events.push(peaceEventData);

        this._resetOtherHandHolds(activePeaceHandIdx);
        this.waveDetectors.forEach((d) => d.reset());

        return {
          events,
          wavingPeopleCount: 0,
          wavingHandPositions: [],
          handsCount: landmarksList.length,
          activeGesture: 'peace',
          faces,
          poses: poseLandmarks,
          currentMeasuredRatio: this.currentMeasuredDistance,
        };
      }
    }

    // --- 3. 手を振る (バイバイ 👋 -> 虹色シャボン玉) ---
    if (!CONFIG.enabledGestures.wave || timestamp < this.waveLockUntil) {
      this.waveDetectors.forEach((d) => d.reset());
      return {
        events: [],
        wavingPeopleCount: 0,
        wavingHandPositions: [],
        handsCount: landmarksList.length,
        activeGesture: 'none',
        faces,
        poses: poseLandmarks,
        currentMeasuredRatio: this.currentMeasuredDistance,
      };
    }

    let wavingPeopleCount = 0;
    const wavingHandPositions = [];
    let minRatioFound = Infinity;

    landmarksList.forEach((landmarks, idx) => {
      let detector = this.waveDetectors.get(idx);
      if (!detector) {
        detector = new WaveDetector();
        this.waveDetectors.set(idx, detector);
      }

      const palmCenter = {
        x: (landmarks[0].x + landmarks[9].x) / 2,
        y: (landmarks[0].y + landmarks[9].y) / 2,
      };

      // ★ Pose マッチング結果から「この手のオーナーの顔」を取得
      const match = handPoseMatches.get(idx);

      let ownerFaceRatio = Infinity;
      const aspect = videoHeight / videoWidth;

      if (match) {
        // Pose が確定: この手は match.nose の人の手
        const dx = palmCenter.x - match.nose.x;
        const dy = (palmCenter.y - match.nose.y) * aspect;
        const correctedDist = Math.hypot(dx, dy);
        ownerFaceRatio = correctedDist / match.faceWidth;
      } else if (faces.length > 0) {
        // Pose マッチングが取れなかった場合のフォールバック: 最近の顔を使用
        for (const fc of faces) {
          const dx = palmCenter.x - fc.x;
          const dy = (palmCenter.y - fc.y) * aspect;
          const correctedDist = Math.hypot(dx, dy);
          const ratio = correctedDist / fc.w;
          if (ratio < ownerFaceRatio) {
            ownerFaceRatio = ratio;
          }
        }
      }

      if (ownerFaceRatio < minRatioFound) {
        minRatioFound = ownerFaceRatio;
      }

      // 条件 A: オーナーの顔との距離比率判定
      const maxRatio = CONFIG.gestures.wave.maxFaceHandRatio || 4.2;
      let isNearFace = true;

      if (faces.length > 0 || match) {
        isNearFace = (ownerFaceRatio <= maxRatio);
      } else {
        // 顔もPoseも取れない場合のフォールバック: 手首の高さで判定
        isNearFace = (landmarks[0].y <= (CONFIG.gestures.wave.maxWristY || 0.75));
      }

      if (!isNearFace) {
        return; // 自分の顔から遠い手はバイバイ判定から除外
      }

      // 条件 B: 垂直パーの手振り判定
      const isWaving = detector.update(landmarks, timestamp);

      if (isWaving) {
        wavingPeopleCount++;
        wavingHandPositions.push(palmCenter);
      }
    });

    this.currentMeasuredDistance = minRatioFound === Infinity ? null : minRatioFound;

    if (wavingHandPositions.length > 0) {
      this.activeGesture = 'wave';
    } else {
      this.activeGesture = 'none';
    }

    return {
      events: [],
      wavingPeopleCount,
      wavingHandPositions,
      handsCount: landmarksList.length,
      activeGesture: this.activeGesture,
      faces,
      poses: poseLandmarks,
      currentMeasuredRatio: this.currentMeasuredDistance,
    };
  }

  _getHandState(handIdx) {
    let state = this.handStates.get(handIdx);
    if (!state) {
      state = {
        peaceStartTime: 0,
        peaceStartPos: null,
        peaceTriggered: false,
      };
      this.handStates.set(handIdx, state);
    }
    return state;
  }

  _resetAllHolds() {
    this.handStates.forEach((st) => {
      st.peaceStartTime = 0;
      st.peaceStartPos = null;
      st.peaceTriggered = false;
    });
  }

  _resetOtherHandHolds(keepHandIdx) {
    this.handStates.forEach((st, idx) => {
      if (idx !== keepHandIdx) {
        st.peaceStartTime = 0;
        st.peaceStartPos = null;
        st.peaceTriggered = false;
      }
    });
  }
}
