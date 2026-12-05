# 01V effect parameters (types 0–41)

Measured on effect 2 by recalling each type, walking the edit pages with the cursor keys and
binary-searching each parameter's accepted range. Display values were read off the desk screen
at each parameter's minimum and maximum. Raw per-type data: `fx_map/NN.json`.

## Protocol

- Recall a type: `F0 43 10 3E 04 02 03 [type] [00 = effect 1, 01 = effect 2] F7`
- Remote keys: `F0 43 10 3E 04 43 00 09 [key] F7`
  - `08` up, `09` left, `0A` right, `0B` down, `0D` inc, `0E` dec
  - Pages are a 3-column grid: up/down run down one column through all pages, left/right switch columns
- Parameter values use the 8-bit parameter change (`00`) with one nibble per data byte:
  - 4 nibbles = 16-bit value: `F0 43 10 3E 04 00 [addr hi] [addr lo] n n n n F7`
  - 8 nibbles (marked **w8**): `value = (high16 << 14) | (low16 & 0x3FFF)`
- Effect types: FX 1 at `0x2F6`, FX 2 at `0x2F7` (one byte each, 0–41).
- Parameter blocks (40 bytes = 20 slots of 2 bytes): FX 1 from `0x2F8`, FX 2 from `0x320`.
  Parameter *n* in screen order (row by row, page by page) is at `base + 2n`, or 4 addresses for a
  w8 value. The addresses below are FX 2's; for FX 1 subtract `0x28`.
- Writes outside the range are ignored for 16-bit values and clamped for w8 values.
- NOTE / DLY.NOTE / MOD.NOTE fields have no address of their own: they set the delay time or
  frequency next to them from the tap tempo.
- All minimums are raw `0` unless stated.

## Shared ranges

| Parameter | Raw | Display |
|---|---|---|
| REV TIME | `0x00`–`0x53` | 0.3 – 4.9 s (0.1 s, raw 0–46), 5.0 – 9.5 s (0.5 s, 47–56), 10 – 20 s (1 s, 57–67), 25 – 95 s (5 s, 68–82), 99 s (83) |
| INI.DLY, MOD.DLY | `0x0000`–`0x1388` | 0.0 – 500.0 ms (0.1 ms) |
| HI.RATIO, REV.HI, DELAY HI | `0x00`–`0x09` | 0.1 – 1.0 |
| DENSITY, DEPTH, OFFSET, SENSE, LEVEL, DRIVE, MASTER, balances (…/…, BAL) | `0x00`–`0x64` | 0 – 100 (%) |
| FB.GAIN, FB.G, L->R / R->L FBG | `0x00`–`0xC6` | −99 – +99 % |
| LEVEL L/C/R (Delay LCR, Dual Pitch) | `0x00`–`0xC8` | −100 – +100 % |
| FREQ (modulation), FM FREQ | `0x000`–`0x31F` | 0.05 – 40.00 Hz (0.05 Hz) |
| HPF | `0x00`–`0x68` | Thru, then 21 Hz – 8.00 kHz |
| LPF | `0x00`–`0x65` | 50 Hz – 16.0 kHz, then Thru (raw 101) |
| DECAY | `0x00`–`0x9F` | 6 ms – 46.0 s (same scale as dynamics Release) |
| HOLD | `0x00`–`0xD7` | 0.02 ms – 2.13 s (same scale as dynamics Hold) |
| RESO | `0x00`–`0x14` | 0 – 20 |
| WAVE (chorus/flange types) | `0`–`1` | Sine, Tri |
| STAGE | `0`–`7` | 2 – 16 |
| SOURCE (Dyna types) | `0`–`1` | INPUT, MIDI |
| DIR. (Auto Pan, Rev->Pan) | `0`–`4` | L<->R, L-->R, L<--R, Turn L, Turn R |
| TYPE (Mod/Dyna/Multi.Filter) | `0`–`2` | LPF, HPF, BPF |
| DIR (Dyna types) | `0`–`1` | UP, DOWN |
| Delay time, 16-bit, 1350 ms | `0x0000`–`0x34BC` | 0.0 – 1350.0 ms |
| Delay time, 16-bit, 1000 ms | `0x0000`–`0x2710` | 0.0 – 1000.0 ms |
| Delay time, w8, 2730 ms | `0`–`0x6AA4` | 0.0 – 2730.0 ms |
| Delay time, w8, 2725 ms | `0`–`0x6A72` | 0.0 – 2725.0 ms |

Filter frequencies (HPF, LPF, EQ F, FREQ.1–3) share one grid of slightly-under-1/12-octave steps:
`f = 50 Hz · 2^((raw + shift) · log2(6720/50) / 85)` with shift LPF 0, HPF −16, Multi.Filter −10,
EQ F +12. Fitted to LPF 50 Hz / 6.72 kHz; matches every end point to within one digit.

## Types

### 0 Reverb Hall · 1 Reverb Room · 2 Reverb Stage · 3 Reverb Plate
Identical layout and ranges.

| Addr | Param | Raw | Display |
|---|---|---|---|
| `0x320` | REV TIME | `0x53` | shared |
| `0x322` | INI.DLY | `0x1388` | shared |
| `0x324` | HI.RATIO | `0x09` | shared |
| `0x326` | LO.RATIO | `0x17` | 0.1 – 2.4 |
| `0x328` | DIFF. | `0x0A` | 0 – 10 |
| `0x32A` | DENSITY | `0x64` | 0 – 100 % |
| `0x32C` | E/R DLY | `0x3E8` | 0.0 – 100.0 ms |
| `0x32E` | E/R BAL. | `0x64` | 0 – 100 % |
| `0x330` | GATE LVL | `0x3D` | OFF – 0 dB |
| `0x332` | ATTACK | `0x78` | 0 – 120 ms |
| `0x334` | HOLD | `0xD7` | shared |
| `0x336` | DECAY | `0x9F` | shared |
| `0x338` | HPF | `0x68` | shared |
| `0x33A` | LPF | `0x65` | shared |

### 4 Early Ref. · 5 Gate Reverb · 6 Reverse Gate
| Addr | Param | Raw max | Display |
|---|---|---|---|
| `0x320` | TYPE | 4: `0x05` · 5/6: `0x01` | 4: S-Hall, L-Hall, Random, Revers, Plate, Spring · 5/6: Type-A, Type-B |
| `0x322` | ROOMSIZE | `0xC7` | 0.1 – 20.0 |
| `0x324` | LIVENESS | `0x0A` | 0 – 10 |
| `0x326` | INI.DLY | `0x1388` | shared |
| `0x328` | DIFF. | `0x0A` | 0 – 10 |
| `0x32A` | DENSITY | `0x64` | 0 – 100 % |
| `0x32C` | ER NUM. | `0x12` | 1 – 19 |
| `0x32E` | FB.GAIN | `0xC6` | shared |
| `0x330` | HI.RATIO | `0x09` | shared |
| `0x332` | HPF | `0x68` | shared |
| `0x334` | LPF | `0x65` | shared |

### 7 Mono Delay
`0x320` DELAY (w8) `0x6AA4` 0.0–2730.0 ms · NOTE · `0x326` FB.GAIN · `0x328` HI.RATIO · `0x32A` HPF · `0x32C` LPF

### 8 Stereo Delay
`0x320` DELAY L `0x34BC` · NOTE L · `0x324` FB.G L · `0x326` DELAY R `0x34BC` · NOTE R · `0x32A` FB.G R · `0x32C` HI.RATIO · `0x32E` HPF · `0x330` LPF

### 9 Mod.Delay
`0x320` DELAY (w8) `0x6A72` 0.0–2725.0 ms · DLY.NOTE · `0x326` FB.GAIN · `0x328` FREQ · MOD.NOTE · `0x32C` DEPTH · `0x32E` HI.RATIO · `0x330` HPF · `0x332` LPF

### 10 Delay LCR
`0x320` DELAY L (w8) · NOTE L · `0x326` LEVEL L · `0x328` DELAY C (w8) · NOTE C · `0x32E` LEVEL C · `0x330` DELAY R (w8) · NOTE R · `0x336` LEVEL R · `0x338` FB.DLY (w8) · NOTE FB · `0x33E` FB.GAIN · `0x340` HI.RATIO · `0x342` HPF · `0x344` LPF
(all delays w8 `0x6AA4`, 0.0–2730.0 ms; levels −100 – +100 %)

### 11 Echo
`0x320` DELAY L `0x34BC` · NOTE L · `0x324` FB.G L · `0x326` DELAY R `0x34BC` · NOTE R · `0x32A` FB.G R · `0x32C` FB.DLY L `0x34BC` · NOTE FBL · `0x330` L->R FBG · `0x332` FB.DLY R `0x34BC` · NOTE FBR · `0x336` R->L FBG · `0x338` HI.RATIO · `0x33A` HPF · `0x33C` LPF

### 12 Chorus · 14 Symphonic
`0x320` FREQ · NOTE · `0x324` DEPTH · `0x326` MOD.DLY · `0x328` WAVE (Sine, Tri)

### 13 Flange
`0x320` FREQ · NOTE · `0x324` DEPTH · `0x326` MOD.DLY · `0x328` FB.GAIN · `0x32A` WAVE (Sine, Tri)

### 15 Phaser
`0x320` FREQ · NOTE · `0x324` DEPTH · `0x326` FB.GAIN · `0x328` OFFSET 0–100 · `0x32A` STAGE 2–16

### 16 Auto Pan
`0x320` FREQ · NOTE · `0x324` DEPTH · `0x326` DIR. `0x04` (L<->R … Turn R) · `0x328` WAVE `0x02` (Sine, Tri, Square)

### 17 Tremolo
`0x320` FREQ · NOTE · `0x324` DEPTH · `0x326` WAVE `0x02` (Sine, Tri, Square)

### 18 HQ.Pitch
`0x320` PITCH `0x18` −12 – +12 · `0x322` FINE `0x64` −50 – +50 · `0x324` MODE `0x09` 1–10 · `0x326` DELAY `0x2710` 0.0–1000.0 ms · NOTE · `0x32A` FB.GAIN

### 19 Dual Pitch
`0x320` PITCH L `0x30` −24 – +24 · `0x322` FINE L −50 – +50 · `0x324` LEVEL L −100 – +100 · `0x326` PITCH R `0x30` · `0x328` FINE R · `0x32A` LEVEL R · `0x32C` DELAY L `0x2710` · NOTE L · `0x330` FB.G L · `0x332` DELAY R `0x2710` · NOTE R · `0x336` FB.G R · `0x338` MODE `0x09` 1–10

### 20 Rotary
`0x320` ROTATE (STOP, START) · `0x322` SPEED (SLOW, FAST) · `0x324` DRIVE 0–100 · `0x326` ACCEL `0x0A` 0–10 · `0x328` LOW 0–100 · `0x32A` HIGH 0–100 · `0x32C` SLOW `0xC7` 0.05–10.00 Hz · `0x32E` FAST `0xC7` 0.05–10.00 Hz

### 21 Ring Mod.
`0x320` SOURCE (OSC, SELF) · `0x322` OSC FREQ (w8) `0xC350` 0.0–5000.0 Hz · `0x326` FM FREQ · NOTE · `0x32A` DEPTH

### 22 Mod.Filter
`0x320` FREQ · NOTE · `0x324` DEPTH · `0x326` TYPE `0x02` (LPF … BPF) · `0x328` OFFSET · `0x32A` RESO. · `0x32C` PHASE `0x3F` 0.00–354.38° (5.625° steps) · `0x32E` LEVEL

### 23 Distortion
`0x320` DST TYPE `0x04` (DST1, DST2, OVD1, OVD2, CRUNCH) · `0x322` DRIVE · `0x324` MASTER · `0x326` TONE `0x14` −10 – +10 · `0x328` N.GATE `0x14` 0–20

### 24 Amp Simulate
`0x320` AMP TYPE `0x09` (STK-M1, STK-M2, THRASH, MIDBST, CMB-PG, CMB-VR, CMB-DX, CMB-TW, MINI, FLAT) · `0x322` DST TYPE `0x04` (DST1, DST2, OVD1, OVD2, CRUNCH) · `0x324` N.GATE `0x14` · `0x326` DRIVE · `0x328` MASTER · `0x32A` CAB DEP 0–100 % · `0x32C` BASS · `0x32E` MIDDLE · `0x330` TREBLE (0–100) · `0x332` EQ F `0x4C` 99 Hz – 8.00 kHz · `0x334` EQ G `0x30` −12.0 – +12.0 dB · `0x336` EQ Q `0x28` 10.0 – 0.10

### 25 Dyna.Filter
`0x320` SOURCE · `0x322` SENSE · `0x324` TYPE `0x02` (LPF … BPF) · `0x326` OFFSET · `0x328` RESO. · `0x32A` LEVEL · `0x32C` DIR. · `0x32E` DECAY

### 26 Dyna.Flange
`0x320` SOURCE · `0x322` SENSE · `0x324` FB.GAIN · `0x326` OFFSET · `0x328` DIR. · `0x32A` DECAY

### 27 Dyna.Phaser
`0x320` SOURCE · `0x322` SENSE · `0x324` FB.GAIN · `0x326` OFFSET · `0x328` STAGE · `0x32A` DIR. · `0x32C` DECAY

### 28 Rev+Chorus · 29 Rev->Chorus · 32 Rev+Sympho. · 33 Rev->Sympho.
`0x320` REV TIME · `0x322` INI.DLY · `0x324` HI.RATIO · `0x326` DENSITY · `0x328` FREQ · MOD.NOTE · `0x32C` DEPTH · `0x32E` MOD.DLY · `0x330` WAVE · `0x332` HPF · `0x334` LPF · `0x336` balance (REV/CHO; 32/33 label not checked)

### 30 Rev+Flange · 31 Rev->Flange
`0x320` REV TIME · `0x322` INI.DLY · `0x324` HI.RATIO · `0x326` DENSITY · `0x328` FREQ · MOD.NOTE · `0x32C` DEPTH · `0x32E` MOD.DLY · `0x330` FB.GAIN · `0x332` WAVE · `0x334` HPF · `0x336` LPF · `0x338` REV/FLG

### 34 Rev->Pan
`0x320` REV TIME · `0x322` INI.DLY · `0x324` HI.RATIO · `0x326` DENSITY · `0x328` FREQ · MOD.NOTE · `0x32C` DEPTH · `0x32E` DIR. `0x04` (L<->R … Turn R) · `0x330` WAVE `0x02` (Sine, Tri, Square) · `0x332` HPF · `0x334` LPF · `0x336` REV.BAL

### 35 Delay+ER. · 36 Delay->ER.
`0x320` DELAY L `0x2710` · NOTE L · `0x324` FB.GAIN · `0x326` DELAY R `0x2710` · NOTE R · `0x32A` HI.RATIO · `0x32C` FB.DLY `0x2710` · NOTE FB · `0x330` DLY/ER · `0x332` TYPE `0x05` (S-Hall, L-Hall, Random, Revers, Plate, Spring) · `0x334` ROOMSIZE `0xC7` 0.1–20.0 · `0x336` LIVENESS 0–10 · `0x338` INI.DLY · `0x33A` DENSITY · `0x33C` ER NUM. `0x12` 1–19

### 37 Delay+Rev · 38 Delay->Rev
`0x320` DELAY L `0x2710` · NOTE L · `0x324` FB.GAIN · `0x326` DELAY R `0x2710` · NOTE R · `0x32A` DELAY HI · `0x32C` FB.DLY `0x2710` · NOTE FB · `0x330` DLY/REV · `0x332` REV TIME · `0x334` INI.DLY · `0x336` REV.HI · `0x338` DENSITY · `0x33A` HPF · `0x33C` LPF

### 39 Dist->Delay
`0x320` DST TYPE `0x04` (DST1, DST2, OVD1, OVD2, CRUNCH) · `0x322` DRIVE · `0x324` MASTER · `0x326` TONE −10 – +10 · `0x328` N.GATE · `0x32A` DLY.BAL · `0x32C` DELAY (w8) `0x6A72` 0.0–2725.0 ms · DLY.NOTE · `0x332` FB.GAIN · `0x334` HI.RATIO · `0x336` FREQ `0x31F` 0.05–40.00 Hz (doesn't respond to the cursor keys, but takes writes) · MOD.NOTE · `0x33A` DEPTH

### 40 Multi.Filter
`0x320` / `0x322` / `0x324` TYPE 1–3 `0x02` (LPF … BPF) · `0x326` / `0x328` / `0x32A` FREQ.1–3 `0x6E` 28 Hz – 16.0 kHz · `0x32C` / `0x32E` / `0x330` LEVEL 1–3 0–100 · `0x332` / `0x334` / `0x336` RESO.1–3 0–20

### 41 Freeze
`0x320` REC MODE (MANUAL, INPUT) · `0x322` START (w8) · `0x326` PLY MODE `0x02` (MOMENT, CONTI., INPUT) · `0x328` END (w8) · `0x32C` LOOP NUM `0x64` 0–100 · `0x32E` LOOP (w8) · `0x332` TRG LVL `0x3C` −60 – 0 dB · `0x334` REC DLY `0x7D0` −1000 – +1000 ms · `0x336` TRG MASK `0x3E8` 0–1000 ms · `0x338` MIDI TRG `0x3E` (0 OFF, 1–61 notes C1–C6, 62 ALL) · `0x33A` PITCH `0x18` −12 – +12 · `0x33C` FINE `0x64` −50 – +50

START, END and LOOP are sample positions shown in ms (end up to 131067 samples = 2972.0 ms).
They limit each other, so their measured ranges depend on the other two and aren't listed.

## Notes

- **Freeze START / END / LOOP** are sample positions (ms = samples / 44.1). They limit each other,
  so they have no fixed range of their own; the overall limit is 131070 samples (2972.0 ms).
- **HOLD** is assumed to use the same stepped scale as Release/Decay (checked at its end points only).
