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

// eq: EQ target dot path (e.g. "Channel.CH1"), or undefined for strips without an EQ
function createChannel(tab, label, fader_id, enable_id, eq) {
    const template = document.querySelector("#channel-template");
    const clone = template.content.cloneNode(true);
    let channel = clone.querySelector(".channel");
    channel.querySelector(".channel-label").textContent = label;
    channel.querySelector(".fader").id = fader_id;
    if (enable_id) {
        channel.querySelector(".enable").id = enable_id;
    } else {
        channel.querySelector(".on-btn").remove();
    }

    if (eq) {
        const title = /^\d/.test(label) ? `CH ${label}` : label;
        channel.querySelector(".eq-slot").appendChild(createEqThumb(eq, title));
    }

    if (tab !== "#home") {
        for (let elem of channel.querySelectorAll(".single")) {
            elem.remove();
        }
    }

    document.querySelector(tab).appendChild(clone);

    return channel;
}

function createMaster(tab, label, bus_id) {
    let master = createChannel(tab, label, `BusMaster.${bus_id}`, `BusEnable.${bus_id}`, `Bus.${bus_id}`);
    master.classList.add("master");
    master.querySelectorAll(".knob-wrapper").forEach((e) => e.remove());
    return master;
}

function populateTab(tab, bus_id, label) {
    for (let chan = 1; chan <= 12; chan++) {
        createChannel(tab, chan, `BusSend.${bus_id}.CH${chan}`);
    }
    createChannel(tab, "13/14", `BusSend.${bus_id}.CH1314`);
    createChannel(tab, "15/16", `BusSend.${bus_id}.CH1516`);
    createMaster(tab, label, bus_id);
}

// Generate Home controls
const homeChannels = [];
for (let chan = 1; chan <= 12; chan++) homeChannels.push([`${chan}`, `CH${chan}`]);
homeChannels.push(["13/14", "CH1314"], ["15/16", "CH1516"]);

for (const [label, id] of homeChannels) {
    let channel = createChannel("#home", label, `BusSend.StereoOut.${id}`, `ChannelEnable.${id}`, `Channel.${id}`);
    channel.querySelector(".effect1-knob").id = `BusSend.Effect1.${id}`;
    channel.querySelector(".effect2-knob").id = `BusSend.Effect2.${id}`;
}
createMaster("#home", "Stereo", "StereoOut");

// Generate the rest
populateTab("#aux1", "Aux1", "Aux 1");
populateTab("#aux2", "Aux2", "Aux 2");
populateTab("#aux3", "Aux3", "Aux 3");
populateTab("#aux4", "Aux4", "Aux 4");
