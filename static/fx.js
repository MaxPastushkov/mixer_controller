// Effect editors (Effects tab): parameter definitions for the 42 effect types and one editor panel
// per effect. Measured on the desk; see tmp/effects.md.
// Uses clamp/fmtFreq-style helpers from eq.js, EQ_Q_TABLE (eq.js) and releaseTime/holdTime/fmtTime (dyn.js).
//
// State: mixerState.Eff{1,2}Type (0-41) and mixerState.Eff{1,2}Param.P{n}{H,L}, one byte per address.
// Parameter slot n (0-based) is the 16-bit word P{n+1}H:P{n+1}L. Wide values span two slots:
// value = (word(n) << 14) | (word(n+1) & 0x3FFF).

const FX_EFFECTS = [1, 2];
const FX2_ONLY = [18, 41]; // HQ.Pitch and Freeze are only available on FX 2
const FX_SLOTS = 20;

// ---------- Value formats ----------

// Like the desk: whole Hz below 1 kHz, 3 significant digits above (6.72k, 16.0k)
function fmtHz(f) {
    if (f >= 1000) return `${(f / 1000).toPrecision(3)}k Hz`;
    return `${Math.round(f)} Hz`;
}

// Numeric parameter: value(raw) gives the number, format(number) the text; special raw values
// (OFF, Thru) are shown as text.
function num(name, max, value, format, special = {}) {
    return {
        kind: "num", name, max,
        fmt: (raw) => special[raw] ?? format(value(raw)),
        // Typed text -> nearest raw value
        parse(text) {
            const t = text.trim().toLowerCase();
            for (const [raw, label] of Object.entries(special)) {
                if (label.toLowerCase() === t) return +raw;
            }
            let x = parseFloat(t);
            if (Number.isNaN(x)) return null;
            if (/k\b|khz/.test(t)) x *= 1000;
            if (/\bs$/.test(t) && !/ms$/.test(t) && format(1).endsWith("ms")) x *= 1000;
            let best = null;
            for (let raw = 0; raw <= max; raw++) {
                if (raw in special) continue;
                if (best === null || Math.abs(value(raw) - x) < Math.abs(value(best) - x)) best = raw;
            }
            return best;
        },
    };
}

const unit = (u, digits = 0, signed = false) => (v) => `${signed && v > 0 ? "+" : ""}${v.toFixed(digits)}${u ? " " + u : ""}`;
const list = (name, names) => ({ kind: "list", name, max: names.length - 1, names, fmt: (raw) => names[raw] ?? `${raw}` });

// REV TIME: 0.1 s steps to 4.9 s, then 0.5 s to 9.5 s, 1 s to 20 s, 5 s to 95 s, then 99 s
function revTime(raw) {
    if (raw <= 46) return 0.3 + raw * 0.1;
    if (raw <= 56) return 5 + (raw - 47) * 0.5;
    if (raw <= 67) return 10 + (raw - 57);
    if (raw <= 82) return 25 + (raw - 68) * 5;
    return 99;
}

// Filter frequencies share one grid of slightly-under-1/12-octave steps, fitted to the desk
// (LPF raw 0 = 50 Hz, raw 85 = 6.72 kHz); it also gives LPF 16.0k at raw 100, HPF 8.00k at raw 104
// and Multi.Filter 28 Hz - 16.0 kHz. `shift` maps a parameter's raw value onto the grid.
const FILTER_STEP = Math.log2(6720 / 50) / 85;
const filterHz = (shift) => (raw) => 50 * Math.pow(2, (raw + shift) * FILTER_STEP);

const MIDI_NOTES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];

// ---------- Parameter definitions ----------

const P = {
    revTime: num("REV TIME", 0x53, revTime, (v) => `${v < 5 ? v.toFixed(1) : v} s`),
    iniDly: num("INI.DLY", 0x1388, (r) => r / 10, unit("ms", 1)),
    hiRatio: num("HI.RATIO", 9, (r) => (r + 1) / 10, unit("", 1)),
    loRatio: num("LO.RATIO", 0x17, (r) => (r + 1) / 10, unit("", 1)),
    diff: num("DIFF.", 10, (r) => r, unit("")),
    density: num("DENSITY", 100, (r) => r, unit("%")),
    erDly: num("E/R DLY", 1000, (r) => r / 10, unit("ms", 1)),
    erBal: num("E/R BAL.", 100, (r) => r, unit("%")),
    gateLvl: num("GATE LVL", 0x3D, (r) => r - 61, unit("dB"), { 0: "OFF" }),
    attack: num("ATTACK", 120, (r) => r, unit("ms")),
    hold: num("HOLD", 0xD7, holdTime, fmtTime),
    decay: num("DECAY", 0x9F, releaseTime, fmtTime),
    hpf: num("HPF", 0x68, filterHz(-16), fmtHz, { 0: "Thru" }),
    lpf: num("LPF", 0x65, filterHz(0), fmtHz, { 101: "Thru" }),
    fbGain: num("FB.GAIN", 0xC6, (r) => r - 99, unit("%", 0, true)),
    level: num("LEVEL", 0xC8, (r) => r - 100, unit("%", 0, true)),
    freq: num("FREQ.", 0x31F, (r) => (r + 1) * 0.05, unit("Hz", 2)),
    modDly: num("MOD.DLY", 0x1388, (r) => r / 10, unit("ms", 1)),
    depth: num("DEPTH", 100, (r) => r, unit("%")),
    pct: (name) => num(name, 100, (r) => r, unit("%")),
    plain: (name, max, offset = 0, signed = false) => num(name, max, (r) => r + offset, unit("", 0, signed)),
    delay: (name, max) => num(name, max, (r) => r / 10, unit("ms", 1)),
    wave2: list("WAVE", ["Sine", "Tri"]),
    wave3: list("WAVE", ["Sine", "Tri", "Square"]),
    dir5: list("DIR.", ["L<->R", "L-->R", "L<--R", "Turn L", "Turn R"]),
    filter: (name = "TYPE") => list(name, ["LPF", "HPF", "BPF"]),
    reso: (name = "RESO.") => num(name, 20, (r) => r, unit("")),
    stage: num("STAGE", 7, (r) => 2 * (r + 1), unit("")),
    source: list("SOURCE", ["INPUT", "MIDI"]),
    dirUpDown: list("DIR.", ["UP", "DOWN"]),
    erType: list("TYPE", ["S-Hall", "L-Hall", "Random", "Revers", "Plate", "Spring"]),
    roomSize: num("ROOMSIZE", 0xC7, (r) => (r + 1) / 10, unit("", 1)),
    liveness: num("LIVENESS", 10, (r) => r, unit("")),
    erNum: num("ER NUM.", 0x12, (r) => r + 1, unit("")),
    dstType: list("DST TYPE", ["DST1", "DST2", "OVD1", "OVD2", "CRUNCH"]),
    tone: num("TONE", 0x14, (r) => r - 10, unit("", 0, true)),
    nGate: num("N.GATE", 0x14, (r) => r, unit("")),
    pitch: (name, semitones) => num(name, semitones * 2, (r) => r - semitones, unit("", 0, true)),
    fine: (name = "FINE") => num(name, 100, (r) => r - 50, unit("", 0, true)),
    mode: num("MODE", 9, (r) => r + 1, unit("")),
    samples: (name) => num(name, 131070, (r) => r / 44.1, unit("ms", 1)),
};

const named = (def, name) => ({ ...def, name });
const wide = (def) => ({ ...def, wide: true });

// Parameters in screen order; null marks a slot the desk fills itself (NOTE fields follow the
// delay time or frequency and have no control of their own)
const REVERB = [P.revTime, P.iniDly, P.hiRatio, P.loRatio, P.diff, P.density, P.erDly, P.erBal, P.gateLvl, P.attack, P.hold, P.decay, P.hpf, P.lpf];
const EARLY = (types) => [list("TYPE", types), P.roomSize, P.liveness, P.iniDly, P.diff, P.density, P.erNum, P.fbGain, P.hiRatio, P.hpf, P.lpf];
const REV_MOD = (mod, balance) => [P.revTime, P.iniDly, P.hiRatio, P.density, P.freq, null, P.depth, ...mod, P.hpf, P.lpf, P.pct(balance)];
const DLY_1000 = P.delay("DELAY", 0x2710);

const FX_TYPES = [
    { name: "Reverb Hall", params: REVERB },
    { name: "Reverb Room", params: REVERB },
    { name: "Reverb Stage", params: REVERB },
    { name: "Reverb Plate", params: REVERB },
    { name: "Early Ref.", params: EARLY(P.erType.names) },
    { name: "Gate Reverb", params: EARLY(["Type-A", "Type-B"]) },
    { name: "Reverse Gate", params: EARLY(["Type-A", "Type-B"]) },
    { name: "Mono Delay", params: [wide(P.delay("DELAY", 0x6AA4)), null, null, P.fbGain, P.hiRatio, P.hpf, P.lpf] },
    { name: "Stereo Delay", params: [P.delay("DELAY L", 0x34BC), null, named(P.fbGain, "FB.G L"), P.delay("DELAY R", 0x34BC), null, named(P.fbGain, "FB.G R"), P.hiRatio, P.hpf, P.lpf] },
    { name: "Mod.Delay", params: [wide(P.delay("DELAY", 0x6A72)), null, null, P.fbGain, P.freq, null, P.depth, P.hiRatio, P.hpf, P.lpf] },
    { name: "Delay LCR", params: [
        wide(P.delay("DELAY L", 0x6AA4)), null, null, named(P.level, "LEVEL L"),
        wide(P.delay("DELAY C", 0x6AA4)), null, null, named(P.level, "LEVEL C"),
        wide(P.delay("DELAY R", 0x6AA4)), null, null, named(P.level, "LEVEL R"),
        wide(P.delay("FB.DLY", 0x6AA4)), null, null, P.fbGain, P.hiRatio, P.hpf, P.lpf] },
    { name: "Echo", params: [
        P.delay("DELAY L", 0x34BC), null, named(P.fbGain, "FB.G L"),
        P.delay("DELAY R", 0x34BC), null, named(P.fbGain, "FB.G R"),
        P.delay("FB.DLY L", 0x34BC), null, named(P.fbGain, "L->R FBG"),
        P.delay("FB.DLY R", 0x34BC), null, named(P.fbGain, "R->L FBG"),
        P.hiRatio, P.hpf, P.lpf] },
    { name: "Chorus", params: [P.freq, null, P.depth, P.modDly, P.wave2] },
    { name: "Flange", params: [P.freq, null, P.depth, P.modDly, P.fbGain, P.wave2] },
    { name: "Symphonic", params: [P.freq, null, P.depth, P.modDly, P.wave2] },
    { name: "Phaser", params: [P.freq, null, P.depth, P.fbGain, P.plain("OFFSET", 100), P.stage] },
    { name: "Auto Pan", params: [P.freq, null, P.depth, P.dir5, P.wave3] },
    { name: "Tremolo", params: [P.freq, null, P.depth, P.wave3] },
    { name: "HQ.Pitch", params: [P.pitch("PITCH", 12), P.fine(), P.mode, DLY_1000, null, P.fbGain] },
    { name: "Dual Pitch", params: [
        P.pitch("PITCH L", 24), P.fine("FINE L"), named(P.level, "LEVEL L"),
        P.pitch("PITCH R", 24), P.fine("FINE R"), named(P.level, "LEVEL R"),
        P.delay("DELAY L", 0x2710), null, named(P.fbGain, "FB.G L"),
        P.delay("DELAY R", 0x2710), null, named(P.fbGain, "FB.G R"), P.mode] },
    { name: "Rotary", params: [
        list("ROTATE", ["STOP", "START"]), list("SPEED", ["SLOW", "FAST"]), P.pct("DRIVE"),
        P.plain("ACCEL", 10), P.pct("LOW"), P.pct("HIGH"),
        num("SLOW", 0xC7, (r) => (r + 1) * 0.05, unit("Hz", 2)), num("FAST", 0xC7, (r) => (r + 1) * 0.05, unit("Hz", 2))] },
    { name: "Ring Mod.", params: [list("SOURCE", ["OSC", "SELF"]), wide(num("OSC FREQ", 50000, (r) => r / 10, unit("Hz", 1))), null, named(P.freq, "FM FREQ."), null, P.depth] },
    { name: "Mod.Filter", params: [P.freq, null, P.depth, P.filter(), P.plain("OFFSET", 100), P.reso(), num("PHASE", 0x3F, (r) => r * 5.625, unit("°", 2)), P.plain("LEVEL", 100)] },
    { name: "Distortion", params: [P.dstType, P.plain("DRIVE", 100), P.plain("MASTER", 100), P.tone, P.nGate] },
    { name: "Amp Simulate", params: [
        list("AMP TYPE", ["STK-M1", "STK-M2", "THRASH", "MIDBST", "CMB-PG", "CMB-VR", "CMB-DX", "CMB-TW", "MINI", "FLAT"]),
        P.dstType, P.nGate, P.plain("DRIVE", 100), P.plain("MASTER", 100), P.pct("CAB DEP"),
        P.plain("BASS", 100), P.plain("MIDDLE", 100), P.plain("TREBLE", 100),
        num("EQ F", 0x4C, filterHz(12), fmtHz), num("EQ G", 0x30, (r) => (r - 24) / 2, unit("dB", 1, true)),
        num("EQ Q", 0x28, (r) => EQ_Q_TABLE[r], (v) => `${v}`)] },
    { name: "Dyna.Filter", params: [P.source, P.plain("SENSE", 100), P.filter(), P.plain("OFFSET", 100), P.reso(), P.plain("LEVEL", 100), P.dirUpDown, P.decay] },
    { name: "Dyna.Flange", params: [P.source, P.plain("SENSE", 100), P.fbGain, P.plain("OFFSET", 100), P.dirUpDown, P.decay] },
    { name: "Dyna.Phaser", params: [P.source, P.plain("SENSE", 100), P.fbGain, P.plain("OFFSET", 100), P.stage, P.dirUpDown, P.decay] },
    { name: "Rev+Chorus", params: REV_MOD([P.modDly, P.wave2], "REV/CHO") },
    { name: "Rev->Chorus", params: REV_MOD([P.modDly, P.wave2], "REV/CHO") },
    { name: "Rev+Flange", params: REV_MOD([P.modDly, P.fbGain, P.wave2], "REV/FLG") },
    { name: "Rev->Flange", params: REV_MOD([P.modDly, P.fbGain, P.wave2], "REV/FLG") },
    { name: "Rev+Sympho.", params: REV_MOD([P.modDly, P.wave2], "REV/SYM") },
    { name: "Rev->Sympho.", params: REV_MOD([P.modDly, P.wave2], "REV/SYM") },
    { name: "Rev->Pan", params: REV_MOD([P.dir5, P.wave3], "REV.BAL") },
    ...["Delay+ER.", "Delay->ER."].map((name) => ({ name, params: [
        P.delay("DELAY L", 0x2710), null, P.fbGain, P.delay("DELAY R", 0x2710), null, P.hiRatio,
        P.delay("FB.DLY", 0x2710), null, P.pct("DLY/ER"),
        P.erType, P.roomSize, P.liveness, P.iniDly, P.density, P.erNum] })),
    ...["Delay+Rev", "Delay->Rev"].map((name) => ({ name, params: [
        P.delay("DELAY L", 0x2710), null, P.fbGain, P.delay("DELAY R", 0x2710), null, named(P.hiRatio, "DELAY HI"),
        P.delay("FB.DLY", 0x2710), null, P.pct("DLY/REV"),
        P.revTime, P.iniDly, named(P.hiRatio, "REV.HI"), P.density, P.hpf, P.lpf] })),
    { name: "Dist->Delay", params: [
        P.dstType, P.plain("DRIVE", 100), P.plain("MASTER", 100), P.tone, P.nGate, P.pct("DLY.BAL"),
        wide(P.delay("DELAY", 0x6A72)), null, null, P.fbGain, P.hiRatio, P.freq, null, P.depth] },
    { name: "Multi.Filter", params: [
        P.filter("TYPE 1"), P.filter("TYPE 2"), P.filter("TYPE 3"),
        ...[1, 2, 3].map((n) => num(`FREQ.${n}`, 0x6E, filterHz(-10), fmtHz)),
        ...[1, 2, 3].map((n) => P.plain(`LEVEL ${n}`, 100)),
        ...[1, 2, 3].map((n) => P.reso(`RESO.${n}`))] },
    { name: "Freeze", params: [
        list("REC MODE", ["MANUAL", "INPUT"]), wide(P.samples("START")), null,
        list("PLY MODE", ["MOMENT", "CONTI.", "INPUT"]), wide(P.samples("END")), null,
        P.plain("LOOP NUM", 100), wide(P.samples("LOOP")), null,
        num("TRG LVL", 0x3C, (r) => r - 60, unit("dB")),
        num("REC DLY", 0x7D0, (r) => r - 1000, unit("ms", 0, true)),
        num("TRG MASK", 0x3E8, (r) => r, unit("ms")),
        list("MIDI TRG", ["OFF", ...Array.from({ length: 61 }, (_, i) => `${MIDI_NOTES[i % 12]}${Math.floor(i / 12) + 1}`), "ALL"]),
        P.pitch("PITCH", 12), P.fine()] },
];

// Turn each type's list into [{slot, def}] (slot = 16-bit word index from the block start)
for (const type of FX_TYPES) {
    type.slots = [];
    type.params.forEach((def, slot) => { if (def) type.slots.push({ slot, def }); });
}

// ---------- State access ----------

const slotKey = (slot, half) => `P${slot + 1}${half}`;

function fxWord(effect, slot) {
    const p = mixerState[`Eff${effect}Param`];
    return ((p[slotKey(slot, "H")] ?? 0) << 8) | (p[slotKey(slot, "L")] ?? 0);
}

function fxValue(effect, slot, isWide) {
    if (!isWide) return fxWord(effect, slot);
    return (fxWord(effect, slot) << 14) | (fxWord(effect, slot + 1) & 0x3FFF);
}

// Raw value -> the bytes it occupies, as [slot, H, L] for each 16-bit word
function fxWords(slot, value, isWide) {
    if (!isWide) return [[slot, value >> 8, value & 0xFF]];
    const hi = value >> 14, lo = value & 0x3FFF;
    return [[slot, hi >> 8, hi & 0xFF], [slot + 1, lo >> 8, lo & 0xFF]];
}

function setFxParam(effect, slot, value, isWide) {
    const words = fxWords(slot, value, isWide);
    const nibbles = [];
    for (const [s, h, l] of words) {
        updateState({ control: dotToObj(`Eff${effect}Param.${slotKey(s, "H")}`), value: h });
        updateState({ control: dotToObj(`Eff${effect}Param.${slotKey(s, "L")}`), value: l });
        nibbles.push(h >> 4, h & 0x0F, l >> 4, l & 0x0F);
    }
    fetch(window.location.origin + "/eff_param", {
        method: "POST",
        body: JSON.stringify({ control: dotToObj(`Eff${effect}Param.${slotKey(slot, "H")}`), nibbles, client_id: uid }),
        headers: { "Content-Type": "application/json" },
    });
}

// Type changes wait for the desk: it loads the type's defaults, the server requests a scene dump,
// and the panel stays blocked until the dump has delivered the new type and its parameters.
const FX_SETTLE_MS = 150;    // quiet time after the last parameter byte
const FX_TIMEOUT_MS = 5000;  // give up if no dump arrives (e.g. server or desk offline)
const fxPending = {};        // fxPending[effect] = { type, sawType, settle, timeout }

function setFxType(effect, type) {
    clearFxPending(effect);
    const pending = { type, sawType: false, settle: 0 };
    pending.timeout = setTimeout(() => {
        finishFxPending(effect);
        showFxNotice(effect, "No response from the desk");
    }, FX_TIMEOUT_MS);
    fxPending[effect] = pending;
    showFxLoading(effect, FX_TYPES[type].name);

    fetch(window.location.origin + "/eff_type", {
        method: "POST",
        body: JSON.stringify({ effect, value: type, client_id: uid }),
        headers: { "Content-Type": "application/json" },
    }).then((res) => {
        if (!res.ok) throw new Error(res.status);
    }).catch(() => {
        finishFxPending(effect);
        showFxNotice(effect, "The server rejected the change");
    });
}

function clearFxPending(effect) {
    const pending = fxPending[effect];
    if (!pending) return;
    clearTimeout(pending.settle);
    clearTimeout(pending.timeout);
    delete fxPending[effect];
}

function finishFxPending(effect) {
    clearFxPending(effect);
    fxPanels[effect].el.classList.remove("loading");
    syncFxPanel(effect);
}

// Called for every Eff state change while a type change is pending
function trackFxPending(effect, kind) {
    const pending = fxPending[effect];
    if (!pending) return;
    if (kind === "Type" && mixerState[`Eff${effect}Type`] === pending.type) pending.sawType = true;
    if (!pending.sawType) return;
    // The dump sends the type before its parameters: wait until the parameter bytes stop
    clearTimeout(pending.settle);
    pending.settle = setTimeout(() => finishFxPending(effect), FX_SETTLE_MS);
}

function showFxLoading(effect, name) {
    const panel = fxPanels[effect];
    panel.overlay.textContent = `Loading ${name}\u2026`;
    panel.overlay.classList.remove("notice");
    panel.el.classList.add("loading");
}

function showFxNotice(effect, text) {
    const panel = fxPanels[effect];
    panel.notice.textContent = text;
    panel.notice.hidden = false;
    clearTimeout(panel.noticeTimer);
    panel.noticeTimer = setTimeout(() => { panel.notice.hidden = true; }, 4000);
}

// ---------- Editor panels ----------

// Types grouped by kind for the picker; every type appears exactly once
const FX_GROUPS = [
    { name: "Reverb", color: "#56ccf2", types: [0, 1, 2, 3, 4, 5, 6] },
    { name: "Delay", color: "#6fcf97", types: [7, 8, 9, 10, 11] },
    { name: "Modulation", color: "#bb6bd9", types: [12, 13, 14, 15, 16, 17, 20, 21] },
    { name: "Pitch", color: "#f2c94c", types: [18, 19] },
    { name: "Filter", color: "#f2994a", types: [22, 40] },
    { name: "Dynamic", color: "#eb5757", types: [25, 26, 27] },
    { name: "Distortion", color: "#ff7eb6", types: [23, 24, 39] },
    { name: "Reverb + Mod", color: "#9b8cff", types: [28, 29, 30, 31, 32, 33, 34] },
    { name: "Delay + Reverb", color: "#4fd1c5", types: [35, 36, 37, 38] },
    { name: "Sampling", color: "#a0aec0", types: [41] },
];
const FX_GROUP_OF = {};
for (const group of FX_GROUPS) for (const t of group.types) FX_GROUP_OF[t] = group;
console.assert(Object.keys(FX_GROUP_OF).length === FX_TYPES.length, "every effect type needs a group");

const fxPanels = {}; // fxPanels[effect] = { el, typeButton, grid, type, cells: [{ slot, def, input, output }] }

function buildFxPanel(effect) {
    const el = document.createElement("section");
    el.className = "fx-panel";
    el.innerHTML = `
        <div class="fx-panel-header">
            <h2>FX ${effect}</h2>
            <button type="button" class="fx-type" aria-haspopup="dialog">
                <span class="fx-type-group"></span>
                <span class="fx-type-name"></span>
                <span class="fx-type-caret" aria-hidden="true">&#9662;</span>
            </button>
        </div>
        <p class="fx-notice" role="status" hidden></p>
        <div class="fx-grid"></div>
        <div class="fx-loading" aria-live="polite"></div>`;

    const typeButton = el.querySelector(".fx-type");
    typeButton.addEventListener("click", () => openFxPicker(effect));

    fxPanels[effect] = {
        el, typeButton, grid: el.querySelector(".fx-grid"), type: null, cells: [],
        overlay: el.querySelector(".fx-loading"), notice: el.querySelector(".fx-notice"),
    };
    return el;
}

// ---------- Type picker ----------
// One dialog shared by both effects: all types as tiles, grouped by kind. The groups flow into
// columns, so on a tablet every type is visible at once.

const fxPicker = { el: null, effect: null, tiles: [] };

function buildFxPicker() {
    const dialog = document.createElement("dialog");
    dialog.id = "fx-picker";
    dialog.innerHTML = `
        <div class="eq-header">
            <h2><span class="fx-picker-title"></span><small>Effect type</small></h2>
            <button type="button" class="eq-close" aria-label="Close">&times;</button>
        </div>
        <div class="fx-picker-groups"></div>`;
    dialog.querySelector(".eq-close").addEventListener("click", () => dialog.close());
    closeOnBackdropClick(dialog);

    const groups = dialog.querySelector(".fx-picker-groups");
    for (const group of FX_GROUPS) {
        const section = document.createElement("section");
        section.className = "fx-picker-group";
        section.style.setProperty("--group", group.color);
        section.innerHTML = `<h3>${group.name}</h3><div class="fx-picker-tiles"></div>`;
        const tiles = section.querySelector(".fx-picker-tiles");
        for (const t of group.types) {
            const tile = document.createElement("button");
            tile.type = "button";
            tile.className = "fx-tile";
            tile.innerHTML = `<span class="num">${t + 1}</span><span class="label">${FX_TYPES[t].name}</span>`;
            tile.addEventListener("click", () => {
                setFxType(fxPicker.effect, t);
                dialog.close();
            });
            fxPicker.tiles[t] = tile;
            tiles.appendChild(tile);
        }
        groups.appendChild(section);
    }

    document.body.appendChild(dialog);
    fxPicker.el = dialog;
}

function openFxPicker(effect) {
    fxPicker.effect = effect;
    fxPicker.el.querySelector(".fx-picker-title").textContent = `FX ${effect}`;
    const current = mixerState[`Eff${effect}Type`];
    fxPicker.tiles.forEach((tile, t) => {
        const blocked = FX2_ONLY.includes(t) && effect !== 2;
        tile.disabled = blocked;
        tile.title = blocked ? "Only available on FX 2" : "";
        tile.classList.toggle("current", t === current);
        tile.setAttribute("aria-pressed", t === current);
    });
    fxPicker.el.showModal();
    fxPicker.tiles[current]?.focus();
}

function buildFxCells(effect) {
    const panel = fxPanels[effect];
    const type = FX_TYPES[mixerState[`Eff${effect}Type`]] ?? FX_TYPES[0];
    panel.type = type;
    panel.grid.innerHTML = "";
    panel.cells = type.slots.map(({ slot, def }) => {
        const cell = document.createElement("div");
        cell.className = "fx-param";
        const name = document.createElement("span");
        name.className = "name";
        name.textContent = def.name;
        cell.appendChild(name);

        let input, output;
        if (def.kind === "list") {
            input = document.createElement("select");
            def.names.forEach((label, i) => input.add(new Option(label, i)));
            input.addEventListener("change", () => setFxParam(effect, slot, +input.value, def.wide));
            cell.appendChild(input);
        } else {
            input = document.createElement("input");
            input.type = "range";
            input.min = 0;
            input.max = def.max;
            input.className = "input-knob";
            input.dataset.diameter = 36;
            input.dataset.fgcolor = "#56ccf2";
            // Own oninput so initControls (index.js) leaves it alone
            input.setAttribute("oninput", "");
            input.addEventListener("input", () => setFxParam(effect, slot, +input.value, def.wide));
            cell.appendChild(input);

            // Readout doubles as a text field: type a value (e.g. "350 ms", "2.5k") and press Enter
            output = document.createElement("input");
            output.type = "text";
            output.className = "fx-value";
            output.spellcheck = false;
            output.addEventListener("focus", () => output.select());
            output.addEventListener("keydown", (ev) => {
                if (ev.key === "Enter") output.blur();
                if (ev.key === "Escape") { output.value = def.fmt(+input.value); output.blur(); }
            });
            output.addEventListener("change", () => {
                const raw = def.parse(output.value);
                if (raw !== null) setFxParam(effect, slot, raw, def.wide);
                syncFxPanel(effect);
            });
            cell.appendChild(output);
        }
        panel.grid.appendChild(cell);
        return { slot, def, input, output };
    });
    // Style the new knobs immediately (only available once input-knobs has loaded)
    window.inputKnobsInit?.(panel.grid);
}

function syncFxPanel(effect) {
    const panel = fxPanels[effect];
    const typeIndex = mixerState[`Eff${effect}Type`];
    if (panel.type !== FX_TYPES[typeIndex]) buildFxCells(effect);
    const group = FX_GROUP_OF[typeIndex];
    panel.typeButton.style.setProperty("--group", group?.color ?? "#56ccf2");
    panel.typeButton.querySelector(".fx-type-group").textContent = group?.name ?? "";
    panel.typeButton.querySelector(".fx-type-name").textContent = `${typeIndex + 1}. ${FX_TYPES[typeIndex]?.name ?? "?"}`;

    for (const cell of panel.cells) {
        const raw = Math.min(fxValue(effect, cell.slot, cell.def.wide), cell.def.max);
        if (+cell.input.value !== raw) {
            cell.input.value = raw;
            cell.input.redraw?.();
        }
        if (cell.output && document.activeElement !== cell.output) cell.output.value = cell.def.fmt(raw);
    }
}

// ---------- State change hook ----------

const fxDirty = new Set();
let fxFrame = 0;

stateListeners.push((path) => {
    const m = /^Eff([12])(Type|Param)$/.exec(path[0]);
    if (!m) return;
    const effect = +m[1];
    trackFxPending(effect, m[2]);
    // Batch redraws: a scene dump delivers every byte separately. A panel waiting for a type
    // change is redrawn once, when the change has fully arrived.
    fxDirty.add(effect);
    if (!fxFrame) {
        fxFrame = requestAnimationFrame(() => {
            for (const dirty of fxDirty) {
                if (!fxPending[dirty]) syncFxPanel(dirty);
            }
            fxDirty.clear();
            fxFrame = 0;
        });
    }
});

function createFxEditors(container) {
    buildFxPicker();
    const wrap = document.createElement("div");
    wrap.className = "fx-editors";
    for (const effect of FX_EFFECTS) {
        wrap.appendChild(buildFxPanel(effect));
        syncFxPanel(effect);
    }
    container.appendChild(wrap);
}
