import { AudioEngine } from './audio-engine.js';
import { PianoView } from './piano.js';
import { FretboardView } from './fretboard.js';
import { AcousticDrumView, ElectronicDrumView } from './drums.js';

const STORAGE_KEY = 'evoinstrument_prefs_v1';

const ROLE_TO_TAB = {
  keyboardist: 'piano',
  gitaris: 'guitar',
  bassist: 'bass',
  drummer: 'drum',
};

class EvoInstrumentApp {
  constructor() {
    this.audio = new AudioEngine();
    this.views = {};
    this.activeTab = 'piano';
    this.deferredInstallPrompt = null;
    this.prefs = this.loadPrefs();

    this.init();
  }

  loadPrefs() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      return raw ? JSON.parse(raw) : { role: null, tab: null, volume: 0.9, reverb: 0.28 };
    } catch (_) {
      return { role: null, tab: null, volume: 0.9, reverb: 0.28 };
    }
  }

  savePrefs() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.prefs));
    } catch (_) {}
  }

  init() {
    this.audio.setVolume(this.prefs.volume ?? 0.9);
    this.audio.setReverb(this.prefs.reverb ?? 0.28);

    const volSlider = document.getElementById('master-volume');
    const revSlider = document.getElementById('master-reverb');
    const volVal = document.getElementById('vol-value');

    volSlider.value = String(Math.round((this.prefs.volume ?? 0.9) * 100));
    revSlider.value = String(Math.round((this.prefs.reverb ?? 0.28) * 100));
    volVal.textContent = `${volSlider.value}%`;

    volSlider.addEventListener('input', () => {
      const v = Number(volSlider.value) / 100;
      this.audio.setVolume(v);
      volVal.textContent = `${volSlider.value}%`;
      this.prefs.volume = v;
      this.savePrefs();
    });

    revSlider.addEventListener('input', () => {
      const r = Number(revSlider.value) / 100;
      this.audio.setReverb(r);
      this.prefs.reverb = r;
      this.savePrefs();
    });

    this.views = {
      piano: new PianoView(document.getElementById('view-piano'), this.audio),
      guitar: new FretboardView(document.getElementById('view-guitar'), this.audio, 'guitar'),
      bass: new FretboardView(document.getElementById('view-bass'), this.audio, 'bass'),
      drum: new AcousticDrumView(document.getElementById('view-drum'), this.audio),
      pad: new ElectronicDrumView(document.getElementById('view-pad'), this.audio),
    };

    document.querySelectorAll('.tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.audio.unlock();
        this.switchTab(btn.dataset.tab);
      });
    });

    const initialTab = this.prefs.role ? (ROLE_TO_TAB[this.prefs.role] || 'piano') : (this.prefs.tab || 'piano');
    this.switchTab(initialTab);

    this.setupRolePicker();
    this.setupOrientationLock();

    const unlockOnce = () => {
      this.audio.unlock();
      this.tryLockLandscape();
      window.removeEventListener('pointerdown', unlockOnce);
      window.removeEventListener('touchstart', unlockOnce);
    };
    window.addEventListener('pointerdown', unlockOnce, { passive: true });
    window.addEventListener('touchstart', unlockOnce, { passive: true });

    document.getElementById('btn-fullscreen')?.addEventListener('click', () => this.toggleFullscreen());
    this.setupInstallFlow();
    document.addEventListener('gesturestart', (e) => e.preventDefault(), { passive: false });
    this.registerServiceWorker();
  }

  setupRolePicker() {
    const modal = document.getElementById('role-modal');
    const roleBtn = document.getElementById('btn-role');
    const closeBtn = document.getElementById('role-close');

    const openModal = (allowCancel) => {
      closeBtn.hidden = !allowCancel;
      modal.querySelectorAll('.role-option').forEach((opt) => {
        opt.classList.toggle('selected', opt.dataset.role === this.prefs.role);
      });
      modal.hidden = false;
    };

    if (!this.prefs.role) {
      openModal(false);
    }

    roleBtn?.addEventListener('click', () => openModal(true));
    closeBtn?.addEventListener('click', () => { modal.hidden = true; });
    modal?.addEventListener('click', (e) => {
      if (e.target === modal && this.prefs.role) modal.hidden = true;
    });

    modal?.querySelectorAll('.role-option').forEach((opt) => {
      opt.addEventListener('click', () => {
        this.audio.unlock();
        this.tryLockLandscape();
        const role = opt.dataset.role;
        const targetTab = opt.dataset.targetTab || ROLE_TO_TAB[role] || 'piano';
        this.prefs.role = role;
        this.prefs.tab = targetTab;
        this.savePrefs();
        this.switchTab(targetTab);
        modal.hidden = true;
      });
    });
  }

  setupOrientationLock() {
    this.tryLockLandscape();
    document.getElementById('btn-force-landscape')?.addEventListener('click', () => {
      document.documentElement.requestFullscreen?.().then(() => {
        this.tryLockLandscape();
      }).catch(() => {
        this.tryLockLandscape();
      });
    });
  }

  tryLockLandscape() {
    try {
      if (screen.orientation && typeof screen.orientation.lock === 'function') {
        screen.orientation.lock('landscape').catch(() => {});
      }
    } catch (_) {}
  }

  switchTab(tabId) {
    if (!this.views[tabId]) tabId = 'piano';

    if (this.activeTab && this.views[this.activeTab] && this.activeTab !== tabId) {
      this.views[this.activeTab].deactivate?.();
    }

    this.activeTab = tabId;
    this.prefs.tab = tabId;
    this.savePrefs();

    document.querySelectorAll('.tab-btn').forEach((btn) => {
      const isActive = btn.dataset.tab === tabId;
      btn.classList.toggle('active', isActive);
      btn.setAttribute('aria-selected', String(isActive));
    });

    document.querySelectorAll('.view-panel').forEach((panel) => {
      panel.classList.toggle('active', panel.id === `view-${tabId}`);
    });
  }

  toggleFullscreen() {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().then(() => {
        this.tryLockLandscape();
      }).catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  }

  setupInstallFlow() {
    const installBtn = document.getElementById('btn-install');
    const modal = document.getElementById('install-modal');
    const closeBtn = document.getElementById('install-close');
    const nativeBtn = document.getElementById('install-native-btn');

    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      window.navigator.standalone === true;

    if (isStandalone && installBtn) {
      installBtn.style.display = 'none';
      return;
    }

    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      this.deferredInstallPrompt = e;
      if (nativeBtn) nativeBtn.hidden = false;
    });

    installBtn?.addEventListener('click', () => {
      if (this.deferredInstallPrompt) {
        this.deferredInstallPrompt.prompt();
        this.deferredInstallPrompt.userChoice.finally(() => {
          this.deferredInstallPrompt = null;
        });
      } else {
        modal.hidden = false;
      }
    });

    nativeBtn?.addEventListener('click', () => {
      if (this.deferredInstallPrompt) {
        this.deferredInstallPrompt.prompt();
        this.deferredInstallPrompt.userChoice.finally(() => {
          this.deferredInstallPrompt = null;
          modal.hidden = true;
        });
      }
    });

    closeBtn?.addEventListener('click', () => { modal.hidden = true; });
    modal?.addEventListener('click', (e) => {
      if (e.target === modal) modal.hidden = true;
    });
  }

  registerServiceWorker() {
    if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
      window.addEventListener('load', () => {
        navigator.serviceWorker.register('./sw.js').catch(() => {});
      });
    }
  }
}

window.addEventListener('DOMContentLoaded', () => {
  new EvoInstrumentApp();
});
