/**
 * MediaPipe Tasks Vision Manager
 * HandLandmarker (手認識) & PoseLandmarker (全身骨格認識) の統合管理
 * PoseLandmarker で「どの頭にどの手が繋がっているか」を物理的に確定させる
 */

import { FilesetResolver, HandLandmarker, PoseLandmarker } from '../vendor/vision_bundle.mjs';
import { CONFIG } from './config.js';

export class MediaPipeManager {
  constructor() {
    this.handLandmarker = null;
    this.poseLandmarker = null;
    this.isReady = false;
    this.initError = null;
    this.lastVideoTime = -1;
  }

  async initialize(onProgress = () => {}) {
    try {
      onProgress('MediaPipe Wasm エンジンを準備中...');

      // 1. FilesetResolver のロード
      let vision = null;
      try {
        vision = await FilesetResolver.forVisionTasks('./wasm');
      } catch (localWasmErr) {
        console.warn('ローカル wasm の読み込みに失敗したため CDN から取得します:', localWasmErr);
        vision = await FilesetResolver.forVisionTasks(
          'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm'
        );
      }

      // 2. HandLandmarker のロード
      onProgress('手認識 AI モデル (HandLandmarker) を準備中...');
      const handModelPath = './models/hand_landmarker.task';
      try {
        this.handLandmarker = await HandLandmarker.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath: handModelPath,
            delegate: 'GPU',
          },
          runningMode: 'VIDEO',
          numHands: CONFIG.detection.maxHands,
          minHandDetectionConfidence: CONFIG.detection.minHandDetectionConfidence,
          minHandPresenceConfidence: CONFIG.detection.minHandPresenceConfidence,
          minTrackingConfidence: CONFIG.detection.minTrackingConfidence,
        });
      } catch (gpuHandErr) {
        console.warn('GPU 初期化失敗、CPU で再試行:', gpuHandErr);
        this.handLandmarker = await HandLandmarker.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath: handModelPath,
            delegate: 'CPU',
          },
          runningMode: 'VIDEO',
          numHands: CONFIG.detection.maxHands,
        });
      }

      // 3. PoseLandmarker (全身骨格認識) のロード
      onProgress('全身骨格認識 AI モデル (PoseLandmarker) を準備中...');
      const poseModelPath = './models/pose_landmarker_lite.task';
      try {
        this.poseLandmarker = await PoseLandmarker.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath: poseModelPath,
            delegate: 'GPU',
          },
          runningMode: 'VIDEO',
          numPoses: CONFIG.detection.maxPoses || 6,
          minPoseDetectionConfidence: CONFIG.detection.minPoseDetectionConfidence || 0.50,
          minPosePresenceConfidence: CONFIG.detection.minPosePresenceConfidence || 0.50,
          minTrackingConfidence: CONFIG.detection.minPoseTrackingConfidence || 0.50,
        });
      } catch (gpuPoseErr) {
        console.warn('PoseLandmarker GPU 初期化失敗、CPU で再試行:', gpuPoseErr);
        try {
          this.poseLandmarker = await PoseLandmarker.createFromOptions(vision, {
            baseOptions: {
              modelAssetPath: poseModelPath,
              delegate: 'CPU',
            },
            runningMode: 'VIDEO',
            numPoses: CONFIG.detection.maxPoses || 6,
            minPoseDetectionConfidence: CONFIG.detection.minPoseDetectionConfidence || 0.50,
          });
        } catch (cpuPoseErr) {
          console.warn('PoseLandmarker の初期化に失敗しました (フォールバック稼働):', cpuPoseErr);
          this.poseLandmarker = null;
        }
      }

      this.isReady = true;
      onProgress('AI モデルの準備が完了しました！');
      return true;
    } catch (err) {
      console.error('MediaPipe 初期化エラー:', err);
      this.initError = err;
      throw err;
    }
  }

  /**
   * ビデオフレームから最新の手・ポーズの検出結果を取得
   */
  detect(video, timestamp) {
    if (!this.isReady || video.readyState < 2) {
      return null;
    }

    const now = timestamp || performance.now();
    if (now === this.lastVideoTime) {
      return null;
    }
    this.lastVideoTime = now;

    let handsResult = null;
    let posesResult = null;

    if (this.handLandmarker) {
      try {
        handsResult = this.handLandmarker.detectForVideo(video, now);
      } catch (e) {
        console.warn('HandLandmarker 推論エラー:', e);
      }
    }

    if (this.poseLandmarker) {
      try {
        posesResult = this.poseLandmarker.detectForVideo(video, now);
      } catch (e) {
        console.warn('PoseLandmarker 推論エラー:', e);
      }
    }

    return {
      hands: handsResult,
      poses: posesResult,
    };
  }
}
