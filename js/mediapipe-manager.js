/**
 * MediaPipe Tasks Vision Manager
 * HandLandmarker (手認識) & FaceDetector (顔認識・滞在時間計測用) の統合管理
 */

import { FilesetResolver, HandLandmarker, FaceDetector } from '../vendor/vision_bundle.mjs';
import { CONFIG } from './config.js';

export class MediaPipeManager {
  constructor() {
    this.handLandmarker = null;
    this.faceDetector = null;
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

      // 3. FaceDetector (顔認識) のロード
      onProgress('顔認識 AI モデル (FaceDetector) を準備中...');
      const faceModelPath = './models/blaze_face_short_range.tflite';
      try {
        this.faceDetector = await FaceDetector.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath: faceModelPath,
            delegate: 'GPU',
          },
          runningMode: 'VIDEO',
          minDetectionConfidence: CONFIG.detection.minFaceDetectionConfidence,
        });
      } catch (gpuFaceErr) {
        console.warn('FaceDetector GPU 初期化失敗、CPU で再試行:', gpuFaceErr);
        this.faceDetector = await FaceDetector.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath: faceModelPath,
            delegate: 'CPU',
          },
          runningMode: 'VIDEO',
          minDetectionConfidence: CONFIG.detection.minFaceDetectionConfidence,
        });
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
   * ビデオフレームから最新の手と顔の検出結果を取得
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
    let facesResult = null;

    if (this.handLandmarker) {
      try {
        handsResult = this.handLandmarker.detectForVideo(video, now);
      } catch (e) {
        console.warn('HandLandmarker 推論エラー:', e);
      }
    }

    if (this.faceDetector) {
      try {
        facesResult = this.faceDetector.detectForVideo(video, now);
      } catch (e) {
        console.warn('FaceDetector 推論エラー:', e);
      }
    }

    return {
      hands: handsResult,
      faces: facesResult,
    };
  }
}
