import { midiToNoteName } from './audio-engine.js';

const PIANO_SOUNDS = [
  { id: 'piano', label: 'Piano' },
  { id: 'strings', label: 'Strings' },
  { id: 'synth', label: 'Synth' },
  { id: 'brass', label: 'Brass' },
  { id: 'organ', label: 'Organ' },
];

const KEY_SIZES = [
  { id: 's', label: 'S', width: 42 },
  { id: 'm', label: 'M', width: 56 },
  { id: 'l', label: 'L', width: 72 },
];

const WHITE_NOTES = [0, 2, 4, 5, 7, 9, 11];
const BLACK_MAP = { 0: 1, 2: 3, 5: 6, 7: 8, 9: 10 };

export class PianoView {
  constructor(container, audio) {
    this.container = container;
    this.audio = audio;
    this.voice = 'piano';
    this.startOctave = 3;
    this.octaveCount = 3;
    this.keyWidth = 56;
    this.showLabels = true;
    this.sustain = false;
    this.activePointers = new Map();
    this.keyElements = new Map();
    this.render();
  }

  render() {
    this.container.innerHTML = `
      <div class="instrument-toolbar">
        <div class="segmented-group" role="group" aria-label="Suara Keyboard">
          ${PIANO_SOUNDS.map(
            (s) =>
              `<button class="seg-btn ${s.id === this.voice ? 'active' : ''}" data-voice="${s.id}">${s.label}</button>`
          ).join('')}
        </div>

        <div class="toolbar-controls">
          <div class="mini-stepper" title="Oktaf">
            <button class="chip-btn" id="piano-oct-down" aria-label="Turun oktaf">−</button>
            <span class="stepper-label" id="piano-oct-label">C${this.startOctave}–C${this.startOctave + this.octaveCount}</span>
            <button class="chip-btn" id="piano-oct-up" aria-label="Naik oktaf">+</button>
          </div>

          <button class="chip-btn toggle-btn ${this.sustain ? 'active' : ''}" id="piano-sustain">
            Sustain
          </button>

          <button class="chip-btn toggle-btn ${this.showLabels ? 'active' : ''}" id="piano-labels">
            Not
          </button>

          <div class="segmented-group compact" title="Ukuran Tuts">
            ${KEY_SIZES.map(
              (k) =>
                `<button class="seg-btn ${k.width === this.keyWidth ? 'active' : ''}" data-size="${k.width}">${k.label}</button>`
            ).join('')}
          </div>
        </div>
      </div>

      <div class="piano-stage">
        <div class="piano-scroll" id="piano-scroll">
          <div class="piano-bed" id="piano-bed"></div>
        </div>
      </div>
    `;

    this.bindControls();
    this.buildKeys();
  }

  bindControls() {
    this.container.querySelectorAll('[data-voice]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.voice = btn.dataset.voice;
        this.audio.allNotesOff();
        this.container.querySelectorAll('[data-voice]').forEach((b) =>
          b.classList.toggle('active', b === btn)
        );
      });
    });

    this.container.querySelectorAll('[data-size]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.keyWidth = Number(btn.dataset.size);
        this.container.querySelectorAll('[data-size]').forEach((b) =>
          b.classList.toggle('active', b === btn)
        );
        this.buildKeys();
      });
    });

    this.container.querySelector('#piano-oct-down').addEventListener('click', () => {
      if (this.startOctave > 1) {
        this.startOctave--;
        this.updateOctave();
      }
    });

    this.container.querySelector('#piano-oct-up').addEventListener('click', () => {
      if (this.startOctave < 5) {
        this.startOctave++;
        this.updateOctave();
      }
    });

    const sustainBtn = this.container.querySelector('#piano-sustain');
    sustainBtn.addEventListener('click', () => {
      this.sustain = !this.sustain;
      this.audio.setSustain(this.sustain);
      sustainBtn.classList.toggle('active', this.sustain);
    });

    const labelsBtn = this.container.querySelector('#piano-labels');
    labelsBtn.addEventListener('click', () => {
      this.showLabels = !this.showLabels;
      labelsBtn.classList.toggle('active', this.showLabels);
      this.container.querySelector('#piano-bed').classList.toggle('hide-labels', !this.showLabels);
    });
  }

  updateOctave() {
    this.audio.allNotesOff();
    this.activePointers.clear();
    const label = this.container.querySelector('#piano-oct-label');
    label.textContent = `C${this.startOctave}–C${this.startOctave + this.octaveCount}`;
    this.buildKeys();
  }

  buildKeys() {
    const bed = this.container.querySelector('#piano-bed');
    bed.innerHTML = '';
    bed.classList.toggle('hide-labels', !this.showLabels);
    this.keyElements.clear();

    const startMidi = (this.startOctave + 1) * 12;
    const totalWhite = this.octaveCount * 7 + 1;
    const w = this.keyWidth;
    const blackW = Math.round(w * 0.62);

    bed.style.width = `${totalWhite * w}px`;

    let whiteIndex = 0;
    const blackKeysFrag = document.createDocumentFragment();

    for (let oct = 0; oct < this.octaveCount; oct++) {
      for (const semi of WHITE_NOTES) {
        const midi = startMidi + oct * 12 + semi;
        const wk = this._createKey(midi, false, whiteIndex * w, w);
        bed.appendChild(wk);

        if (BLACK_MAP[semi] !== undefined) {
          const bMidi = midi + 1;
          const left = (whiteIndex + 1) * w - blackW / 2;
          const bk = this._createKey(bMidi, true, left, blackW);
          blackKeysFrag.appendChild(bk);
        }
        whiteIndex++;
      }
    }

    const endMidi = startMidi + this.octaveCount * 12;
    bed.appendChild(this._createKey(endMidi, false, whiteIndex * w, w));
    bed.appendChild(blackKeysFrag);

    this.attachPointerEvents(bed);
  }

  _createKey(midi, isBlack, leftPx, widthPx) {
    const el = document.createElement('div');
    el.className = isBlack ? 'piano-key black-key' : 'piano-key white-key';
    el.dataset.midi = String(midi);
    el.style.left = `${leftPx}px`;
    el.style.width = `${widthPx}px`;

    const label = document.createElement('span');
    label.className = 'key-label';
    label.textContent = midiToNoteName(midi);
    el.appendChild(label);

    this.keyElements.set(midi, el);
    return el;
  }

  attachPointerEvents(bed) {
    if (bed._bound) return;
    bed._bound = true;

    const getKeyFromPoint = (clientX, clientY) => {
      const target = document.elementFromPoint(clientX, clientY);
      if (!target) return null;
      const key = target.closest('.piano-key');
      return key ? Number(key.dataset.midi) : null;
    };

    const press = (pointerId, midi, clientY, el) => {
      this.audio.unlock();
      let vel = 0.92;
      if (el) {
        const rect = el.getBoundingClientRect();
        const relY = Math.max(0.1, Math.min(1, (clientY - rect.top) / rect.height));
        vel = 0.65 + relY * 0.35;
      }
      this.audio.noteOn(midi, this.voice, vel);
      this.activePointers.set(pointerId, midi);
      this._refreshActiveVisuals();
      navigator.vibrate?.(6);
    };

    const releasePointer = (pointerId) => {
      const midi = this.activePointers.get(pointerId);
      if (midi === undefined) return;
      this.activePointers.delete(pointerId);
      if (![...this.activePointers.values()].includes(midi)) {
        this.audio.noteOff(midi);
      }
      this._refreshActiveVisuals();
    };

    bed.addEventListener('pointerdown', (e) => {
      if (e.button !== undefined && e.button !== 0 && e.pointerType === 'mouse') return;
      const midi = getKeyFromPoint(e.clientX, e.clientY);
      if (midi === null) return;
      e.preventDefault();
      try { bed.setPointerCapture(e.pointerId); } catch (_) {}
      press(e.pointerId, midi, e.clientY, this.keyElements.get(midi));
    });

    bed.addEventListener('pointermove', (e) => {
      if (!this.activePointers.has(e.pointerId)) return;
      const midi = getKeyFromPoint(e.clientX, e.clientY);
      const prev = this.activePointers.get(e.pointerId);
      if (midi !== null && midi !== prev) {
        if (![...this.activePointers.entries()].some(([id, m]) => id !== e.pointerId && m === prev)) {
          this.audio.noteOff(prev);
        }
        press(e.pointerId, midi, e.clientY, this.keyElements.get(midi));
      }
    });

    bed.addEventListener('pointerup', (e) => releasePointer(e.pointerId));
    bed.addEventListener('pointercancel', (e) => releasePointer(e.pointerId));
    bed.addEventListener('lostpointercapture', (e) => releasePointer(e.pointerId));
  }

  _refreshActiveVisuals() {
    const activeSet = new Set(this.activePointers.values());
    this.keyElements.forEach((el, midi) => {
      el.classList.toggle('active', activeSet.has(midi));
    });
  }

  deactivate() {
    this.activePointers.clear();
    this.audio.allNotesOff();
    this._refreshActiveVisuals();
  }
}
