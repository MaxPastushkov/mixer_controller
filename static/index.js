
const uid = Math.floor(Math.random() * 1000000).toString();

// structuredClone so object init values (e.g. EqSpecial) are not shared between channels
class Busses {
    constructor(initValue) {
        for (const key of ["StereoOut", "Aux1", "Aux2", "Aux3", "Aux4", "Effect1", "Effect2"]) {
            this[key] = structuredClone(initValue);
        }
    }
}

class Channels {
    constructor(initValue, hasReturn1 = true, hasReturn2 = true) {
        const keys = ["CH1", "CH2", "CH3", "CH4", "CH5", "CH6", "CH7", "CH8", "CH9", "CH10", "CH11", "CH12", "CH1314", "CH1516"];
        if (hasReturn1) keys.push("Return1");
        if (hasReturn2) keys.push("Return2");
        for (const key of keys) {
            this[key] = structuredClone(initValue);
        }
    }
}

class EqChannels {
    constructor(initValue) {
        this.Channel = new Channels(initValue);
        this.Bus = new Busses(initValue);
    }
}

function effBytes() {
    const bytes = {};
    for (let n = 1; n <= 20; n++) {
        bytes[`P${n}H`] = 0;
        bytes[`P${n}L`] = 0;
    }
    return bytes;
}

let mixerState = {
    BusSend: {
        StereoOut: new Channels(0),
        Aux1: new Channels(0),
        Aux2: new Channels(0),
        Aux3: new Channels(0),
        Aux4: new Channels(0),
        Effect1: new Channels(0, false, true),
        Effect2: new Channels(0, true, false)
    },
    BusMaster: new Busses(0),
    ChannelEnable: new Channels(false),
    BusEnable: new Busses(false),
    // Aux send pre/post fader: true = PRE
    Aux1PrePost: new Channels(false, false, false),
    Aux2PrePost: new Channels(false, false, false),
    Aux3PrePost: new Channels(false, false, false),
    Aux4PrePost: new Channels(false, false, false),
    EqControl: {
        F: {
            Low:   new EqChannels(0),
            LoMid: new EqChannels(0),
            HiMid: new EqChannels(0),
            High:  new EqChannels(0)
        },
        G: {
            Low:   new EqChannels(0x24), // 0 dB
            LoMid: new EqChannels(0x24),
            HiMid: new EqChannels(0x24),
            High:  new EqChannels(0x24)
        },
        Q: {
            Low:   new EqChannels(0),
            LoMid: new EqChannels(0),
            HiMid: new EqChannels(0),
            High:  new EqChannels(0)
        },
    },
    EqEnable: new EqChannels(false),
    EqSpecial: new EqChannels({
        Low: "Normal",
        High: "Normal"
    }),
    DynEnable: new EqChannels(false),
    // Raw dynamics values; what P1-P6 mean depends on DynType (see dyn.js)
    DynType: new EqChannels(0),
    DynParam: {
        P1: new EqChannels(0),
        P2: new EqChannels(0),
        P3: new EqChannels(0),
        P4: new EqChannels(0),
        P5: new EqChannels(0),
        P6: new EqChannels(0),
    },
    // Effect types (0-41) and parameter bytes (P1H..P20L); see fx.js
    Eff1Type: 0,
    Eff2Type: 0,
    Eff1Param: effBytes(),
    Eff2Param: effBytes(),
    // 0x00..0x20, centre 0x10
    Pan: Object.fromEntries([
        "CH1", "CH2", "CH3", "CH4", "CH5", "CH6", "CH7", "CH8", "CH9", "CH10", "CH11", "CH12",
        "CH13", "CH14", "CH15", "CH16",
        "Return1L", "Return1R", "Return2L", "Return2R",
        "Bus1", "Bus2", "Bus3", "Bus4",
        "Master",
    ].map((key) => [key, 0x10])),
};

// Convert path to object
function index(obj, idxList, value) {
    if (idxList.length === 1 && value !== undefined)
        return obj[idxList[0]] = value;
    else if (idxList.length === 0)
        return obj;
    else
        return index(obj[idxList[0]], idxList.slice(1), value);
}

function getFirstKey(obj, arr) {

    if (typeof obj !== 'object') {
        arr.push(obj);
        return obj;
    }

    arr.push(Object.keys(obj)[0]);
    return getFirstKey(Object.values(obj)[0], arr);
}

function dotToObj(dot) {
    if (typeof dot == "string") dot = dot.split('.');
    if (dot.length < 2) return dot[0];

    let obj = {};
    obj[dot[0]] = dotToObj(dot.slice(1));
    return obj;
}

function updateState(obj) {

    let path = [];
    getFirstKey(obj.control, path);
    index(mixerState, path, obj.value);
    stateChanged(path);
}

// Called with the changed mixerState path; UI modules register here to keep their displays in sync
const stateListeners = [];

function stateChanged(path) {
    for (const listener of stateListeners) listener(path);
}

// Called by SSE
function updateControl(obj) {

    let dotArr = [];
    getFirstKey(obj.control, dotArr);
    let dot = dotArr.join('.');

    console.log(`Setting ${dot} to ${obj.value}`);

    // Handle special cases
    if (dot.startsWith("EqControl.Q.")) {

        let isSpecial = true;
        let specialDot = "EqSpecial." + dotArr.slice(3).join('.');
        if (obj.value === 0x29) {
            specialDot += ".Low.Shelf";
        } else if (obj.value === 0x2A) {
            specialDot += ".High.Shelf";
        } else if (obj.value === 0x2B) {
            specialDot += ".High.Filter";
        } else if (obj.value === 0x2C) {
            specialDot += ".Low.Filter";
        } else {
            isSpecial = false;
            specialDot += `.${dotArr[2]}.Normal`;
        }
        updateSpecial(specialDot, false);

        let button = document.getElementById(specialDot);
        if (button) button.checked = true;

        if (isSpecial) return;
    }

    let control = document.getElementById(dot);
    if (control) {
        if (typeof obj.value === "boolean") {
            control.checked = obj.value;
        } else {
            control.value = obj.value;
            control.redraw?.();
        }
    } else if (!dot.startsWith("Eq") && !dot.startsWith("Pan.")) {
        // EQ controls only exist while their dialog is open, and stereo pan knobs have no id
        console.warn("Control not found: " + JSON.stringify(obj.control));
    }
    updateState(obj);
}

// Called by control
function postValue(controlDot, value, endpoint) {
    let obj = {
        control: dotToObj(controlDot),
        value
    };
    updateState(obj);

    obj.client_id = uid;
    console.log(obj);
    fetch(window.location.origin + endpoint, {
        method: "POST",
        body: JSON.stringify(obj),
        headers: {
            "Content-Type": "application/json"
        }
    });
}

function updateSpecial(controlDot, enablePOST) {

    let path = controlDot.split('.');
    let mode = path[4];
    let band = path[3];

    if (!["Low", "High"].includes(band)) {
        return;
    }
    if (!["Normal", "Shelf", "Filter"].includes(mode)) {
        console.error("Invalid eq band mode: " + mode);
        return;
    }

    index(mixerState, path.slice(0, 4), mode); // Update mixerState
    stateChanged(path.slice(0, 4));

    let QControlPath = `EqControl.Q.${band}.${path.slice(1, 3).join('.')}`;

    if (!enablePOST) return;

    let obj = {
        control: dotToObj(QControlPath),
        client_id: uid,
    };

    if (band === "Low" && mode === "Shelf") {
        obj.value = 0x29;
    } else if (band === "High" && mode === "Shelf") {
        obj.value = 0x2A;
    } else if (band === "Low" && mode === "Filter") {
        obj.value = 0x2C; // HPF
    } else if (band === "High" && mode === "Filter") {
        obj.value = 0x2B; // LPF
    } else {
        obj.value = index(mixerState, QControlPath.split('.'));
    }

    console.log(obj);
    fetch(window.location.origin + "/u8", {
        method: "POST",
        body: JSON.stringify(obj),
        headers: {
            "Content-Type": "application/json"
        }
    });
}

function initControls() {
    for (let control of document.querySelectorAll("input")) {
        // Controls that bring their own handler (EQ dialog, pan knobs) keep it
        if (control.hasAttribute("oninput")) continue;

        if (control.type === "range") {
            control.setAttribute("oninput", "postValue(this.id,parseInt(this.value),'/u8')");

            if (control.id.startsWith("EqControl.F")) {
                control.setAttribute("max", "119");
            } else if (control.id.startsWith("EqControl.G")) {
                control.setAttribute("max", "72");
            } else if (control.id.startsWith("EqControl.Q")) {
                control.setAttribute("max", "40");
            }

        } else if (control.type === "checkbox") {
            control.setAttribute("oninput", "postValue(this.id,this.checked,'/bit')");
        } else if (control.type === "radio") {
            control.setAttribute("oninput", "updateSpecial(this.id,true)");
        }
    }
}

window.onload = initControls;

const evtSource = new EventSource("/events");

function setConnected(connected) {
    const status = document.getElementById("status");
    if (!status) return;
    status.classList.toggle("connected", connected);
    status.textContent = connected ? "Connected" : "Offline";
}
evtSource.onopen = () => setConnected(true);
evtSource.onerror = () => setConnected(false);

evtSource.onmessage = (event) => {

    let data;
    try { data = JSON.parse(event.data); } catch { return }

    if (data.client_id === uid) {
        return;
    }

    //console.log("Received event: " + event.data);
    updateControl(data);
}