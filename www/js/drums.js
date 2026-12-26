const ACOUSTIC_PIECES = [
  { id: 'crash', label: 'Crash', sub: 'Cymbal', cls: 'drum-crash cymbal' },
  { id: 'ride', label: 'Ride', sub: 'Cymbal', cls: 'drum-ride cymbal' },
  { id: 'hihat-open', label: 'Hi-Hat', sub: 'Open', cls: 'drum-hat-o cymbal' },
  { id: 'hihat-closed', label: 'Hi-Hat', sub: 'Closed', cls: 'drum-hat-c cymbal' },
  { id: 'tom-hi', label: 'Tom 1', sub: 'High', cls: 'drum-tom-hi shell' },
  { id: 'tom-mid', label: 'Tom 2', sub: 'Mid', cls: 'drum-tom-mid shell' },
  { id: 'tom-floor', label: 'Floor', sub: 'Tom', cls: 'drum-tom-floor shell' },
  { id: 'snare', label: 'Snare', sub: 'Drum', cls: 'drum-snare shell' },
  { id: 'kick', label: 'KICK', sub: 'Bass Drum', cls: 'drum-kick kick-shell' },
];

export class AcousticDrumView {
  constructor(container, audio) {
    this.container = container;
    this.audio = audio;
    this.render();
  }

  render() {
    this.container.innerHTML = `
      <div class="instrument-toolbar">
        <div class="toolbar-title">
          <span class="dot-indicator crimson"></span>
          <span>Drum Akustik — Multi-Touch Studio Kit</span>
        </div>
        <div class="toolbar-controls">
          <span class="fret-hud">Sentuh tengah untuk lebih kencang</span>
        </div>
      </div>

      <div class="acoustic-drum-stage">
        <div class="drum-kit-layout">
          ${ACOUSTIC_PIECES.map(
            (p) => `
              <button class="drum-piece ${p.cls}" data-piece="${p.id}" type="button">
                <span class="drum-ring"></span>
                <span class="drum-label">${p.label}</span>
                <span class="drum-sub">${p.sub}</span>
              </button>
            `
          ).join('')}
        </div>
      </div>
    `;

    this.container.querySelectorAll('.drum-piece').forEach((btn) => {
      btn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        this.audio.unlock();
        const rect = btn.getBoundingClientRect();
        const cx = rect.left + rect.width / 2;
        const cy = rect.top + rect.height / 2;
        const dist = Math.hypot(e.clientX - cx, e.clientY - cy);
        const maxDist = Math.max(rect.width, rect.height) * 0.5;
        const vel = Math.max(0.68, Math.min(1.05, 1.05 - (dist / maxDist) * 0.34));
        this.audio.playAcousticDrum(btn.dataset.piece, vel);
        btn.classList.remove('hit');
        void btn.offsetWidth;
        btn.classList.add('hit');
        navigator.vibrate?.(10);
      });
    });
  }

  deactivate() {}
}

const ELEC_KITS = [
  {
    id: 'trap',
    label: '808 Trap',
    pads: [
      { id: 'crash', name: 'Crash', color: 'amber' },
      { id: 'cowbell', name: 'Cowbell', color: 'amber' },
      { id: 'laser', name: 'Laser FX', color: 'violet' },
      { id: 'sub-drop', name: 'Sub Drop', color: 'violet' },
      { id: 'tom-hi', name: 'Tom Hi', color: 'cyan' },
      { id: 'tom-mid', name: 'Tom Mid', color: 'cyan' },
      { id: 'sub-c', name: '808 C', color: 'emerald' },
      { id: 'sub-f', name: '808 F', color: 'emerald' },
      { id: 'hat-o', name: 'Open Hat', color: 'sky' },
      { id: 'shaker', name: 'Shaker', color: 'sky' },
      { id: 'rim', name: 'Rimshot', color: 'rose' },
      { id: 'sub-g', name: '808 G', color: 'emerald' },
      { id: 'kick-808', name: '808 Kick', color: 'rose' },
      { id: 'snare', name: 'Snare', color: 'orange' },
      { id: 'clap', name: 'Clap', color: 'orange' },
      { id: 'hat-c', name: 'Closed Hat', color: 'sky' },
    ],
  },
  {
    id: 'synthwave',
    label: 'Synthwave 909',
    pads: [
      { id: 'chord-c', name: 'Chord C', color: 'violet' },
      { id: 'chord-am', name: 'Chord Am', color: 'violet' },
      { id: 'chord-f', name: 'Chord F', color: 'violet' },
      { id: 'chord-g', name: 'Chord G', color: 'violet' },
      { id: 'crash', name: 'Crash', color: 'amber' },
      { id: 'bell', name: 'FM Bell', color: 'amber' },
      { id: 'laser', name: 'Retro Zap', color: 'cyan' },
      { id: 'sub-drop', name: 'Boom', color: 'cyan' },
      { id: 'tom-hi', name: 'Tom Hi', color: 'sky' },
      { id: 'tom-mid', name: 'Tom Mid', color: 'sky' },
      { id: 'tom-lo', name: 'Tom Lo', color: 'sky' },
      { id: 'hat-o', name: 'Open Hat', color: 'emerald' },
      { id: 'kick-808', name: '909 Kick', color: 'rose' },
      { id: 'snare', name: 'Gated Snare', color: 'orange' },
      { id: 'clap', name: 'Electro Clap', color: 'orange' },
      { id: 'hat-c', name: 'Closed Hat', color: 'emerald' },
    ],
  },
  {
    id: 'lofi',
    label: 'Lo-Fi Chill',
    pads: [
      { id: 'chord-c', name: 'Rhodes C', color: 'amber' },
      { id: 'chord-am', name: 'Rhodes Am', color: 'amber' },
      { id: 'chord-f', name: 'Rhodes F', color: 'amber' },
      { id: 'chord-g', name: 'Rhodes G', color: 'amber' },
      { id: 'bell', name: 'Chime', color: 'violet' },
      { id: 'perc', name: 'Wood Perc', color: 'cyan' },
      { id: 'sub-c', name: 'Warm C', color: 'emerald' },
      { id: 'sub-f', name: 'Warm F', color: 'emerald' },
      { id: 'shaker', name: 'Shaker', color: 'sky' },
      { id: 'hat-o', name: 'Brush Open', color: 'sky' },
      { id: 'rim', name: 'Soft Rim', color: 'rose' },
      { id: 'tom-lo', name: 'Mellow Tom', color: 'cyan' },
      { id: 'kick-808', name: 'Dusty Kick', color: 'rose' },
      { id: 'snare', name: 'Lo-Fi Snare', color: 'orange' },
      { id: 'clap', name: 'Soft Clap', color: 'orange' },
      { id: 'hat-c', name: 'Brush Hat', color: 'sky' },
    ],
  },
];

export class ElectronicDrumView {
  constructor(container, audio) {
    this.container = container;
    this.audio = audio;
    this.kitId = 'trap';
    this.render();
  }

  render() {
    const kit = ELEC_KITS.find((k) => k.id === this.kitId) || ELEC_KITS[0];

    this.container.innerHTML = `
      <div class="instrument-toolbar">
        <div class="segmented-group" role="group" aria-label="Kit Drum Elektrik">
          ${ELEC_KITS.map(
            (k) =>
              `<button class="seg-btn ${k.id === this.kitId ? 'active' : ''}" data-kit="${k.id}">${k.label}</button>`
          ).join('')}
        </div>
        <div class="toolbar-controls">
          <span class="fret-hud">Mode Pad 4×4 · Multi-Touch</span>
        </div>
      </div>

      <div class="pad-stage">
        <div class="pad-grid" id="elec-pad-grid">
          ${kit.pads
            .map(
              (pad, idx) => `
                <button class="mpc-pad pad-${pad.color}" data-pad-id="${pad.id}" type="button">
                  <span class="pad-idx">${String(idx + 1).padStart(2, '0')}</span>
                  <span class="pad-led"></span>
                  <span class="pad-name">${pad.name}</span>
                </button>
              `
            )
            .join('')}
        </div>
      </div>
    `;

    this.container.querySelectorAll('[data-kit]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.kitId = btn.dataset.kit;
        this.render();
      });
    });

    this.container.querySelectorAll('.mpc-pad').forEach((btn) => {
      btn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        this.audio.unlock();
        this.audio.playElectronicPad(this.kitId, btn.dataset.padId, 0.96);
        btn.classList.remove('active');
        void btn.offsetWidth;
        btn.classList.add('active');
        clearTimeout(btn._t);
        btn._t = setTimeout(() => btn.classList.remove('active'), 160);
        navigator.vibrate?.(10);
      });
    });
  }

  deactivate() {}
}
