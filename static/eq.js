// EQ curve maths, strip thumbnails and the EQ editor dialog.
// An EQ target ("ch") is the dot path below EqControl.<knob>.<band>, e.g. "Channel.CH1" or "Bus.Aux1".

const EQ_BANDS = ["Low", "LoMid", "HiMid", "High"];
const EQ_BAND_NAMES = { Low: "Low", LoMid: "Lo-Mid", HiMid: "Hi-Mid", High: "High" };
const EQ_BAND_COLORS = { Low: "#f2994a", LoMid: "#f2c94c", HiMid: "#56ccf2", High: "#bb6bd9" };

const EQ_F_MAX = 0x77;
const EQ_G_MAX = 0x48;
const EQ_Q_MAX = 0x28;
const EQ_G_CENTER = 0x24; // 0 dB
const EQ_FILTER_ON = 0x24; // In HPF/LPF mode the G knob is an on/off switch: 0x24 = on, 0x23 = off

// Raw value -> real units.
// F: 1/12 octave steps ending at 20 kHz (the desk displays rounded values of these)
// G: 0.5 dB steps, -18..+18 dB
// Q: table index 0 is the narrowest. Flip the table if the desk turns out to count the other way.
const EQ_Q_TABLE = [
    10, 9, 8, 7, 6.3, 5.6, 5, 4.5, 4, 3.5,
    3.2, 2.8, 2.5, 2.2, 2, 1.8, 1.6, 1.4, 1.2, 1.1,
    1, 0.9, 0.8, 0.7, 0.63, 0.56, 0.5, 0.45, 0.4, 0.35,
    0.32, 0.28, 0.25, 0.22, 0.2, 0.18, 0.16, 0.14, 0.12, 0.11,
    0.1,
];

const eqFreq = (v) => 20000 * Math.pow(2, (v - EQ_F_MAX) / 12);
const eqFreqToRaw = (f) => Math.round(EQ_F_MAX + 12 * Math.log2(f / 20000));
const eqGain = (v) => (v - EQ_G_CENTER) / 2;
const eqGainToRaw = (g) => Math.round(g * 2 + EQ_G_CENTER);
const eqQ = (v) => EQ_Q_TABLE[Math.max(0, Math.min(EQ_Q_MAX, v))];

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

function fmtFreq(f) {
    if (f >= 1000) return `${(f / 1000).toFixed(f >= 10000 ? 1 : 2)} kHz`;
    return `${f.toFixed(f < 100 ? 1 : 0)} Hz`;
}

function fmtGain(g) {
    return `${g > 0 ? "+" : ""}${g.toFixed(1)} dB`;
}

// ---------- Curve maths ----------

// Shelves and HP/LP filters have no Q control on the desk; assume a Butterworth-ish slope.
const EQ_FIXED_Q = Math.SQRT1_2;

// 10*log10(|N(jw)|^2 / |D(jw)|^2) for N, D given as [s^2, s, 1] coefficients
function biquadDb(num, den, w) {
    const mag2 = (c) => {
        const re = c[2] - c[0] * w * w;
        const im = c[1] * w;
        return re * re + im * im;
    };
    return 10 * Math.log10(mag2(num) / mag2(den));
}

// Analog prototypes (RBJ Audio EQ Cookbook), evaluated at s = j*f/f0
function bandDb(band, f) {
    const w = f / band.f;
    const A = Math.pow(10, band.gain / 40);
    const k = Math.sqrt(A) / EQ_FIXED_Q;

    switch (band.mode) {
        case "Peak":
            return biquadDb([1, A / band.q, 1], [1, 1 / (A * band.q), 1], w);
        case "LowShelf":
            return 20 * Math.log10(A) + biquadDb([1, k, A], [A, k, 1], w);
        case "HighShelf":
            return 20 * Math.log10(A) + biquadDb([A, k, 1], [1, k, A], w);
        case "HPF":
            return band.on ? biquadDb([1, 0, 0], [1, 1 / EQ_FIXED_Q, 1], w) : 0;
        case "LPF":
            return band.on ? biquadDb([0, 0, 1], [1, 1 / EQ_FIXED_Q, 1], w) : 0;
    }
    return 0;
}

function eqState(ch) {
    const path = ch.split('.');
    return {
        on: index(mixerState, ["EqEnable", ...path]),
        bands: EQ_BANDS.map((b) => {
            const raw = (knob) => index(mixerState, ["EqControl", knob, b, ...path]);
            const special = (b === "Low" || b === "High") ? index(mixerState, ["EqSpecial", ...path, b]) : "Normal";

            let mode = "Peak";
            if (special === "Shelf") mode = b === "Low" ? "LowShelf" : "HighShelf";
            if (special === "Filter") mode = b === "Low" ? "HPF" : "LPF";

            const isFilter = mode === "HPF" || mode === "LPF";
            return {
                name: b,
                mode,
                f: eqFreq(raw("F")),
                gain: isFilter ? 0 : eqGain(raw("G")),
                q: eqQ(raw("Q")),
                on: raw("G") >= EQ_FILTER_ON,
            };
        }),
    };
}

// ---------- Plot geometry ----------

const EQ_F_LO = 20;
const EQ_F_HI = 20000;

function makeScale(x0, x1, y0, y1, dbRange) {
    const span = Math.log10(EQ_F_HI / EQ_F_LO);
    return {
        x: (f) => x0 + (x1 - x0) * Math.log10(f / EQ_F_LO) / span,
        f: (x) => EQ_F_LO * Math.pow(10, (x - x0) / (x1 - x0) * span),
        y: (db) => (y0 + y1) / 2 - clamp(db, -dbRange * 1.5, dbRange * 1.5) / dbRange * (y1 - y0) / 2,
        db: (y) => ((y0 + y1) / 2 - y) / ((y1 - y0) / 2) * dbRange,
        x0, x1, y0, y1,
    };
}

function curvePoints(scale, dbAt, points) {
    const pts = [];
    for (let i = 0; i < points; i++) {
        const f = EQ_F_LO * Math.pow(EQ_F_HI / EQ_F_LO, i / (points - 1));
        pts.push([scale.x(f), scale.y(dbAt(f))]);
    }
    return pts;
}

const toPath = (pts) => "M" + pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join("L");

const SVG_NS = "http://www.w3.org/2000/svg";

function svgEl(tag, attrs, parent) {
    const el = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
    if (parent) parent.appendChild(el);
    return el;
}

// ---------- Strip thumbnails ----------

const THUMB_SCALE = makeScale(1, 55, 2, 30, 20);

function createEqThumb(ch, title) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "eq-thumb";
    button.dataset.ch = ch;
    button.title = `${title} EQ`;

    const svg = svgEl("svg", { viewBox: "0 0 56 32", "aria-hidden": "true" }, button);
    svgEl("line", { class: "zero", x1: 0, x2: 56, y1: 16, y2: 16 }, svg);
    const label = svgEl("text", { x: 3, y: 9 }, svg);
    label.textContent = "EQ";
    svgEl("path", { class: "curve" }, svg);

    button.addEventListener("click", () => openEq(ch, title));
    drawEqThumb(button);
    return button;
}

function drawEqThumb(button) {
    const { on, bands } = eqState(button.dataset.ch);
    const pts = curvePoints(THUMB_SCALE, (f) => bands.reduce((s, b) => s + bandDb(b, f), 0), 48);
    button.querySelector(".curve").setAttribute("d", toPath(pts));
    button.classList.toggle("off", !on);
}

// ---------- Dialog ----------

const GRAPH_W = 900;
const GRAPH_H = 300;
const GRAPH_SCALE = makeScale(44, GRAPH_W - 14, 14, GRAPH_H - 26, 20);

const eqDialog = {
    ch: null,
    el: null,
    graph: null,
    knobs: {}, // knobs[band][F|G|Q] = { input, output, wrap }
    radios: {}, // radios[band][Normal|Shelf|Filter]
    bandEls: {}, // SVG elements per band
    gLimits: {}, // current G knob range per band, to avoid needless knob re-renders
};

// Close a modal dialog when its backdrop is clicked. Only counts if the press also started on the
// backdrop: dragging a knob and releasing outside fires a click on the dialog itself too.
function closeOnBackdropClick(dialog) {
    let pressedBackdrop = false;
    dialog.addEventListener("pointerdown", (e) => { pressedBackdrop = e.target === dialog; });
    dialog.addEventListener("click", (e) => {
        if (pressedBackdrop && e.target === dialog) dialog.close();
        pressedBackdrop = false;
    });
}

function buildEqDialog() {
    const dialog = document.createElement("dialog");
    dialog.id = "eq-dialog";
    dialog.innerHTML = `
        <div class="eq-header">
            <h2><span class="eq-title"></span><small>EQ</small></h2>
            <label class="on-btn">
                <input type="checkbox" class="eq-enable" oninput="postValue(this.id,this.checked,'/bit')">
                <span>ON</span>
            </label>
            <button type="button" class="eq-close" aria-label="Close">&times;</button>
        </div>
        <div class="eq-bands"></div>`;

    dialog.querySelector(".eq-close").addEventListener("click", () => dialog.close());
    closeOnBackdropClick(dialog);
    dialog.addEventListener("close", () => { eqDialog.ch = null; });

    dialog.insertBefore(buildGraph(), dialog.querySelector(".eq-bands"));

    const bandsEl = dialog.querySelector(".eq-bands");
    for (const b of EQ_BANDS) bandsEl.appendChild(buildBand(b));

    document.body.appendChild(dialog);
    eqDialog.el = dialog;
}

function buildBand(b) {
    const section = document.createElement("section");
    section.className = "eq-band";
    section.style.setProperty("--band", EQ_BAND_COLORS[b]);

    const h3 = document.createElement("h3");
    h3.textContent = EQ_BAND_NAMES[b];
    section.appendChild(h3);

    const mode = document.createElement("div");
    mode.className = "eq-mode";
    eqDialog.radios[b] = {};
    if (b === "Low" || b === "High") {
        const modes = [["Normal", "Peak"], ["Shelf", "Shelf"], ["Filter", b === "Low" ? "HPF" : "LPF"]];
        for (const [value, text] of modes) {
            const label = document.createElement("label");
            label.innerHTML = `<input type="radio" name="eq-mode-${b}" oninput="updateSpecial(this.id,true)"><span>${text}</span>`;
            eqDialog.radios[b][value] = label.querySelector("input");
            mode.appendChild(label);
        }
    } else {
        mode.innerHTML = `<span class="fixed">Peak</span>`;
    }
    section.appendChild(mode);

    const knobs = document.createElement("div");
    knobs.className = "eq-knobs";
    eqDialog.knobs[b] = {};
    for (const [knob, max] of [["Q", EQ_Q_MAX], ["F", EQ_F_MAX], ["G", EQ_G_MAX]]) {
        const wrap = document.createElement("label");
        wrap.className = "eq-knob";
        wrap.innerHTML = `
            <span class="name">${knob}</span>
            <input type="range" min="0" max="${max}" value="0" class="input-knob" data-diameter="40"
                   data-fgcolor="${EQ_BAND_COLORS[b]}" oninput="postValue(this.id,parseInt(this.value),'/u8')">
            <output></output>`;
        eqDialog.knobs[b][knob] = { wrap, input: wrap.querySelector("input"), output: wrap.querySelector("output") };
        knobs.appendChild(wrap);
    }
    section.appendChild(knobs);

    return section;
}

function buildGraph() {
    const s = GRAPH_SCALE;
    const svg = svgEl("svg", { class: "eq-graph", viewBox: `0 0 ${GRAPH_W} ${GRAPH_H}` });

    // Frequency grid: faint line at every 1..9 x decade, labelled majors
    const majors = { 20: "20", 50: "50", 100: "100", 200: "200", 500: "500", 1000: "1k", 2000: "2k", 5000: "5k", 10000: "10k", 20000: "20k" };
    for (let decade = 10; decade <= 10000; decade *= 10) {
        for (let m = 1; m <= 9; m++) {
            const f = decade * m;
            if (f < EQ_F_LO || f > EQ_F_HI) continue;
            const x = s.x(f);
            svgEl("line", { class: f in majors ? "grid major" : "grid", x1: x, x2: x, y1: s.y0, y2: s.y1 }, svg);
        }
    }
    for (const [f, text] of Object.entries(majors)) {
        const label = svgEl("text", { class: "axis", x: s.x(+f), y: GRAPH_H - 8, "text-anchor": "middle" }, svg);
        label.textContent = text;
    }

    // Gain grid
    for (let db = -18; db <= 18; db += 6) {
        const y = s.y(db);
        svgEl("line", { class: db === 0 ? "grid zero" : "grid major", x1: s.x0, x2: s.x1, y1: y, y2: y }, svg);
        const label = svgEl("text", { class: "axis", x: s.x0 - 8, y: y + 4, "text-anchor": "end" }, svg);
        label.textContent = db > 0 ? `+${db}` : `${db}`;
    }

    // Clip curves to the plot area
    const clipId = "eq-graph-clip";
    const clip = svgEl("clipPath", { id: clipId }, svgEl("defs", {}, svg));
    svgEl("rect", { x: s.x0, y: s.y0, width: s.x1 - s.x0, height: s.y1 - s.y0 }, clip);
    const curves = svgEl("g", { "clip-path": `url(#${clipId})` }, svg);

    for (const b of EQ_BANDS) {
        eqDialog.bandEls[b] = {
            fill: svgEl("path", { class: "band-fill", fill: EQ_BAND_COLORS[b] }, curves),
            line: svgEl("path", { class: "band-line", stroke: EQ_BAND_COLORS[b] }, curves),
        };
    }
    eqDialog.sum = svgEl("path", { class: "sum" }, curves);

    const off = svgEl("text", { class: "off-label", x: s.x1 - 10, y: s.y0 + 20, "text-anchor": "end" }, svg);
    off.textContent = "EQ OFF";

    EQ_BANDS.forEach((b, i) => {
        const color = EQ_BAND_COLORS[b];
        const g = svgEl("g", { style: `color: ${color}` }, svg);

        // Q bar: horizontal line through the handle, wider = lower Q. Drag sideways to change Q.
        const qLine = svgEl("g", { class: "q-line" }, g);
        const q = {
            group: qLine,
            hit: svgEl("line", { class: "q-hit", y1: 0, y2: 0 }, qLine),
            bar: svgEl("line", { class: "q-bar", stroke: color, y1: 0, y2: 0 }, qLine),
            capL: svgEl("line", { class: "q-cap", stroke: color, y1: -5, y2: 5 }, qLine),
            capR: svgEl("line", { class: "q-cap", stroke: color, y1: -5, y2: 5 }, qLine),
        };

        const handle = svgEl("circle", { class: "handle", r: 10, fill: color }, g);
        const text = svgEl("text", { class: "handle-label", "text-anchor": "middle", dy: 3.5 }, g);
        text.textContent = `${i + 1}`;
        eqDialog.bandEls[b].handle = g;
        eqDialog.bandEls[b].title = svgEl("title", {}, handle);
        eqDialog.bandEls[b].q = q;
        attachHandleDrag(svg, handle, b);
        attachQDrag(svg, qLine, b);
    });

    eqDialog.graph = svg;
    return svg;
}

// Q bar half-length in graph units: Q 10 -> Q_BAR_MIN, Q 0.1 -> Q_BAR_MAX, log-spaced in between
const Q_BAR_MIN = 18;
const Q_BAR_MAX = 120;
const qToBar = (q) => Q_BAR_MIN + (Q_BAR_MAX - Q_BAR_MIN) * Math.log10(10 / q) / 2;
const barToQ = (half) => 10 / Math.pow(10, 2 * (half - Q_BAR_MIN) / (Q_BAR_MAX - Q_BAR_MIN));

// Nearest raw Q value, compared on a log scale
function eqQToRaw(q) {
    let best = 0;
    EQ_Q_TABLE.forEach((v, i) => {
        if (Math.abs(Math.log(v / q)) < Math.abs(Math.log(EQ_Q_TABLE[best] / q))) best = i;
    });
    return best;
}

function attachQDrag(svg, qLine, b) {
    qLine.addEventListener("pointerdown", (ev) => {
        qLine.setPointerCapture(ev.pointerId);
        ev.preventDefault();
        ev.stopPropagation();
    });

    qLine.addEventListener("pointermove", (ev) => {
        if (!qLine.hasPointerCapture(ev.pointerId)) return;
        const half = Math.abs(svgPoint(svg, ev).x - eqDialog.bandEls[b].hx);
        const q = barToQ(clamp(half, Q_BAR_MIN, Q_BAR_MAX));
        eqDialog.knobs[b].Q.input.setValue?.(eqQToRaw(q));
    });
}

function svgPoint(svg, ev) {
    const pt = svg.createSVGPoint();
    pt.x = ev.clientX;
    pt.y = ev.clientY;
    return pt.matrixTransform(svg.getScreenCTM().inverse());
}

// Drag a band handle to set F (x) and G (y); scroll over it to change Q.
// HPF/LPF have no gain, so the vertical position switches them instead: dragging one above
// 0 dB turns it off, dragging it back down turns it on.
// Values go through the knobs so they are posted exactly like a knob turn.
const DRAG_THRESHOLD = 4; // px of movement before a press starts a drag, so clicks don't nudge values
const FILTER_SWITCH_DB = 1.5; // margin past 0 dB, so horizontal drags don't flip the filter by accident
const FILTER_OFF_DB = 12; // where a switched-off filter's handle rests, above 0 dB

function attachHandleDrag(svg, handle, b) {
    const knobs = () => eqDialog.knobs[b];
    const bandState = () => eqState(eqDialog.ch).bands[EQ_BANDS.indexOf(b)];
    let start = null;
    let grab = null; // pointer offset from the handle centre, so the handle doesn't jump to the pointer
    let dragging = false;

    handle.addEventListener("pointerdown", (ev) => {
        handle.setPointerCapture(ev.pointerId);
        const p = svgPoint(svg, ev);
        const els = eqDialog.bandEls[b];
        start = { x: ev.clientX, y: ev.clientY };
        grab = { x: p.x - els.hx, y: p.y - els.hy };
        dragging = false;
        ev.preventDefault();
    });

    handle.addEventListener("pointermove", (ev) => {
        if (!handle.hasPointerCapture(ev.pointerId)) return;
        if (!dragging && Math.hypot(ev.clientX - start.x, ev.clientY - start.y) < DRAG_THRESHOLD) return;
        dragging = true;

        const p = svgPoint(svg, ev);
        const s = GRAPH_SCALE;
        const x = p.x - grab.x;
        const db = s.db(p.y - grab.y);

        const f = s.f(clamp(x, s.x0, s.x1));
        knobs().F.input.setValue?.(clamp(eqFreqToRaw(f), 0, EQ_F_MAX));

        const band = bandState();
        if (band.mode === "HPF" || band.mode === "LPF") {
            knobs().G.input.setValue?.(db > FILTER_SWITCH_DB ? EQ_FILTER_ON - 1 : EQ_FILTER_ON);
        } else {
            knobs().G.input.setValue?.(clamp(eqGainToRaw(db), 0, EQ_G_MAX));
        }
    });

    handle.addEventListener("wheel", (ev) => {
        ev.preventDefault();
        const q = knobs().Q.input;
        if (q.closest(".disabled")) return;
        // Scrolling up narrows the band
        q.setValue?.(+q.value + (ev.deltaY > 0 ? 1 : -1));
    }, { passive: false });
}

function openEq(ch, title) {
    eqDialog.ch = ch;
    eqDialog.el.querySelector(".eq-title").textContent = title;

    eqDialog.el.querySelector(".eq-enable").id = `EqEnable.${ch}`;
    for (const b of EQ_BANDS) {
        for (const knob of ["F", "G", "Q"]) {
            eqDialog.knobs[b][knob].input.id = `EqControl.${knob}.${b}.${ch}`;
        }
        for (const [mode, radio] of Object.entries(eqDialog.radios[b])) {
            radio.id = `EqSpecial.${ch}.${b}.${mode}`;
        }
    }

    syncEqDialog();
    eqDialog.el.showModal();
}

// Push mixerState for the open channel into the dialog controls and graph
function syncEqDialog() {
    const ch = eqDialog.ch;
    if (!ch) return;
    const path = ch.split('.');
    const { on, bands } = eqState(ch);

    eqDialog.el.querySelector(".eq-enable").checked = !!on;
    eqDialog.graph.classList.toggle("off", !on);

    bands.forEach((band) => {
        const b = band.name;
        const k = eqDialog.knobs[b];
        const raw = (knob) => index(mixerState, ["EqControl", knob, b, ...path]);
        const isFilter = band.mode === "HPF" || band.mode === "LPF";

        // In filter mode G is an on/off switch
        const limits = isFilter ? [EQ_FILTER_ON - 1, EQ_FILTER_ON] : [0, EQ_G_MAX];
        if (eqDialog.gLimits[b]?.join() !== limits.join()) {
            k.G.input.min = limits[0];
            k.G.input.max = limits[1];
            k.G.input.refresh?.();
            eqDialog.gLimits[b] = limits;
        }

        for (const knob of ["F", "G", "Q"]) {
            k[knob].input.value = raw(knob);
            k[knob].input.redraw?.();
        }

        const special = { Peak: "Normal", LowShelf: "Shelf", HighShelf: "Shelf", HPF: "Filter", LPF: "Filter" }[band.mode];
        const radio = eqDialog.radios[b][special];
        if (radio) radio.checked = true;

        k.Q.wrap.classList.toggle("disabled", band.mode !== "Peak");
        k.F.output.textContent = fmtFreq(band.f);
        k.G.output.textContent = isFilter ? (band.on ? "On" : "Off") : fmtGain(band.gain);
        k.Q.output.textContent = band.mode === "Peak" ? band.q.toString() : "—";
    });

    drawEqGraph(bands);
}

function drawEqGraph(bands) {
    const s = GRAPH_SCALE;
    const zero = s.y(0);

    for (const band of bands) {
        const els = eqDialog.bandEls[band.name];
        const pts = curvePoints(s, (f) => bandDb(band, f), 160);
        els.line.setAttribute("d", toPath(pts));
        els.fill.setAttribute("d", `${toPath(pts)}L${s.x1},${zero}L${s.x0},${zero}Z`);

        const isFilter = band.mode === "HPF" || band.mode === "LPF";
        const hx = clamp(s.x(band.f), s.x0, s.x1);
        // Filters rest on the 0 dB line when on, and in their "off" zone when off
        const filterDb = band.on ? 0 : FILTER_OFF_DB;
        const hy = clamp(s.y(isFilter ? filterDb : band.gain), s.y0, s.y1);
        els.handle.setAttribute("transform", `translate(${hx.toFixed(1)},${hy.toFixed(1)})`);
        els.hy = hy;
        const filterOff = isFilter && !band.on;
        els.handle.classList.toggle("filter", isFilter);
        els.handle.classList.toggle("filter-off", filterOff);
        els.title.textContent = isFilter
            ? `${band.mode} ${band.on ? "on — drag up to switch off" : "off — drag down to switch on"}`
            : "Drag to move, scroll to change Q";
        els.hx = hx;

        // Q bar only applies to peaking bands
        const q = els.q;
        q.group.style.display = band.mode === "Peak" ? "" : "none";
        const half = qToBar(band.q);
        for (const line of [q.hit, q.bar]) {
            line.setAttribute("x1", -half);
            line.setAttribute("x2", half);
        }
        for (const [cap, x] of [[q.capL, -half], [q.capR, half]]) {
            cap.setAttribute("x1", x);
            cap.setAttribute("x2", x);
        }
    }

    const sum = curvePoints(s, (f) => bands.reduce((acc, b) => acc + bandDb(b, f), 0), 240);
    eqDialog.sum.setAttribute("d", toPath(sum));
}

// ---------- State change hook (called from index.js) ----------

const eqDirty = new Set();
let eqFrame = 0;

function onMixerStateChanged(path) {
    let ch;
    if (path[0] === "EqControl") ch = path.slice(3, 5).join('.');
    else if (path[0] === "EqEnable" || path[0] === "EqSpecial") ch = path.slice(1, 3).join('.');
    else return;

    // Batch redraws: a scene dump can deliver hundreds of updates at once
    eqDirty.add(ch);
    if (!eqFrame) {
        eqFrame = requestAnimationFrame(() => {
            for (const dirty of eqDirty) {
                document.querySelectorAll(`.eq-thumb[data-ch="${dirty}"]`).forEach(drawEqThumb);
                if (dirty === eqDialog.ch) syncEqDialog();
            }
            eqDirty.clear();
            eqFrame = 0;
        });
    }
}

stateListeners.push(onMixerStateChanged);
buildEqDialog();
