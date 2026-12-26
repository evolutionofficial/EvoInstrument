import { midiToFreq, midiToNoteName } from './audio-engine.js';

const GUITAR_TUNING = [
  { name: 'e', midi: 64, gauge: 1.5, wound: false },
  { name: 'B', midi: 59, gauge: 2.0, wound: false },
  { name: 'G', midi: 55, gauge: 2.5, wound: false },
  { name: 'D', midi: 50, gauge: 3.1, wound: true },
  { name: 'A', midi: 45, gauge: 3.7, wound: true },
  { name: 'E', midi: 40, gauge: 4.4, wound: true },
];

const BASS_TUNING = [
  { name: 'G', midi: 43, gauge: 3.2, wound: true },
  { name: 'D', midi: 38, gauge: 4.0, wound: true },
  { name: 'A', midi: 33, gauge: 4.8, wound: true },
  { name: 'E', midi: 28, gauge: 5.6, wound: true },
];

const GUITAR_TONES = [
  { id: 'acoustic', label: 'Akustik' },
  { id: 'clean', label: 'Elektrik Clean' },
  { id: 'overdrive', label: 'Overdrive' },
];

const BASS_TONES = [
  { id: 'finger', label: 'Finger' },
  { id: 'pick', label: 'Pick' },
  { id: 'slap', label: 'Slap' },
];

const INLAY_FRETS = new Set([3, 5, 7, 9, 12, 15]);

export class FretboardView {
  constructor(container, audio, type = 'guitar') {
    this.container = container;
    this.audio = audio;
    this.type = type;
    this.strings = type === 'guitar' ? GUITAR_TUNING : BASS_TUNING;
    this.numFrets = type === 'guitar' ? 14 : 12;
    this.tones = type === 'guitar' ? GUITAR_TONES : BASS_TONES;
    this.tone = this.tones[0].id;
    this.showNotes = true;
    this.selectedFrets = this.strings.map(() => 0);
    this.activeVoices = new Map();
    this.stringLines = [];
    this.render();
  }

  render() {
    const isGuitar = this.type === 'guitar';
    this.container.innerHTML = `
      <div class="instrument-toolbar">
        <div class="segmented-group" role="group" aria-label="Suara ${isGuitar ? 'Gitar' : 'Bass'}">
          ${this.tones
            .map(
              (t) =>
                `<button class="seg-btn ${t.id === this.tone ? 'active' : ''}" data-tone="${t.id}">${t.label}</button>`
            )
            .join('')}
        </div>

        <div class="toolbar-controls">
          <div class="fret-hud" id="${this.type}-hud">
            Sentuh senar · Geser ↔ Slide · Tarik ↕ Bend
          </div>
          <button class="chip-btn toggle-btn ${this.showNotes ? 'active' : ''}" id="${this.type}-notes">
            Not
          </button>
          <button class="chip-btn" id="${this.type}-strum" title="Genjreng semua senar">
            ${isGuitar ? 'Strum ↓' : 'Petik Semua'}
          </button>
        </div>
      </div>

      <div class="fretboard-stage ${this.type}-theme">
        <div class="fretboard-scroll">
          <div class="fretboard-board" id="${this.type}-board">
            <div class="fret-numbers-row">
              <div class="fret-num nut-col">0</div>
              ${Array.from({ length: this.numFrets }, (_, i) => {
                const f = i + 1;
                return `<div class="fret-num ${INLAY_FRETS.has(f) ? 'marked' : ''}">${f}</div>`;
              }).join('')}
            </div>

            <div class="fretboard-neck" id="${this.type}-neck">
              <div class="fret-inlays" aria-hidden="true">
                <div class="inlay-cell nut-col"></div>
                ${Array.from({ length: this.numFrets }, (_, i) => {
                  const f = i + 1;
                  const dot = f === 12 ? '<span class="dot double"></span><span class="dot double"></span>'
                    : INLAY_FRETS.has(f) ? '<span class="dot"></span>' : '';
                  return `<div class="inlay-cell">${dot}</div>`;
                }).join('')}
              </div>

              <div class="fret-grid" id="${this.type}-grid"></div>
              <svg class="strings-svg" id="${this.type}-strings-svg" preserveAspectRatio="none"></svg>
              <div class="active-finger-dots" id="${this.type}-dots"></div>
            </div>
          </div>
        </div>
      </div>
    `;

    this.bindControls();
    this.buildNeck();
  }

  bindControls() {
    this.container.querySelectorAll('[data-tone]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.tone = btn.dataset.tone;
        this.container.querySelectorAll('[data-tone]').forEach((b) =>
          b.classList.toggle('active', b === btn)
        );
      });
    });

    const notesBtn = this.container.querySelector(`#${this.type}-notes`);
    notesBtn.addEventListener('click', () => {
      this.showNotes = !this.showNotes;
      notesBtn.classList.toggle('active', this.showNotes);
      this.container.querySelector(`#${this.type}-neck`).classList.toggle('hide-notes', !this.showNotes);
    });

    const strumBtn = this.container.querySelector(`#${this.type}-strum`);
    strumBtn.addEventListener('click', () => this.strumAll());
  }

  buildNeck() {
    const grid = this.container.querySelector(`#${this.type}-grid`);
    const svg = this.container.querySelector(`#${this.type}-strings-svg`);
    const neck = this.container.querySelector(`#${this.type}-neck`);
    grid.innerHTML = '';
    svg.innerHTML = '';
    this.stringLines = [];

    const totalCols = this.numFrets + 1;
    const rows = this.strings.length;
    svg.setAttribute('viewBox', `0 0 1000 ${rows * 100}`);

    this.strings.forEach((str, sIdx) => {
      const rowEl = document.createElement('div');
      rowEl.className = 'string-row';
      rowEl.dataset.stringIdx = String(sIdx);

      for (let f = 0; f <= this.numFrets; f++) {
        const cell = document.createElement('div');
        cell.className = f === 0 ? 'fret-cell nut-cell' : 'fret-cell';
        cell.dataset.stringIdx = String(sIdx);
        cell.dataset.fret = String(f);

        const label = document.createElement('span');
        label.className = 'fret-note-label';
        label.textContent = f === 0 ? str.name : midiToNoteName(str.midi + f).replace(/\d+$/, '');
        cell.appendChild(label);
        rowEl.appendChild(cell);
      }

      grid.appendChild(rowEl);

      const y = sIdx * 100 + 50;
      const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      path.setAttribute('d', `M 0 ${y} Q 500 ${y} 1000 ${y}`);
      path.setAttribute('class', str.wound ? 'string-path wound' : 'string-path plain');
      path.setAttribute('stroke-width', String(str.gauge * 1.4));
      svg.appendChild(path);
      this.stringLines.push({ path, baseY: y });
    });

    const board = this.container.querySelector(`#${this.type}-board`);
    board.style.setProperty('--fret-count', String(this.numFrets));
    neck.style.setProperty('--fret-cols', String(totalCols));
    this.attachPointerEvents(grid);
  }

  attachPointerEvents(grid) {
    const neck = this.container.querySelector(`#${this.type}-neck`);
    const hud = this.container.querySelector(`#${this.type}-hud`);

    const getCellCoords = (clientX, clientY) => {
      const rect = grid.getBoundingClientRect();
      const relX = Math.max(0, Math.min(rect.width - 1, clientX - rect.left));
      const relY = Math.max(0, Math.min(rect.height - 1, clientY - rect.top));
      const stringIdx = Math.min(this.strings.length - 1, Math.floor((relY / rect.height) * this.strings.length));
      const nutWidth = Math.min(54, rect.width * 0.08);
      let fretFloat = 0;
      if (relX > nutWidth) {
        const fretWidth = (rect.width - nutWidth) / this.numFrets;
        fretFloat = 1 + (relX - nutWidth) / fretWidth;
      }
      const fret = Math.max(0, Math.min(this.numFrets, Math.floor(fretFloat)));
      const xPct = (relX / rect.width) * 1000;
      return { stringIdx, fret, fretFloat, xPct, rect };
    };

    const updateHud = (stringIdx, fret, bendSemis) => {
      const midi = this.strings[stringIdx].midi + fret;
      const note = midiToNoteName(midi);
      const bendTxt = Math.abs(bendSemis) > 0.08 ? ` • Bend ${bendSemis > 0 ? '+' : ''}${bendSemis.toFixed(1)} st` : '';
      hud.textContent = `Senar ${this.strings[stringIdx].name} • ${note} • Fret ${fret}${bendTxt}`;
      hud.classList.add('active');
    };

    const renderDots = () => {
      const dotsEl = this.container.querySelector(`#${this.type}-dots`);
      dotsEl.innerHTML = '';
      this.activeVoices.forEach((info) => {
        const dot = document.createElement('div');
        dot.className = 'finger-dot';
        const rowPct = ((info.stringIdx + 0.5) / this.strings.length) * 100;
        const bendShiftPx = Math.max(-22, Math.min(22, info.bendPx));
        dot.style.left = `${(info.xPct / 1000) * 100}%`;
        dot.style.top = `calc(${rowPct}% + ${bendShiftPx}px)`;
        dot.textContent = midiToNoteName(this.strings[info.stringIdx].midi + info.currentFret).replace(/\d+$/, '');
        dotsEl.appendChild(dot);
      });
    };

    const resetStringCurve = (stringIdx) => {
      const line = this.stringLines[stringIdx];
      if (!line) return;
      line.path.setAttribute('d', `M 0 ${line.baseY} Q 500 ${line.baseY} 1000 ${line.baseY}`);
      line.path.classList.remove('vibrating', 'bending');
    };

    const bendStringCurve = (stringIdx, xPct, deltaY, rect) => {
      const line = this.stringLines[stringIdx];
      if (!line) return;
      const svgY = (deltaY / rect.height) * (this.strings.length * 100);
      const clampedOffset = Math.max(-58, Math.min(58, svgY * 1.15));
      const ctrlY = line.baseY + clampedOffset;
      line.path.setAttribute('d', `M 0 ${line.baseY} Q ${xPct} ${ctrlY} 1000 ${line.baseY}`);
      line.path.classList.add('bending');
    };

    grid.addEventListener('pointerdown', (e) => {
      if (e.button !== undefined && e.button !== 0 && e.pointerType === 'mouse') return;
      e.preventDefault();
      this.audio.unlock();
      try { grid.setPointerCapture(e.pointerId); } catch (_) {}

      const { stringIdx, fret, xPct } = getCellCoords(e.clientX, e.clientY);
      const midi = this.strings[stringIdx].midi + fret;
      const freq = midiToFreq(midi);

      const voice = this.type === 'guitar'
        ? this.audio.pluckGuitar(freq, this.tone, 0.94)
        : this.audio.pluckBass(freq, this.tone, 0.98);

      this.selectedFrets[stringIdx] = fret;

      const line = this.stringLines[stringIdx];
      if (line) {
        line.path.classList.remove('vibrating');
        void line.path.getBoundingClientRect();
        line.path.classList.add('vibrating');
      }

      this.activeVoices.set(e.pointerId, {
        voice,
        stringIdx,
        startY: e.clientY,
        startFret: fret,
        currentFret: fret,
        xPct,
        bendSemis: 0,
        bendPx: 0,
      });

      updateHud(stringIdx, fret, 0);
      renderDots();
      navigator.vibrate?.(8);
    });

    grid.addEventListener('pointermove', (e) => {
      const info = this.activeVoices.get(e.pointerId);
      if (!info) return;
      e.preventDefault();

      const { fret, xPct, rect } = getCellCoords(e.clientX, e.clientY);
      const deltaY = e.clientY - info.startY;
      const bendSemis = Math.min(2.5, Math.abs(deltaY) / 34);

      const targetMidi = this.strings[info.stringIdx].midi + fret + bendSemis;
      const targetFreq = midiToFreq(targetMidi);

      const slid = fret !== info.currentFret;
      info.voice.setPitch(targetFreq, slid ? 0.028 : 0.01);
      info.currentFret = fret;
      info.xPct = xPct;
      info.bendSemis = bendSemis;
      info.bendPx = deltaY * 0.45;
      this.selectedFrets[info.stringIdx] = fret;

      if (Math.abs(deltaY) > 6) {
        bendStringCurve(info.stringIdx, xPct, deltaY, rect);
      } else {
        resetStringCurve(info.stringIdx);
      }

      updateHud(info.stringIdx, fret, bendSemis);
      renderDots();
    });

    const release = (e) => {
      const info = this.activeVoices.get(e.pointerId);
      if (!info) return;
      this.activeVoices.delete(e.pointerId);
      info.voice.release(this.type === 'guitar' ? 0.55 : 0.35);
      resetStringCurve(info.stringIdx);
      renderDots();
      if (this.activeVoices.size === 0) {
        hud.classList.remove('active');
        hud.textContent = 'Sentuh senar · Geser ↔ Slide · Tarik ↕ Bend';
      }
    };

    grid.addEventListener('pointerup', release);
    grid.addEventListener('pointercancel', release);
    grid.addEventListener('lostpointercapture', release);

    neck.dataset.ready = '1';
  }

  strumAll() {
    this.audio.unlock();
    const count = this.strings.length;
    for (let i = 0; i < count; i++) {
      const sIdx = count - 1 - i;
      const delayMs = i * (this.type === 'guitar' ? 32 : 55);
      setTimeout(() => {
        const fret = this.selectedFrets[sIdx] || 0;
        const freq = midiToFreq(this.strings[sIdx].midi + fret);
        if (this.type === 'guitar') {
          this.audio.pluckGuitar(freq, this.tone, 0.88);
        } else {
          this.audio.pluckBass(freq, this.tone, 0.9);
        }
        const line = this.stringLines[sIdx];
        if (line) {
          line.path.classList.remove('vibrating');
          void line.path.getBoundingClientRect();
          line.path.classList.add('vibrating');
          setTimeout(() => line.path.classList.remove('vibrating'), 360);
        }
      }, delayMs);
    }
    navigator.vibrate?.(12);
  }

  deactivate() {
    this.activeVoices.forEach((info) => info.voice.release(0.1));
    this.activeVoices.clear();
  }
}
