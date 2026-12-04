/**
 * Gesture Plaza - Main Application Orchestrator
 * 4つのコアジェスチャー (手を振る、ピース、両手ハート、指ハート) に特化した高速・高精度版
 */

import { CONFIG } from './config.js';
import { MediaPipeManager } from './mediapipe-manager.js';
import { PersonTracker } from './person-tracker.js';
import { Renderer } from './renderer.js';
import { WaveSync } from './wave-sync.js';

class App {
  constructor() {
    this.video = document.getElementById('webcam-video');
    this.canvas = document.getElementById('animation-canvas');

    // 操作ボタン
    this.btnToggleCamera = document.getElementById('btn-toggle-camera');
    this.cameraSelect = document.getElementById('camera-select');
    this.btnToggleFullscreen = document.getElementById('btn-toggle-fullscreen');
    this.btnToggleDebug = document.getElementById('btn-toggle-debug');
    this.btnToggleMenu = document.getElementById('btn-toggle-menu');
    this.btnCloseMenu = document.getElementById('btn-close-menu');
    this.gestureMenuPanel = document.getElementById('gesture-menu-panel');

    // メニュー内設定UI
    this.sliderFaceHandDist = document.getElementById('slider-face-hand-dist');
    this.labelDistanceVal = document.getElementById('label-distance-val');
    this.labelCurrentLiveDist = document.getElementById('label-current-live-dist');
    this.toggleButtons = document.querySelectorAll('.btn-toggle[data-gesture]');

    this.errorMessageContainer = document.getElementById('error-message-container');
    this.loadingOverlay = document.getElementById('loading-overlay');
    this.loadingText = document.getElementById('loading-text');
    this.stagePlaceholder = document.getElementById('stage-placeholder');

    this.mediaPipeManager = new MediaPipeManager();
    this.personTracker = new PersonTracker();
    this.renderer = new Renderer(this.canvas);
    this.waveSync = this.setupWaveSync();

    this.stream = null;
    this.isRunning = false;
    this.animationFrameId = null;

    this.initEventListeners();
    this.handleResize();
  }

  setupWaveSync() {
    const params = new URLSearchParams(window.location.search);
    const floor = params.get('floor');
    if (!['1', '3'].includes(floor)) return null;

    const status = document.getElementById('wave-sync-status');
    const showStatus = (message) => {
      status.textContent = `${floor}階 · ${message}`;
    };
    const token = new URLSearchParams(window.location.hash.slice(1)).get('token') || '';
    let url;
    try {
      url = new URL(params.get('relay') ?? 'ws://localhost:8080/sync');
      const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
      if ((url.protocol !== 'wss:' && !(url.protocol === 'ws:' && loopback)) ||
          url.href.includes('#') || url.username || url.password) {
        throw new Error('Invalid relay protocol');
      }
    } catch {
      showStatus('接続先を確認');
      return null;
    }

    return new WaveSync(url.href, floor, token, () => {
      if (this.isRunning) this.renderer.startWinter();
    }, showStatus);
  }

  initEventListeners() {
    this.btnToggleCamera.addEventListener('click', () => {
      if (this.isRunning) {
        this.stopCamera();
      } else {
        this.startCamera();
      }
    });

    this.cameraSelect.addEventListener('change', async () => {
      if (!this.cameraSelect.value || !this.isRunning) return;
      this.stopCamera();
      await this.startCamera();
    });

    // 接続・切断されたカメラを選択肢へ反映
    navigator.mediaDevices?.addEventListener?.('devicechange', () => {
      this.refreshCameraList();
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
        ? 'デバッグ: ON'
        : 'デバッグ: OFF';
    });

    // メニュー開閉
    this.btnToggleMenu.addEventListener('click', () => {
      const isHidden = this.gestureMenuPanel.classList.toggle('hidden');
      this.btnToggleMenu.classList.toggle('active', !isHidden);
    });

    this.btnCloseMenu.addEventListener('click', () => {
      this.gestureMenuPanel.classList.add('hidden');
      this.btnToggleMenu.classList.remove('active');
    });

    // 各ジェスチャー ON / OFF トグル
    this.toggleButtons.forEach((btn) => {
      btn.addEventListener('click', () => {
        const gesture = btn.dataset.gesture;
        if (!gesture) return;
        CONFIG.enabledGestures[gesture] = !CONFIG.enabledGestures[gesture];
        const isEnabled = CONFIG.enabledGestures[gesture];
        btn.classList.toggle('active', isEnabled);

        // シンプルな表記に統一 (絵文字やカッコを勝手に復活させない)
        const labels = {
          wave: '手を振る',
          peace: 'ピース',
          heart: '両手ハート',
        };
        const name = labels[gesture] || btn.dataset.label || gesture;
        btn.textContent = `${name}: ${isEnabled ? 'ON' : 'OFF'}`;
      });
    });

    // バイバイ認識: 顔幅に対する手の距離比率スライダー
    this.sliderFaceHandDist.addEventListener('input', (e) => {
      const val = parseFloat(e.target.value);
      CONFIG.gestures.wave.maxFaceHandRatio = val;
      this.labelDistanceVal.textContent = `${val.toFixed(1)}倍`;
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
          ...(this.cameraSelect.value
            ? { deviceId: { exact: this.cameraSelect.value } }
            : { facingMode: 'user' }),
          width: { ideal: CONFIG.camera.targetWidth },
          height: { ideal: CONFIG.camera.targetHeight },
          frameRate: { ideal: CONFIG.camera.frameRate },
        },
        audio: false,
      };

      this.stream = await navigator.mediaDevices.getUserMedia(constraints);
      await this.refreshCameraList(this.stream.getVideoTracks()[0]?.getSettings()?.deviceId);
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

  async refreshCameraList(selectedDeviceId = this.cameraSelect.value) {
    if (!navigator.mediaDevices?.enumerateDevices || !this.cameraSelect) return;

    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const cameras = devices.filter((device) => device.kind === 'videoinput');
      this.cameraSelect.replaceChildren();

      cameras.forEach((camera, index) => {
        const option = document.createElement('option');
        option.value = camera.deviceId;
        option.textContent = camera.label || `カメラ ${index + 1}`;
        this.cameraSelect.append(option);
      });

      this.cameraSelect.disabled = cameras.length === 0;
      if (selectedDeviceId && cameras.some((camera) => camera.deviceId === selectedDeviceId)) {
        this.cameraSelect.value = selectedDeviceId;
      } else if (cameras.length > 0 && !this.cameraSelect.value) {
        this.cameraSelect.selectedIndex = 0;
      }
    } catch (err) {
      console.warn('カメラ一覧の取得に失敗しました:', err);
    }
  }

  stopCamera() {
    this.isRunning = false;
    this.waveSync?.update(false);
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

      // 手と顔の認識推論 (高速・並行)
      const detectResult = this.mediaPipeManager.detect(this.video, timestamp);

      // 柔軟なジェスチャー判定 (顔と手の距離チェック、0.5秒静止ピース判定付き)
      const result = this.personTracker.update(detectResult, timestamp, vw, vh);
      const wavingHands = result?.wavingHandPositions ?? [];
      this.waveSync?.update(wavingHands.length > 0, timestamp);

      // メニュー内のリアルタイム実測比率を更新 (手前・奥に関わらず顔幅比率でフィードバック)
      if (this.labelCurrentLiveDist && result) {
        if (result.currentMeasuredRatio !== null && result.currentMeasuredRatio !== undefined) {
          const curR = result.currentMeasuredRatio;
          const maxR = CONFIG.gestures.wave.maxFaceHandRatio || 3.8;
          const isOk = curR <= maxR;
          this.labelCurrentLiveDist.textContent = `現在: ${curR.toFixed(1)}倍 (${isOk ? 'OK ◯' : '遠い ✕'})`;
          this.labelCurrentLiveDist.style.color = isOk ? '#00ffcc' : '#ff5252';
        } else {
          this.labelCurrentLiveDist.textContent = `現在比率: --`;
          this.labelCurrentLiveDist.style.color = '#8b92af';
        }
      }

      // アニメーション発動
      if (result && result.events && result.events.length > 0) {
        this.renderer.handleEvents(result.events);
      }

      // 描画
      this.renderer.render(
        wavingHands,
        detectResult?.hands,
        result?.faces,
        dt,
        result?.poses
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
