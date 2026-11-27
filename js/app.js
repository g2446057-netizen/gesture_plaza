/**
 * Gesture Plaza - Main Application Orchestrator
 * 4つのコアジェスチャー (手を振る、ピース、両手ハート、指ハート) に特化した高速・高精度版
 */

import { CONFIG } from './config.js';
import { MediaPipeManager } from './mediapipe-manager.js';
import { PersonTracker } from './person-tracker.js';
import { Renderer } from './renderer.js';

class App {
  constructor() {
    this.video = document.getElementById('webcam-video');
    this.canvas = document.getElementById('animation-canvas');

    // 操作ボタン
    this.btnToggleCamera = document.getElementById('btn-toggle-camera');
    this.btnToggleFullscreen = document.getElementById('btn-toggle-fullscreen');
    this.btnToggleDebug = document.getElementById('btn-toggle-debug');

    this.errorMessageContainer = document.getElementById('error-message-container');
    this.loadingOverlay = document.getElementById('loading-overlay');
    this.loadingText = document.getElementById('loading-text');
    this.stagePlaceholder = document.getElementById('stage-placeholder');

    this.mediaPipeManager = new MediaPipeManager();
    this.personTracker = new PersonTracker();
    this.renderer = new Renderer(this.canvas);

    this.stream = null;
    this.isRunning = false;
    this.animationFrameId = null;

    this.initEventListeners();
    this.handleResize();
  }

  initEventListeners() {
    this.btnToggleCamera.addEventListener('click', () => {
      if (this.isRunning) {
        this.stopCamera();
      } else {
        this.startCamera();
      }
    });

    this.btnToggleFullscreen.addEventListener('click', () => {
      this.toggleFullscreen();
    });

    document.addEventListener('fullscreenchange', () => {
      const isFs = !!document.fullscreenElement;
      this.btnToggleFullscreen.innerHTML = isFs
        ? '<span class="btn-icon">🗗</span> 解除'
        : '<span class="btn-icon">⛶</span> 全画面';
      this.btnToggleFullscreen.classList.toggle('active', isFs);
      this.handleResize();
    });

    this.btnToggleDebug.addEventListener('click', () => {
      CONFIG.debug.showLandmarks = !CONFIG.debug.showLandmarks;
      this.btnToggleDebug.classList.toggle('active', CONFIG.debug.showLandmarks);
      this.btnToggleDebug.textContent = CONFIG.debug.showLandmarks
        ? '🐛 デバッグ: ON'
        : '🐛 デバッグ: OFF';
    });

    window.addEventListener('resize', () => this.handleResize());
  }

  toggleFullscreen() {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch((err) => {
        console.warn('全画面表示エラー:', err);
      });
    } else {
      if (document.exitFullscreen) {
        document.exitFullscreen().catch((err) => {
          console.warn('全画面解除エラー:', err);
        });
      }
    }
  }

  handleResize() {
    const width = window.innerWidth;
    const height = window.innerHeight;
    const vw = this.video ? this.video.videoWidth : 1280;
    const vh = this.video ? this.video.videoHeight : 720;
    this.renderer.updateDimensions(width, height, vw, vh);
  }

  async startCamera() {
    this.hideError();

    try {
      if (!this.mediaPipeManager.isReady) {
        this.showLoading('AIモデルを準備中...');
        await this.mediaPipeManager.initialize((msg) => {
          this.loadingText.textContent = msg;
        });
        this.hideLoading();
      }

      const constraints = {
        video: {
          width: { ideal: CONFIG.camera.targetWidth },
          height: { ideal: CONFIG.camera.targetHeight },
          frameRate: { ideal: CONFIG.camera.frameRate },
          facingMode: 'user',
        },
        audio: false,
      };

      this.stream = await navigator.mediaDevices.getUserMedia(constraints);
      this.video.srcObject = this.stream;

      await new Promise((resolve) => {
        this.video.onloadedmetadata = () => {
          this.video.play();
          resolve();
        };
      });

      this.handleResize();

      this.isRunning = true;
      if (this.stagePlaceholder) this.stagePlaceholder.classList.add('hidden');

      this.btnToggleCamera.innerHTML = '<span class="btn-icon">⏹</span> カメラ停止';
      this.btnToggleCamera.classList.add('active');

      this.startLoop();
    } catch (err) {
      console.error('カメラ起動またはモデル読み込みエラー:', err);
      this.hideLoading();

      let userMsg = 'カメラまたは認識モデルの起動に失敗しました。';
      if (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError') {
        userMsg = 'カメラへのアクセスが拒否されました。ブラウザのアドレスバーのカメラアイコンから許可してください。';
      } else if (err.name === 'NotFoundError' || err.name === 'DevicesNotFoundError') {
        userMsg = '利用可能なカメラデバイスが見つかりませんでした。Webカメラが接続されているか確認してください。';
      } else if (err.name === 'NotReadableError' || err.name === 'TrackStartError') {
        userMsg = 'カメラが他のアプリケーションで使用されている可能性があります。';
      } else if (err.message) {
        userMsg = `エラー詳細: ${err.message}`;
      }

      this.showError(userMsg);
    }
  }

  stopCamera() {
    this.isRunning = false;
    if (this.animationFrameId) {
      cancelAnimationFrame(this.animationFrameId);
      this.animationFrameId = null;
    }

    if (this.stream) {
      this.stream.getTracks().forEach((track) => track.stop());
      this.stream = null;
    }

    this.video.srcObject = null;
    if (this.stagePlaceholder) this.stagePlaceholder.classList.remove('hidden');
    this.renderer.clearAll();

    this.btnToggleCamera.innerHTML = '<span class="btn-icon">▶</span> カメラ開始';
    this.btnToggleCamera.classList.remove('active');
  }

  startLoop() {
    let lastTime = performance.now();

    const loop = (timestamp) => {
      if (!this.isRunning) return;

      const dt = (timestamp - lastTime) / 1000;
      lastTime = timestamp;

      const vw = this.video.videoWidth || 1280;
      const vh = this.video.videoHeight || 720;
      this.renderer.updateDimensions(window.innerWidth, window.innerHeight, vw, vh);

      // 手のランドマーク推論 (超高速)
      const handsResult = this.mediaPipeManager.detect(this.video, timestamp);

      // 4大ジェスチャーの判定 (静止キープフィルター付き)
      const result = this.personTracker.update(handsResult, timestamp);

      // アニメーション発動
      if (result.events.length > 0) {
        this.renderer.handleEvents(result.events);
      }

      // 描画
      this.renderer.render(
        result.wavingHandPositions,
        result.wavingPeopleCount,
        handsResult,
        dt
      );

      this.animationFrameId = requestAnimationFrame(loop);
    };

    this.animationFrameId = requestAnimationFrame(loop);
  }

  showLoading(text) {
    this.loadingText.textContent = text;
    this.loadingOverlay.classList.remove('hidden');
  }

  hideLoading() {
    this.loadingOverlay.classList.add('hidden');
  }

  showError(msg) {
    this.errorMessageContainer.textContent = msg;
    this.errorMessageContainer.classList.remove('hidden');
  }

  hideError() {
    this.errorMessageContainer.textContent = '';
    this.errorMessageContainer.classList.add('hidden');
  }
}

window.addEventListener('DOMContentLoaded', () => {
  new App();
});
