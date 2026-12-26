# Evo Instrument

Aplikasi studio musik PWA ringan & cepat bertema **hitam & oranye** (selaras dengan Evo Lirik, Evo Chord, dan Evo Tune).

## Fitur
- **5 Tab Instrumen**: Piano / Keyboard, Gitar, Bass, Drum Akustik, dan Drum Pad Elektrik.
- **Piano / Keyboard**: 5 suara (Piano, Strings, Synth, Brass, Organ), multi-touch, glissando, sustain, oktaf, dan ukuran tuts S/M/L.
- **Gitar (6 senar)** & **Bass (4 senar)**: Fretboard interaktif dengan **slide** (geser horizontal), **bend** (tarik vertikal dengan animasi senar), serta pilihan nada Akustik/Clean/Overdrive (gitar) dan Finger/Pick/Slap (bass).
- **Drum Akustik** & **Drum Pad Elektrik 4×4** (3 kit: 808 Trap, Synthwave 909, Lo-Fi Chill).
- **Preferensi Peran Pertama Kali**: Keyboardist, Gitaris, Bassist, atau Drummer — langsung membuka instrumen favorit saat aplikasi dibuka.
- **Landscape Otomatis di HP**: `orientation: "landscape"` di manifest, `screen.orientation.lock('landscape')`, dan overlay rotasi untuk browser yang belum mengunci orientasi (seperti iOS Safari).
- **100% Offline & Instan**: Web Audio API prosedural + Service Worker *stale-while-revalidate*.

## Deploy Cloudflare Workers
```bash
npx wrangler deploy
```
