/**
 * Person Tracker & Gesture State Manager
 * - 顔認識による滞在時間計測 (Stay Duration Tracking)
 * - 滞在時間最長の人 (Primary Person) 1名のみを選定
 * - 代表者の顔から繋がっている手のみを抽出し、ジェスチャーアニメーションを適用
 * - 指ハートは完全削除。3大ジェスチャー (パーの手振り, 避雷針ピース, 両手ハート) の排他制御
 */

import { CONFIG } from './config.js';
import {
  dist2d,
  checkPeaceSign,
  checkTwoHandHeart,
  isOpenHandForWave,
  WaveDetector,
} from './gesture-detector.js';

/**
 * 顔の滞在時間をフレーム間で追跡するトラッカー
 */
class FaceStayTracker {
  constructor() {
    this.tracks = new Map(); // id -> { id, cx, cy, w, h, firstSeen, lastSeen, stayDuration, missedFrames }
    this.nextId = 1;
  }

  update(faceDetections, timestamp, videoWidth = 1280, videoHeight = 720) {
    const rawFaces = [];
    if (faceDetections && faceDetections.detections) {
      for (const d of faceDetections.detections) {
        const box = d.boundingBox;
        if (!box) continue;
        const normW = box.width / videoWidth;
        const normH = box.height / videoHeight;
        const cx = (box.originX + box.width / 2) / videoWidth;
        const cy = (box.originY + box.height / 2) / videoHeight;
        rawFaces.push({ cx, cy, w: normW, h: normH });
      }
    }

    const matchedTrackIds = new Set();
    const maxMatchDist = CONFIG.primaryUser?.maxFaceMatchDistance || 0.22;

    // 既存トラックと検出顔を最近傍マッチング
    for (const rf of rawFaces) {
      let bestTrackId = null;
      let bestDist = Infinity;

      for (const [id, tr] of this.tracks.entries()) {
        if (matchedTrackIds.has(id)) continue;
        const d = dist2d(rf, { x: tr.cx, y: tr.cy });
        if (d < maxMatchDist && d < bestDist) {
          bestDist = d;
          bestTrackId = id;
        }
      }

      if (bestTrackId !== null) {
        matchedTrackIds.add(bestTrackId);
        const tr = this.tracks.get(bestTrackId);
        tr.cx = tr.cx * 0.65 + rf.cx * 0.35; // 平滑化
        tr.cy = tr.cy * 0.65 + rf.cy * 0.35;
        tr.w = tr.w * 0.65 + rf.w * 0.35;
        tr.h = tr.h * 0.65 + rf.h * 0.35;
        tr.lastSeen = timestamp;
        tr.stayDuration = timestamp - tr.firstSeen;
        tr.missedFrames = 0;
      } else {
        // 新規人物トラック
        const newId = this.nextId++;
        this.tracks.set(newId, {
          id: newId,
          cx: rf.cx,
          cy: rf.cy,
          w: rf.w,
          h: rf.h,
          firstSeen: timestamp,
          lastSeen: timestamp,
          stayDuration: 0,
          missedFrames: 0,
        });
        matchedTrackIds.add(newId);
      }
    }

    // 未検出トラックのカウント増加 & タイムアウト削除
    const timeout = CONFIG.primaryUser?.faceLostTimeoutMs || 1500;
    for (const [id, tr] of this.tracks.entries()) {
      if (!matchedTrackIds.has(id)) {
        tr.missedFrames++;
        if (timestamp - tr.lastSeen > timeout) {
          this.tracks.delete(id);
        }
      }
    }

    // 現在画面内に存在している顔 (missedFrames <= 3) の中で滞在時間最長の人を選定
    let primaryFace = null;
    let maxDuration = -1;

    for (const tr of this.tracks.values()) {
      if (tr.missedFrames <= 3 && tr.stayDuration > maxDuration) {
        maxDuration = tr.stayDuration;
        primaryFace = tr;
      }
    }

    return {
      allFaces: Array.from(this.tracks.values()),
      primaryFace,
    };
  }
}

export class PersonTracker {
  constructor() {
    this.faceTracker = new FaceStayTracker();
    this.waveDetectors = new Map(); // handIndex -> WaveDetector
    this.handStates = new Map();    // handIndex -> { peaceHold, peaceTriggered }
    this.twoHandHeartHold = 0;
    this.lastTwoHandHeartTime = 0;

    // 排他制御ステートマシン
    this.activeGesture = 'none';    // 'none' | 'peace' | 'heart' | 'wave'
    this.activeHandIndex = null;
    this.waveLockUntil = 0;         // ポーズ解除後の手振り誤爆ブロック時刻
    this.peaceLossFrames = 0;       // ピース維持のデバウンスカウンタ
  }

  update(detectResult, timestamp, videoWidth = 1280, videoHeight = 720) {
    // 1. 顔認識の更新と「滞在時間最長の人 (Primary Face)」の選定
    const faceResult = detectResult?.faces;
    const { allFaces, primaryFace } = this.faceTracker.update(
      faceResult,
      timestamp,
      videoWidth,
      videoHeight
    );

    const handsResult = detectResult?.hands;
    const allLandmarksList = handsResult?.landmarks || [];

    // 手または代表人物がいない場合の初期化
    if (allLandmarksList.length === 0 || !primaryFace) {
      this.activeGesture = 'none';
      this.activeHandIndex = null;
      this.twoHandHeartHold = 0;
      this.peaceLossFrames = 0;
      this.handStates.clear();
      this.waveDetectors.forEach((d) => d.reset());
      return {
        events: [],
        wavingPeopleCount: 0,
        wavingHandPositions: [],
        handsCount: allLandmarksList.length,
        activeGesture: 'none',
        primaryFace,
        allFaces,
      };
    }

    // 2. 代表人物 (Primary Face) から繋がっている手のみを抽出 (Face-to-Hand Association)
    const primaryHandLandmarks = this._filterHandsForPrimaryFace(
      allLandmarksList,
      primaryFace,
      allFaces
    );

    const postLockDuration = CONFIG.gestures.exclusive?.postGestureLockMs || 450;

    // 代表人物の手が見つからない場合
    if (primaryHandLandmarks.length === 0) {
      if (this.activeGesture !== 'none') {
        this.activeGesture = 'none';
        this.activeHandIndex = null;
        this.waveLockUntil = timestamp + postLockDuration;
      }
      return {
        events: [],
        wavingPeopleCount: 0,
        wavingHandPositions: [],
        handsCount: 0,
        activeGesture: 'none',
        primaryFace,
        allFaces,
      };
    }

    // =========================================================================
    // 状態 A: 既にジェスチャーがアクティブな場合 (維持判定 & 他ジェスチャーの完全遮断)
    // =========================================================================

    // 1. ピースサイン維持中 (Peace Active)
    if (this.activeGesture === 'peace') {
      let isStillHolding = false;
      for (let i = 0; i < primaryHandLandmarks.length; i++) {
        if (checkPeaceSign(primaryHandLandmarks[i])) {
          isStillHolding = true;
          this.activeHandIndex = i;
          break;
        }
      }

      if (isStillHolding) {
        this.peaceLossFrames = 0;
        // ピースを維持している間は他ジェスチャーやバブルを完全遮断
        this.waveDetectors.forEach((d) => d.reset());
        this.waveLockUntil = timestamp + postLockDuration;
        return {
          events: [],
          wavingPeopleCount: 0,
          wavingHandPositions: [],
          handsCount: primaryHandLandmarks.length,
          activeGesture: 'peace',
          primaryFace,
          allFaces,
        };
      } else {
        this.peaceLossFrames++;
        if (this.peaceLossFrames < 6) {
          this.waveDetectors.forEach((d) => d.reset());
          this.waveLockUntil = timestamp + postLockDuration;
          return {
            events: [],
            wavingPeopleCount: 0,
            wavingHandPositions: [],
            handsCount: primaryHandLandmarks.length,
            activeGesture: 'peace',
            primaryFace,
            allFaces,
          };
        }

        this.activeGesture = 'none';
        this.activeHandIndex = null;
        this.peaceLossFrames = 0;
        this.waveLockUntil = timestamp + postLockDuration;
        this._resetAllHolds();
      }
    }

    // 2. 両手ハート維持中 (Heart Active)
    if (this.activeGesture === 'heart') {
      let isStillHolding = false;
      if (primaryHandLandmarks.length >= 2) {
        for (let i = 0; i < primaryHandLandmarks.length; i++) {
          for (let j = i + 1; j < primaryHandLandmarks.length; j++) {
            if (checkTwoHandHeart(primaryHandLandmarks[i], primaryHandLandmarks[j])) {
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
          handsCount: primaryHandLandmarks.length,
          activeGesture: 'heart',
          primaryFace,
          allFaces,
        };
      } else {
        this.activeGesture = 'none';
        this.twoHandHeartHold = 0;
        this.waveLockUntil = timestamp + postLockDuration;
      }
    }

    // =========================================================================
    // 状態 B: アクティブなジェスチャーがない場合 (新規ジェスチャーの判定)
    // 優先順位: 1. 両手ハート -> 2. ピース -> 3. パーで手を振る (バイバイ)
    // =========================================================================
    const events = [];

    // --- 1. 両手ハート判定 ---
    if (primaryHandLandmarks.length >= 2) {
      let heartCandidate = null;
      for (let i = 0; i < primaryHandLandmarks.length; i++) {
        for (let j = i + 1; j < primaryHandLandmarks.length; j++) {
          const h = checkTwoHandHeart(primaryHandLandmarks[i], primaryHandLandmarks[j]);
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
            handsCount: primaryHandLandmarks.length,
            activeGesture: 'heart',
            primaryFace,
            allFaces,
          };
        }
      } else {
        this.twoHandHeartHold = Math.max(0, this.twoHandHeartHold - 1);
      }
    } else {
      this.twoHandHeartHold = 0;
    }

    // --- 2. ピースサイン判定 ---
    let peaceTarget = null;
    let peaceHandIdx = -1;

    for (let i = 0; i < primaryHandLandmarks.length; i++) {
      const p = checkPeaceSign(primaryHandLandmarks[i]);
      if (p) {
        peaceTarget = p;
        peaceHandIdx = i;
        break;
      }
    }

    if (peaceTarget) {
      let state = this._getHandState(peaceHandIdx);
      state.peaceHold++;

      const wd = this.waveDetectors.get(peaceHandIdx);
      if (wd) wd.reset();

      if (state.peaceHold >= CONFIG.gestures.peace.holdFramesRequired) {
        this.activeGesture = 'peace';
        this.activeHandIndex = peaceHandIdx;
        this.peaceLossFrames = 0;
        this.waveLockUntil = timestamp + postLockDuration;

        state.peaceTriggered = true;
        events.push({
          type: 'peace',
          position: peaceTarget.position,
          tipIndex: peaceTarget.tipIndex,
          tipMiddle: peaceTarget.tipMiddle,
          handIndex: peaceHandIdx,
        });

        this._resetOtherHandHolds(peaceHandIdx);
        this.waveDetectors.forEach((d) => d.reset());

        return {
          events,
          wavingPeopleCount: 0,
          wavingHandPositions: [],
          handsCount: primaryHandLandmarks.length,
          activeGesture: 'peace',
          primaryFace,
          allFaces,
        };
      }
    } else {
      this.handStates.forEach((st) => {
        st.peaceHold = Math.max(0, st.peaceHold - 1);
      });
    }

    // --- 3. 手を振る (バイバイ 👋 -> 虹色シャボン玉) ---
    // ポーズ解除直後のクールダウン中は手振りを完全遮断
    if (timestamp < this.waveLockUntil) {
      this.waveDetectors.forEach((d) => d.reset());
      return {
        events: [],
        wavingPeopleCount: 0,
        wavingHandPositions: [],
        handsCount: primaryHandLandmarks.length,
        activeGesture: 'none',
        primaryFace,
        allFaces,
      };
    }

    let wavingPeopleCount = 0;
    const wavingHandPositions = [];

    primaryHandLandmarks.forEach((landmarks, idx) => {
      let detector = this.waveDetectors.get(idx);
      if (!detector) {
        detector = new WaveDetector();
        this.waveDetectors.set(idx, detector);
      }

      // 「手をパーにしている時」にのみ反応する厳格バイバイ判定
      const isWaving = detector.update(landmarks, timestamp);

      if (isWaving) {
        wavingPeopleCount = 1;
        const palmCenter = {
          x: (landmarks[0].x + landmarks[9].x) / 2,
          y: (landmarks[0].y + landmarks[9].y) / 2,
        };
        wavingHandPositions.push(palmCenter);
      }
    });

    if (wavingHandPositions.length > 0) {
      this.activeGesture = 'wave';
    } else {
      this.activeGesture = 'none';
    }

    return {
      events: [],
      wavingPeopleCount,
      wavingHandPositions,
      handsCount: primaryHandLandmarks.length,
      activeGesture: this.activeGesture,
      primaryFace,
      allFaces,
    };
  }

  /**
   * 検出された手の中から、滞在時間最長の人 (primaryFace) に紐づく手のみを抽出
   */
  _filterHandsForPrimaryFace(allLandmarksList, primaryFace, allFaces) {
    if (!primaryFace || allLandmarksList.length === 0) return [];

    // 代表人物の胸元アンカー位置
    const primaryChest = {
      x: primaryFace.cx,
      y: primaryFace.cy + primaryFace.h * 1.5,
    };

    const maxChestDist = CONFIG.primaryUser?.maxHandChestDistance || 0.55;
    const primaryHands = [];

    for (const landmarks of allLandmarksList) {
      const wrist = landmarks[0];
      const palm = {
        x: (landmarks[0].x + landmarks[9].x) / 2,
        y: (landmarks[0].y + landmarks[9].y) / 2,
      };

      // 手と代表人物の胸元との距離
      const distToPrimary = dist2d(palm, primaryChest);
      if (distToPrimary > maxChestDist) {
        continue; // 代表人物から遠すぎる手は除外
      }

      // 画面内に複数人がいる場合、この手が「他の誰かの顔」により近くないかチェック
      let belongsToPrimary = true;
      for (const otherFace of allFaces) {
        if (otherFace.id === primaryFace.id) continue;
        const otherChest = {
          x: otherFace.cx,
          y: otherFace.cy + otherFace.h * 1.5,
        };
        const distToOther = dist2d(palm, otherChest);
        if (distToOther < distToPrimary) {
          belongsToPrimary = false; // 他の人物の手であるため除外
          break;
        }
      }

      if (belongsToPrimary) {
        primaryHands.push(landmarks);
        if (primaryHands.length >= 2) break; // 1人の人物の手は最大2本
      }
    }

    return primaryHands;
  }

  _getHandState(handIdx) {
    let state = this.handStates.get(handIdx);
    if (!state) {
      state = {
        peaceHold: 0,
        peaceTriggered: false,
      };
      this.handStates.set(handIdx, state);
    }
    return state;
  }

  _resetAllHolds() {
    this.handStates.forEach((st) => {
      st.peaceHold = 0;
      st.peaceTriggered = false;
    });
  }

  _resetOtherHandHolds(keepHandIdx) {
    this.handStates.forEach((st, idx) => {
      if (idx !== keepHandIdx) {
        st.peaceHold = 0;
        st.peaceTriggered = false;
      }
    });
  }
}
