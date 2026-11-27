/**
 * Gesture Plaza - Configuration & Constants
 * 厳選された3大コアジェスチャー (パーで手を振るシャボン玉, 避雷針ピース落雷, 両手ハート)
 * 滞在時間最長の人（Primary Person）1名のみをアニメーション対象に限定
 */

export const CONFIG = {
  // カメラ設定
  camera: {
    targetWidth: 1280,
    targetHeight: 720,
    frameRate: 30,
  },

  // MediaPipe 手・顔認識設定
  detection: {
    maxHands: 6,
    minHandDetectionConfidence: 0.65,
    minHandPresenceConfidence: 0.65,
    minTrackingConfidence: 0.65,

    // 顔認識 (BlazeFace Short Range)
    minFaceDetectionConfidence: 0.55,
  },

  // 代表人物 (滞在時間最長の人) の追跡設定
  primaryUser: {
    maxFaceMatchDistance: 0.22,      // フレーム間顔マッチングの最大距離 (正規化)
    faceLostTimeoutMs: 1500,         // 顔が一時的に隠れても追跡を保持する猶予時間(ms)
    maxHandChestDistance: 0.55,      // 顔(胸元)と手の最大許容距離
    bodyWidthRatio: 2.8,             // 顔の幅に対する体の推定横幅比率
  },

  // ジェスチャー判定設定
  gestures: {
    // 1. 手を振る (Wave -> 虹色シャボン玉) - 完全な「パー」の手のひらでのみ反応
    wave: {
      maxWristY: 0.60,               // 手首が肩〜胸の高さ以上 (画面の60%より上) にあること
      historyLength: 22,
      minReversals: 2,               // 2回の切り返し (左右往復) で素早く反応
      minDisplacement: 0.040,        // 自然なバイバイのストローク (画面幅の4.0%以上)
      minVelocity: 0.0025,           // 最小速度
      activeDecayMs: 220,            // 手を振っている間途切れない滑らかな余韻
    },

    // 2. ピースサイン (Peace -> 避雷針落雷 ⚡️)
    peace: {
      holdFramesRequired: 5,         // 約0.16秒キープで発動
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
      postGestureLockMs: 450,        // ジェスチャー解除後に手を下ろす動作による手振り誤爆を防ぐロック時間(ms)
    },
  },

  // パーティクル設定
  particles: {
    // 虹色シャボン玉 (手を振る用)
    bubbles: {
      baseSpawnRate: 3,
      multiBonusRate: 6,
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
    showFaceBox: false,              // 代表人物の顔枠と滞在時間を表示
  },

  performance: {
    enableGlowEffects: true,
  }
};

performance: {
  enableGlowEffects: true,
  }
};
