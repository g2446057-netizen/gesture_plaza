/**
 * Gesture Plaza - Configuration & Constants
 * 3大コアジェスチャー (パーで手を振るシャボン玉, 0.5秒静止ピース落雷, 両手ハート)
 */

export const CONFIG = {
  // カメラ設定
  camera: {
    targetWidth: 1280,
    targetHeight: 720,
    frameRate: 30,
  },

  // MediaPipe 手・骨格認識設定
  detection: {
    maxHands: 6,
    minHandDetectionConfidence: 0.5,
    minHandPresenceConfidence: 0.5,
    minTrackingConfidence: 0.5,

    // 全身骨格認識 (PoseLandmarker Lite)
    maxPoses: 6,
    minPoseDetectionConfidence: 0.50,
    minPosePresenceConfidence: 0.50,
    minPoseTrackingConfidence: 0.50,
  },

  // 各ジェスチャーの有効/無効トグル
  enabledGestures: {
    wave: true,      // 手を振る (虹色シャボン玉)
    peace: true,     // ピース (避雷針落雷)
    heart: true,     // 両手ハート
  },

  // ジェスチャー判定設定
  gestures: {
    // 1. 手を振る (Wave -> 虹色シャボン玉)
    wave: {
      maxFaceHandRatio: 5.4,         // 顔の横幅に対する手の最大許容距離比率 (手前・奥の体格差を完全吸収、スライダーで調整可能)
      maxWristY: 0.75,               // 手首の許容高さ (肩〜胸の高さ)
      historyLength: 20,
      minReversals: 2,               // 2回の切り返し (左右往復)
      minSwingRatio: 0.13,           // パタパタ振りの左右振幅 (手のひらサイズに対して13%以上の振れ幅で反応)
      minXDisplacement: 0.012,       // 横スライド振りの左右ストローク (画面の1.2%以上)
      minVelocity: 0.0010,           // 最小速度
      activeDecayMs: 450,            // 手を振っている間途切れない滑らかな余韻
    },

    // 2. ピースサイン (Peace -> 避雷針落雷 ⚡️)
    peace: {
      holdDurationMs: 500,           // ピースのポーズをとって0.5秒静止してからアニメーションを一度表示
      maxMovement: 0.1,            // 0.5秒間の指先の最大許容移動量 (静止判定)
      fingerSpreadMin: 0.035,
    },

    // 3. 両手ハート (Two-hand Heart)
    heart: {
      holdFramesRequired: 6,
      maxTipDistance: 0.12,
      minWristDistance: 0.12,
      cooldownMs: 1500,
    },

    // 単一ジェスチャー排他制御 (Exclusive Gesture Management)
    exclusive: {
      postGestureLockMs: 400,        // ジェスチャー解除後の手振り誤爆を防ぐロック時間(ms)
    },
  },

  // パーティクル設定
  particles: {
    // 1階・3階の手振りが重なったときの冬演出（秒）
    winter: {
      snowfallSeconds: 5,      // 雪が降る
      accumulationSeconds: 3, // 雪が画面下に積もる
      formationSeconds: 2,    // 積もった雪の上で雪だるまができる
      holdSeconds: 5,         // 完成後、フェードアウトを始めるまで
      fadeOutSeconds: 1,      // 雪と雪だるまが消えるまで
    },

    // 虹色シャボン玉 (手を振る用)
    bubbles: {
      baseSpawnRate: 3,
      maxTotal: 180,
      wobbleSpeed: 0.04,
    },

    // 避雷針落雷 (ピース用)
    lightning: {
      strikeDuration: 0.65,          // 落雷の持続時間
      flashIntensity: 0.45,          // 画面全体の一瞬の白フラッシュ強度
      sparkCount: 35,
    },

    // 両手ハート (大粒ハート浮遊)
    hearts: {
      burstCount: 16,
      floatSpeedMin: 1.2,
      floatSpeedMax: 2.8,
      spreadX: 2.5,
      wobbleSpeed: 0.05,
    },
  },

  debug: {
    showLandmarks: false,
    showFPS: true,
  },

  performance: {
    enableGlowEffects: true,
  }
};
