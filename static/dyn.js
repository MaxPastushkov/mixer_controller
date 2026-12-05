// Dynamics: parameter definitions per type, strip thumbnails and the dynamics dialog.
// A dynamics target ("ch") is the dot path below DynType, e.g. "Channel.CH1" or "Bus.Aux1".
// Uses svgEl, clamp and index from eq.js / index.js.

// Raw DynType value -> type name
const DYN_TYPES = ["Comp", "Gate", "Ducking", "Expand", "Compand-H", "Compand-S"];
const DYN_SLOTS = ["P1", "P2", "P3", "P4", "P5", "P6"];

const DYN_RATIOS = [1, 1.1, 1.3, 1.5, 1.7, 2, 2.5, 3, 3.5, 4, 5, 6, 8, 10, 20, Infinity];

// Like the desk: whole ms below 1 s, 3 significant digits in seconds without a trailing ".0"
// (1.30 s, 10 s, 32.6 s). Below 1 ms (short hold times) keep two significant digits.
function fmtTime(ms) {
    if (ms >= 1000) return `${(ms / 1000).toPrecision(3).replace(/\.0$/, "")} s`;
    if (ms >= 1) return `${Math.round(ms)} ms`;
    return `${Number(ms.toPrecision(2))} ms`;
}

// Times on the desk use a stepped scale: one base step per value up to 0x20, then the step
// doubles every 16 values (0x21-0x30 = 2 steps each, 0x31-0x40 = 4, ...).
// Fitted to 86 release values read off the desk: all within ±1 in the last displayed digit.
function timeSteps(v) {
    if (v <= 0x20) return v + 1;
    const k = Math.floor((v - 1) / 16); // values 16k+1 .. 16k+16 share a step size
    return timeSteps(16 * k) + (v - 16 * k) * 2 ** (k - 1);
}

const steppedTime = (baseMs) => (v) => baseMs * timeSteps(v);
// Release/decay: best-fit base step, 5.8 ms - 46 s
const releaseTime = steppedTime(5.8035);
// Hold: assumed to use the same scale; this base gives the 0.02 ms - 2.13 s end points
const holdTime = steppedTime(0.0226);

// Parameter definitions. key: what the value means for the curve preview;
// value: raw -> number for the preview; fmt: raw -> display text.
const DYN_DEF = {
    threshold: { key: "threshold", name: "Threshold", max: 0x36, value: (v) => v - 54, fmt: (v) => `${v - 54} dB` },
    attack: { key: "attack", name: "Attack", max: 0x78, value: (v) => v, fmt: (v) => `${v} ms` },
    outGain: { key: "gain", name: "Out Gain", max: 0x24, value: (v) => v / 2, fmt: (v) => `+${(v / 2).toFixed(1)} dB` },
    range: { key: "range", name: "Range", max: 0x46, value: (v) => v - 70, fmt: (v) => `${v - 70} dB` },
    release: { key: "release", name: "Release", max: 0x9F, value: releaseTime, fmt: (v) => fmtTime(releaseTime(v)) },
    decay: { key: "release", name: "Decay", max: 0x9F, value: releaseTime, fmt: (v) => fmtTime(releaseTime(v)) },
    // Knee width per step is a guess (used for the preview only)
    knee: { key: "knee", name: "Knee", max: 5, value: (v) => v * 4, fmt: (v) => (v === 0 ? "Hard" : `${v}`) },
    hold: { key: "hold", name: "Hold", max: 0xD7, value: holdTime, fmt: (v) => fmtTime(holdTime(v)) },
    width: { key: "width", name: "Width", max: 0x59, value: (v) => v + 1, fmt: (v) => `${v + 1} dB` },
    ratio: { key: "ratio", name: "Ratio", max: 0x0F, value: (v) => DYN_RATIOS[v], fmt: (v) => `${DYN_RATIOS[v] === Infinity ? "∞" : DYN_RATIOS[v]}:1` },
};

// What each slot means per type, in the slot order of state_map.rs. null = unused by that type.
const COMP_LIKE = { P1: DYN_DEF.threshold, P2: DYN_DEF.attack, P3: DYN_DEF.outGain, P4: DYN_DEF.release, P5: DYN_DEF.knee, P6: DYN_DEF.ratio };
const GATE_LIKE = { P1: DYN_DEF.threshold, P2: DYN_DEF.attack, P3: DYN_DEF.range, P4: DYN_DEF.decay, P5: DYN_DEF.hold, P6: null };
const COMPANDER = { ...COMP_LIKE, P5: DYN_DEF.width };

const DYN_PARAMS = {
    "Comp": COMP_LIKE,
    "Gate": GATE_LIKE,
    "Ducking": GATE_LIKE,
    "Expand": COMP_LIKE,
    "Compand-H": COMPANDER,
    "Compand-S": COMPANDER,
};

const DYN_SHORT = { "Comp": "COMP", "Gate": "GATE", "Ducking": "DUCK", "Expand": "EXP", "Compand-H": "CMP-H", "Compand-S": "CMP-S" };

function dynState(ch) {
    const path = ch.split('.');
    const typeRaw = index(mixerState, ["DynType", ...path]);
    const type = DYN_TYPES[typeRaw] ?? "Comp";
    const defs = DYN_PARAMS[type];

    const raw = {};
    const val = {};
    for (const slot of DYN_SLOTS) {
        raw[slot] = index(mixerState, ["DynParam", slot, ...path]);
        const def = defs[slot];
        if (def) val[def.key] = def.value(Math.min(raw[slot], def.max));
    }
    return { on: !!index(mixerState, ["DynEnable", ...path]), type, typeRaw, defs, raw, val };
}

// ---------- Static gain curve (input dB -> output dB) ----------
// An approximation for the preview: Yamaha's exact curves (knee shape, compander behaviour,
// ducking key source) aren't documented in the notes.

function compress(x, t, r, knee) {
    if (knee > 0 && Math.abs(x - t) <= knee / 2) {
        // Quadratic soft knee
        return x + (1 / r - 1) * Math.pow(x - t + knee / 2, 2) / (2 * knee);
    }
    return x <= t ? x : t + (x - t) / r;
}

function dynTransfer(type, v, x) {
    switch (type) {
        case "Comp":
            return compress(x, v.threshold, v.ratio, v.knee) + v.gain;
        case "Expand":
            return (x >= v.threshold ? x : v.threshold + (x - v.threshold) * v.ratio) + v.gain;
        case "Gate":
            return x < v.threshold ? x + v.range : x;
        case "Ducking":
            // Normally keyed from another source; shown here as if keyed by the channel itself
            return x >= v.threshold ? x + v.range : x;
        case "Compand-H":
        case "Compand-S": {
            // Compress above the threshold, expand (2:1) below threshold - width; soft version gets a knee
            const below = v.threshold - v.width;
            const y = x < below ? below + (x - below) * 2 : compress(x, v.threshold, v.ratio, type === "Compand-S" ? 6 : 0);
            return y + v.gain;
        }
    }
    return x;
}

const DYN_IN_MIN = -60;
const DYN_IN_MAX = 0;
const DYN_OUT_MIN = -60;
const DYN_OUT_MAX = 18;

function dynScale(x0, x1, y0, y1) {
    return {
        x: (db) => x0 + (x1 - x0) * (db - DYN_IN_MIN) / (DYN_IN_MAX - DYN_IN_MIN),
        y: (db) => y1 - (y1 - y0) * (clamp(db, DYN_OUT_MIN, DYN_OUT_MAX) - DYN_OUT_MIN) / (DYN_OUT_MAX - DYN_OUT_MIN),
        x0, x1, y0, y1,
    };
}

function dynPath(scale, state, points) {
    const xs = [];
    for (let i = 0; i < points; i++) {
        xs.push(DYN_IN_MIN + (DYN_IN_MAX - DYN_IN_MIN) * i / (points - 1));
    }

    // Also sample exactly at the breakpoints, from just below and on them, so steps (gate,
    // ducking) come out vertical and corners sharp instead of falling between two samples
    const v = state.val;
    const breaks = [v.threshold];
    if (v.knee) breaks.push(v.threshold - v.knee / 2, v.threshold + v.knee / 2);
    if (v.width !== undefined) breaks.push(v.threshold - v.width);
    for (const b of breaks) {
        if (b > DYN_IN_MIN && b < DYN_IN_MAX) xs.push(b - 1e-6, b);
    }
    xs.sort((a, b) => a - b);

    return xs.map((x, i) => {
        const y = dynTransfer(state.type, v, x);
        return `${i ? "L" : "M"}${scale.x(x).toFixed(1)},${scale.y(y).toFixed(1)}`;
    }).join("");
}

// ---------- Strip thumbnails ----------

const DYN_THUMB_SCALE = dynScale(1, 55, 2, 30);

function createDynThumb(ch, title) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "dyn-thumb";
    button.dataset.ch = ch;
    button.title = `${title} dynamics`;

    const svg = svgEl("svg", { viewBox: "0 0 56 32", "aria-hidden": "true" }, button);
    const s = DYN_THUMB_SCALE;
    svgEl("line", { class: "unity", x1: s.x(DYN_IN_MIN), y1: s.y(DYN_IN_MIN), x2: s.x(DYN_IN_MAX), y2: s.y(DYN_IN_MAX) }, svg);
    svgEl("text", { class: "type", x: 3, y: 9 }, svg);
    svgEl("path", { class: "curve" }, svg);

    button.addEventListener("click", () => openDyn(ch, title));
    drawDynThumb(button);
    return button;
}

function drawDynThumb(button) {
    const state = dynState(button.dataset.ch);
    button.querySelector(".curve").setAttribute("d", dynPath(DYN_THUMB_SCALE, state, 40));
    button.querySelector(".type").textContent = DYN_SHORT[state.type];
    button.classList.toggle("off", !state.on);
}

// ---------- Dialog ----------

const DYN_GRAPH_W = 600;
const DYN_GRAPH_H = 320;
const DYN_GRAPH_SCALE = dynScale(44, DYN_GRAPH_W - 14, 14, DYN_GRAPH_H - 26);
const DYN_COLOR = "#f2994a";

const dynDialog = {
    ch: null,
    el: null,
    knobs: {}, // knobs[slot] = { wrap, input, name, output, max }
    radios: [],
};

function buildDynDialog() {
    const dialog = document.createElement("dialog");
    dialog.id = "dyn-dialog";
    dialog.innerHTML = `
        <div class="eq-header">
            <h2><span class="dyn-title"></span><small>Dynamics</small></h2>
            <label class="on-btn">
                <input type="checkbox" class="dyn-enable" oninput="postValue(this.id,this.checked,'/bit')">
                <span>ON</span>
            </label>
            <button type="button" class="eq-close" aria-label="Close">&times;</button>
        </div>
        <div class="dyn-types"><div class="eq-mode"></div></div>
        <div class="dyn-body">
            <div class="dyn-knobs eq-band"></div>
        </div>`;

    dialog.style.setProperty("--band", DYN_COLOR);
    dialog.querySelector(".eq-close").addEventListener("click", () => dialog.close());
    closeOnBackdropClick(dialog);
    dialog.addEventListener("close", () => { dynDialog.ch = null; });

    // Type selector
    const types = dialog.querySelector(".eq-mode");
    DYN_TYPES.forEach((type, raw) => {
        const label = document.createElement("label");
        // Own oninput so initControls (index.js) leaves it alone
        label.innerHTML = `<input type="radio" name="dyn-type" oninput="setDynType(${raw})"><span>${type}</span>`;
        dynDialog.radios.push(label.querySelector("input"));
        types.appendChild(label);
    });

    dialog.querySelector(".dyn-body").prepend(buildDynGraph());

    // Six knobs; labels, ranges and visibility follow the current type
    const knobs = dialog.querySelector(".dyn-knobs");
    for (const slot of DYN_SLOTS) {
        const wrap = document.createElement("label");
        wrap.className = "eq-knob";
        wrap.innerHTML = `
            <span class="name"></span>
            <input type="range" min="0" max="127" value="0" class="input-knob" data-diameter="40"
                   data-fgcolor="${DYN_COLOR}" oninput="postValue(this.id,parseInt(this.value),'/u8')">
            <output></output>`;
        dynDialog.knobs[slot] = {
            wrap,
            input: wrap.querySelector("input"),
            name: wrap.querySelector(".name"),
            output: wrap.querySelector("output"),
            max: 127,
        };
        knobs.appendChild(wrap);
    }

    document.body.appendChild(dialog);
    dynDialog.el = dialog;
}

function buildDynGraph() {
    const s = DYN_GRAPH_SCALE;
    const svg = svgEl("svg", { class: "eq-graph dyn-graph", viewBox: `0 0 ${DYN_GRAPH_W} ${DYN_GRAPH_H}` });

    for (let db = DYN_IN_MIN; db <= DYN_IN_MAX; db += 12) {
        const x = s.x(db);
        svgEl("line", { class: "grid major", x1: x, x2: x, y1: s.y0, y2: s.y1 }, svg);
        const label = svgEl("text", { class: "axis", x, y: DYN_GRAPH_H - 8, "text-anchor": "middle" }, svg);
        label.textContent = `${db}`;
    }
    for (let db = DYN_OUT_MIN; db <= DYN_OUT_MAX; db += 12) {
        const y = s.y(db);
        svgEl("line", { class: db === 0 ? "grid zero" : "grid major", x1: s.x0, x2: s.x1, y1: y, y2: y }, svg);
        const label = svgEl("text", { class: "axis", x: s.x0 - 8, y: y + 4, "text-anchor": "end" }, svg);
        label.textContent = db > 0 ? `+${db}` : `${db}`;
    }

    // Unity line (no processing) for reference
    svgEl("line", { class: "unity", x1: s.x(DYN_IN_MIN), y1: s.y(DYN_IN_MIN), x2: s.x(DYN_IN_MAX), y2: s.y(DYN_IN_MAX) }, svg);

    dynDialog.threshold = svgEl("line", { class: "threshold", y1: s.y0, y2: s.y1 }, svg);
    dynDialog.curve = svgEl("path", { class: "sum" }, svg);

    const off = svgEl("text", { class: "off-label", x: s.x1 - 10, y: s.y0 + 20, "text-anchor": "end" }, svg);
    off.textContent = "DYN OFF";

    const inLabel = svgEl("text", { class: "axis", x: s.x1, y: s.y1 - 6, "text-anchor": "end" }, svg);
    inLabel.textContent = "in (dB)";

    dynDialog.graph = svg;
    return svg;
}

function setDynType(raw) {
    postValue(`DynType.${dynDialog.ch}`, raw, "/u8");
}

function openDyn(ch, title) {
    dynDialog.ch = ch;
    dynDialog.el.querySelector(".dyn-title").textContent = title;
    dynDialog.el.querySelector(".dyn-enable").id = `DynEnable.${ch}`;
    for (const slot of DYN_SLOTS) {
        dynDialog.knobs[slot].input.id = `DynParam.${slot}.${ch}`;
    }
    syncDynDialog();
    dynDialog.el.showModal();
}

function syncDynDialog() {
    if (!dynDialog.ch) return;
    const state = dynState(dynDialog.ch);

    dynDialog.el.querySelector(".dyn-enable").checked = state.on;
    dynDialog.graph.classList.toggle("off", !state.on);
    dynDialog.radios.forEach((radio, raw) => { radio.checked = raw === state.typeRaw; });

    for (const slot of DYN_SLOTS) {
        const k = dynDialog.knobs[slot];
        const def = state.defs[slot];
        k.wrap.hidden = !def;
        if (!def) continue;

        // Only re-render the knob when its range changes (input-knobs rebuilds its graphics on refresh)
        if (k.max !== def.max) {
            k.input.max = def.max;
            k.input.refresh?.();
            k.max = def.max;
        }
        k.input.value = state.raw[slot];
        k.input.redraw?.();
        k.name.textContent = def.name;
        k.output.textContent = def.fmt(Math.min(state.raw[slot], def.max));
    }

    const s = DYN_GRAPH_SCALE;
    dynDialog.curve.setAttribute("d", dynPath(s, state, 200));
    const tx = s.x(state.val.threshold).toFixed(1);
    dynDialog.threshold.setAttribute("x1", tx);
    dynDialog.threshold.setAttribute("x2", tx);
}

// ---------- State change hook ----------

const dynDirty = new Set();
let dynFrame = 0;

function onDynStateChanged(path) {
    let ch;
    if (path[0] === "DynParam") ch = path.slice(2, 4).join('.');
    else if (path[0] === "DynType" || path[0] === "DynEnable") ch = path.slice(1, 3).join('.');
    else return;

    // Batch redraws: a scene dump delivers many updates at once
    dynDirty.add(ch);
    if (!dynFrame) {
        dynFrame = requestAnimationFrame(() => {
            for (const dirty of dynDirty) {
                document.querySelectorAll(`.dyn-thumb[data-ch="${dirty}"]`).forEach(drawDynThumb);
                if (dirty === dynDialog.ch) syncDynDialog();
            }
            dynDirty.clear();
            dynFrame = 0;
        });
    }
}

stateListeners.push(onDynStateChanged);
buildDynDialog();
