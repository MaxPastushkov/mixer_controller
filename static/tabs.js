function openTab(evt, name) {
    const tab_content = document.getElementsByClassName("tab-content");
    for (let i = 0; i < tab_content.length; i++) {
        tab_content[i].style.display = "none";
    }

    const tab_links = document.getElementsByClassName("tab-links");
    for (let i = 0; i < tab_links.length; i++) {
        tab_links[i].className = tab_links[i].className.replace(" active", "");
    }
    document.getElementById(name).style.display = "flex";
    evt.currentTarget.className += " active";
}

// Fader scale marks: [dB, raw value], read off the desk. Raw value is linear in fader travel.
const FADER_MAX = 127;
const FADER_MARKS = [
    [6, 0x7F],
    [0, 0x65],
    [-5, 0x4F],
    [-10, 0x39],
    [-20, 0x23],
    [-40, 0x0E],
    [-60, 0x06],
    [-Infinity, 0x00],
];

// Measured points in ascending raw order, without -inf
const FADER_POINTS = FADER_MARKS.filter(([db]) => db > -Infinity).reverse();

// Raw value -> dB, interpolating linearly between the measured marks.
// Nothing was measured below -60, so raw 1..5 continue the -60..-40 slope.
function faderDb(raw) {
    if (raw <= 0) return -Infinity;
    let i = FADER_POINTS.findIndex(([, r]) => r >= raw);
    if (i <= 0) i = 1;
    const [db0, r0] = FADER_POINTS[i - 1];
    const [db1, r1] = FADER_POINTS[i];
    return db0 + (db1 - db0) * (raw - r0) / (r1 - r0);
}

// dB -> nearest raw value
function faderRaw(db) {
    if (db < faderDb(1) - 5) return 0;
    let best = 1;
    for (let raw = 1; raw <= FADER_MAX; raw++) {
        if (Math.abs(faderDb(raw) - db) < Math.abs(faderDb(best) - db)) best = raw;
    }
    return best;
}

function fmtDb(db, digits = 1) {
    if (db === -Infinity) return "-\u221e";
    return `${db > 0 ? "+" : ""}${db.toFixed(digits)}`;
}

// Fader geometry, matching the .fader input in index.html
const FADER_HEIGHT = 242;
const FADER_CAP_HEIGHT = 36.36; // fader-cap.png (22x40) scaled to the 20px slot width
const FADER_SCALE_WIDTH = 56; // the slot sits in the middle, x = 18..38

// Draw the dB scale as an SVG so the ticks sit where the cap's centre line is at that value
function buildFaderScale() {
    const capY = (raw) => FADER_CAP_HEIGHT / 2 + (FADER_HEIGHT - FADER_CAP_HEIGHT) * (1 - raw / FADER_MAX);

    let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${FADER_SCALE_WIDTH}" height="${FADER_HEIGHT}" viewBox="0 0 ${FADER_SCALE_WIDTH} ${FADER_HEIGHT}">`;
    for (const [db, raw] of FADER_MARKS) {
        const label = fmtDb(db, 0);
        const y = capY(raw).toFixed(1);
        const color = db === 0 ? "#d5d9de" : "#8b929c";
        svg += `<path d="M14.5 ${y}h3M38.5 ${y}h3" stroke="${color}" stroke-width="1"/>`;
        svg += `<text x="14" y="${y}" dy="3.4" text-anchor="end" fill="${color}" font-size="9.5" font-weight="600" font-family="system-ui, sans-serif">${label}</text>`;
    }
    svg += "</svg>";

    document.documentElement.style.setProperty("--fader-scale", `url("data:image/svg+xml,${encodeURIComponent(svg)}")`);
}
buildFaderScale();

// ---------- dB field under each fader ----------

function faderLabel(fader) {
    return fader.closest(".channel").querySelector(".fader-db");
}

function showFaderDb(fader) {
    const field = faderLabel(fader);
    if (document.activeElement !== field) field.value = fmtDb(faderDb(+fader.value));
}

// Accepts e.g. "-12", "-12.5 dB", "+3", "-inf", "inf" or "-∞"
function parseDb(text) {
    const t = text.trim().toLowerCase().replace("\u221e", "inf");
    if (/^-?inf$/.test(t)) return -Infinity;
    const db = parseFloat(t);
    return Number.isNaN(db) ? null : Math.min(db, FADER_MARKS[0][0]);
}

function attachFaderDb(fader) {
    const field = faderLabel(fader);
    showFaderDb(fader);

    field.addEventListener("focus", () => field.select());
    field.addEventListener("keydown", (ev) => {
        if (ev.key === "Enter") field.blur();
        if (ev.key === "Escape") {
            field.value = fmtDb(faderDb(+fader.value));
            field.blur();
        }
    });
    field.addEventListener("change", () => {
        const db = parseDb(field.value);
        // setValue posts the new value like a fader move; before input-knobs has set up the fader it doesn't exist yet
        if (db !== null && fader.setValue) fader.setValue(faderRaw(db));
    });
    field.addEventListener("blur", () => showFaderDb(fader));
}

stateListeners.push((path) => {
    const control = document.getElementById(path.join('.'));
    if (control && control.classList.contains("fader")) showFaderDb(control);
});

// ---------- Pan knobs ----------
// One knob per mono signal (id "Pan.<key>"); stereo strips get a pair of smaller knobs side by side.

const PAN_CENTER = 0x10;

// Assumes 0x00 is hard left, as on the desk's pan display
function fmtPan(v) {
    if (v === PAN_CENTER) return "C";
    return v < PAN_CENTER ? `L${PAN_CENTER - v}` : `R${v - PAN_CENTER}`;
}

function onPanInput(knob) {
    postValue(knob.id, +knob.value, "/u8");
}

function showPan(knob) {
    knob.closest(".knob-wrapper").querySelector(".pan-readout").textContent = fmtPan(+knob.value);
}

function setupPanKnob(wrapper, key, title) {
    const knob = wrapper.querySelector(".pan-knob");
    knob.id = `Pan.${key}`;
    knob.value = mixerState.Pan[key];
    knob.title = `${title} (double-click to centre)`;
    knob.addEventListener("dblclick", () => knob.setValue?.(PAN_CENTER));
    showPan(knob);
}

// pans: [[mixerState.Pan key, tooltip]], one entry for a mono strip or two (left, right) for a stereo one
function setupPan(channel, pans) {
    const wrapper = channel.querySelector(".knob-wrapper.pan");
    if (pans.length === 1) {
        setupPanKnob(wrapper, ...pans[0]);
        return;
    }

    const pair = document.createElement("div");
    pair.className = "pan-pair";
    wrapper.replaceWith(pair);
    for (const [key, title] of pans) {
        const side = wrapper.cloneNode(true);
        side.querySelector(".pan-knob").dataset.diameter = 24;
        pair.appendChild(side);
        setupPanKnob(side, key, title);
    }
}

// updateControl already moves the knob (it has the control's id); this keeps the readout in step
stateListeners.push((path) => {
    if (path[0] !== "Pan") return;
    const knob = document.getElementById(path.join('.'));
    if (knob) showPan(knob);
});

// eq / dyn: EQ and dynamics target dot paths (e.g. "Channel.CH1"), or undefined for strips without one
function createChannel(tab, label, fader_id, enable_id, eq, dyn) {
    const template = document.querySelector("#channel-template");
    const clone = template.content.cloneNode(true);
    let channel = clone.querySelector(".channel");
    channel.querySelector(".channel-label").textContent = label;
    const fader = channel.querySelector(".fader");
    fader.id = fader_id;
    fader.title = label;
    channel.querySelector(".fader-db").setAttribute("aria-label", `${label} level in dB`);
    attachFaderDb(fader);
    if (enable_id) {
        channel.querySelector(".enable").id = enable_id;
    } else {
        channel.querySelector(".enable").closest(".on-btn").remove();
    }

    const title = /^\d/.test(label) ? `CH ${label}` : label;
    if (eq) channel.querySelector(".eq-slot").appendChild(createEqThumb(eq, title));
    if (dyn) channel.querySelector(".dyn-slot").appendChild(createDynThumb(dyn, title));

    if (tab !== "#home") {
        for (let elem of channel.querySelectorAll(".single")) {
            elem.remove();
        }
    }

    // Pre/post only applies to aux sends, and populateTab gives the button its id
    if (tab === "#home" || !fader_id.startsWith("BusSend.")) {
        channel.querySelector(".prepost-btn").remove();
    }

    document.querySelector(tab).appendChild(clone);

    return channel;
}

function createMaster(tab, label, bus_id) {
    let master = createChannel(tab, label, `BusMaster.${bus_id}`, `BusEnable.${bus_id}`, `Bus.${bus_id}`, `Bus.${bus_id}`);
    master.classList.add("master");
    master.querySelectorAll(".knob-wrapper.fx").forEach((e) => e.remove());
    return master;
}

function populateTab(tab, bus_id, label) {
    const channels = [];
    for (let chan = 1; chan <= 12; chan++) channels.push([`${chan}`, `CH${chan}`]);
    channels.push(["13/14", "CH1314"], ["15/16", "CH1516"]);

    for (const [chanLabel, id] of channels) {
        const channel = createChannel(tab, chanLabel, `BusSend.${bus_id}.${id}`);
        channel.querySelector(".prepost").id = `${bus_id}PrePost.${id}`;
    }
    createMaster(tab, label, bus_id);
}

// Generate Home controls
// [label, channel id, pan keys]
const homeChannels = [];
for (let chan = 1; chan <= 12; chan++) homeChannels.push([`${chan}`, `CH${chan}`, [`CH${chan}`]]);
homeChannels.push(["13/14", "CH1314", ["CH13", "CH14"]], ["15/16", "CH1516", ["CH15", "CH16"]]);

for (const [label, id, pan] of homeChannels) {
    let channel = createChannel("#home", label, `BusSend.StereoOut.${id}`, `ChannelEnable.${id}`, `Channel.${id}`, `Channel.${id}`);
    channel.querySelector(".effect1-knob").id = `BusSend.Effect1.${id}`;
    channel.querySelector(".effect2-knob").id = `BusSend.Effect2.${id}`;
    setupPan(channel, pan.map((key) => [key, `CH ${key.slice(2)} pan`]));
}

// Effect returns. An effect can't feed itself, so each return only has a send knob to the other one.
for (const [n, other] of [[1, 2], [2, 1]]) {
    const ret = createChannel("#home", `FX ${n}`, `BusSend.StereoOut.Return${n}`, `ChannelEnable.Return${n}`, `Channel.Return${n}`);
    ret.classList.add("fx-return");
    ret.querySelector(`.effect${n}-knob`).closest(".knob-wrapper").remove();
    ret.querySelector(`.effect${other}-knob`).id = `BusSend.Effect${other}.Return${n}`;
    setupPan(ret, [[`Return${n}L`, `FX ${n} return L pan`], [`Return${n}R`, `FX ${n} return R pan`]]);
}

setupPan(createMaster("#home", "Stereo", "StereoOut"), [["Master", "Stereo balance"]]);

// Effects tab: the effect send masters (level and on/off)
for (const n of [1, 2]) {
    const send = createChannel("#effects", `FX ${n}`, `BusMaster.Effect${n}`, `BusEnable.Effect${n}`);
    send.classList.add("fx-send");
}
createFxEditors(document.querySelector("#effects"));

// Generate the rest
populateTab("#aux1", "Aux1", "Aux 1");
populateTab("#aux2", "Aux2", "Aux 2");
populateTab("#aux3", "Aux3", "Aux 3");
populateTab("#aux4", "Aux4", "Aux 4");
