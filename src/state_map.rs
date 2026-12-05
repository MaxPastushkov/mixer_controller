use crate::controller::{Address, Channel, BusSend, EqChannel, EqBand, EqKnob, Bus, Pan, DynSlot, EffSlot};
use crate::STATE_MAP;

pub fn init_state_map() {

    let mut map = STATE_MAP.lock().unwrap();

    for i in 0u8..=15 {
        // Master bus sends
        map.insert((0x0C + i) as u16, Address::BusSend(BusSend::StereoOut(Channel::from_u8(i).unwrap())));

        // Aux and FX bus sends
        if i <= Channel::CH12 as u8 {
            // Channels 1-12 for effects are normal, the rest are not
            map.insert((0x57 + i) as u16, Address::BusSend(BusSend::Effect1(Channel::from_u8(i).unwrap())));
            map.insert((0x63 + i) as u16, Address::BusSend(BusSend::Effect2(Channel::from_u8(i).unwrap())));

            map.insert((0x27 + i) as u16, Address::BusSend(BusSend::Aux1(Channel::from_u8(i).unwrap())));
            map.insert((0x33 + i) as u16, Address::BusSend(BusSend::Aux2(Channel::from_u8(i).unwrap())));
            map.insert((0x3F + i) as u16, Address::BusSend(BusSend::Aux3(Channel::from_u8(i).unwrap())));
            map.insert((0x4B + i) as u16, Address::BusSend(BusSend::Aux4(Channel::from_u8(i).unwrap())));
        }
    }

    // Stereo sends to auxes are different for some reason
    map.insert(0x6F, Address::BusSend(BusSend::Aux1(Channel::CH1314)));
    map.insert(0x70, Address::BusSend(BusSend::Aux1(Channel::CH1516)));
    map.insert(0x71, Address::BusSend(BusSend::Aux2(Channel::CH1314)));
    map.insert(0x72, Address::BusSend(BusSend::Aux2(Channel::CH1516)));
    map.insert(0x73, Address::BusSend(BusSend::Aux3(Channel::CH1314)));
    map.insert(0x74, Address::BusSend(BusSend::Aux3(Channel::CH1516)));
    map.insert(0x75, Address::BusSend(BusSend::Aux4(Channel::CH1314)));
    map.insert(0x76, Address::BusSend(BusSend::Aux4(Channel::CH1516)));
    map.insert(0x7B, Address::BusSend(BusSend::Aux1(Channel::Return1)));
    map.insert(0x7C, Address::BusSend(BusSend::Aux1(Channel::Return2)));
    map.insert(0x7D, Address::BusSend(BusSend::Aux2(Channel::Return1)));
    map.insert(0x7E, Address::BusSend(BusSend::Aux2(Channel::Return2)));
    map.insert(0x7F, Address::BusSend(BusSend::Aux3(Channel::Return1)));
    map.insert(0x80, Address::BusSend(BusSend::Aux3(Channel::Return2)));
    map.insert(0x81, Address::BusSend(BusSend::Aux4(Channel::Return1)));
    map.insert(0x82, Address::BusSend(BusSend::Aux4(Channel::Return2)));

    // Special cases for effects sends
    map.insert(0x77, Address::BusSend(BusSend::Effect1(Channel::CH1314)));
    map.insert(0x78, Address::BusSend(BusSend::Effect1(Channel::CH1516)));
    map.insert(0x79, Address::BusSend(BusSend::Effect2(Channel::CH1314)));
    map.insert(0x7A, Address::BusSend(BusSend::Effect2(Channel::CH1516)));
    map.insert(0x84, Address::BusSend(BusSend::Effect1(Channel::Return2)));
    map.insert(0x85, Address::BusSend(BusSend::Effect2(Channel::Return1)));

    let mut i: u16 = 0x120;
    for knob in vec![EqKnob::F, EqKnob::G, EqKnob::Q] {
        for band in vec![EqBand::Low, EqBand::LoMid, EqBand::HiMid, EqBand::High] {
            for eq_channel in 0u8..=21 {
                if let Some(channel) = EqChannel::from_u8(eq_channel) {
                    map.insert(i, Address::EqControl(knob(band(channel))));
                }
                i += 1;
            }
        }
    }

    // Master volumes
    map.insert(0x1C, Address::BusMaster(Bus::Aux1));
    map.insert(0x1D, Address::BusMaster(Bus::Aux2));
    map.insert(0x1E, Address::BusMaster(Bus::Aux3));
    map.insert(0x1F, Address::BusMaster(Bus::Aux4));
    map.insert(0x24, Address::BusMaster(Bus::StereoOut));
    map.insert(0x25, Address::BusMaster(Bus::Effect1));
    map.insert(0x26, Address::BusMaster(Bus::Effect2));

    // Panning
    let ch1_12 = [Pan::CH1, Pan::CH2, Pan::CH3, Pan::CH4, Pan::CH5, Pan::CH6,
        Pan::CH7, Pan::CH8, Pan::CH9, Pan::CH10, Pan::CH11, Pan::CH12];
    for (i, pan) in ch1_12.into_iter().enumerate() {
        map.insert(0x360 + i as u16, Address::Pan(pan));
    }
    let rest = [Pan::CH13, Pan::CH14, Pan::CH15, Pan::CH16,
        Pan::Return1L, Pan::Return1R, Pan::Return2L, Pan::Return2R,
        Pan::Aux1, Pan::Aux2, Pan::Aux3, Pan::Aux4];
    for (i, pan) in rest.into_iter().enumerate() {
        map.insert(0x374 + i as u16, Address::Pan(pan));
    }
    map.insert(0x3B0, Address::Pan(Pan::Master));

    // Dynamics
    let dyn_channels = (0u8..=13)
        .map(|i| EqChannel::Channel(Channel::from_u8(i).unwrap()))
        .chain([Bus::Aux1, Bus::Aux2, Bus::Aux3, Bus::Aux4, Bus::StereoOut].map(EqChannel::Bus));
    let slots: [(u16, fn(EqChannel) -> DynSlot); 6] = [
        (0x2A6, DynSlot::P1), // Threshold
        (0x2BA, DynSlot::P2), // Attack
        (0x2CE, DynSlot::P3), // Out Gain (C, E, C-H, C-S) / Range (G, D)
        (0x2E2, DynSlot::P4), // Release (C, E, C-H, C-S) / Decay (G, D)
        (0x292, DynSlot::P5), // Knee (C, E) / Hold (G, D) / Width (C-H, C-S)
        (0x27E, DynSlot::P6)  // Ratio (C, E, C-H, C-S)
    ];

    for (i, channel) in dyn_channels.enumerate() {
        map.insert(0x26A + i as u16, Address::DynType(channel));
        for (base, slot) in slots {
            map.insert(base + i as u16, Address::DynParam(slot(channel)));
        }
    }

    let eff_params = [
        EffSlot::P1H, EffSlot::P1L,
        EffSlot::P2H, EffSlot::P2L,
        EffSlot::P3H, EffSlot::P3L,
        EffSlot::P4H, EffSlot::P4L,
        EffSlot::P5H, EffSlot::P5L,
        EffSlot::P6H, EffSlot::P6L,
        EffSlot::P7H, EffSlot::P7L,
        EffSlot::P8H, EffSlot::P8L,
        EffSlot::P9H, EffSlot::P9L,
        EffSlot::P10H, EffSlot::P10L,
        EffSlot::P11H, EffSlot::P11L,
        EffSlot::P12H, EffSlot::P12L,
        EffSlot::P13H, EffSlot::P13L,
        EffSlot::P14H, EffSlot::P14L,
        EffSlot::P15H, EffSlot::P15L,
        EffSlot::P16H, EffSlot::P16L,
        EffSlot::P17H, EffSlot::P17L,
        EffSlot::P18H, EffSlot::P18L,
        EffSlot::P19H, EffSlot::P19L,
        EffSlot::P20H, EffSlot::P20L,
    ];

    // Effect types (0-41) sit next to each other, before effect 1's parameter block
    map.insert(0x2F6, Address::Eff1Type);
    map.insert(0x2F7, Address::Eff2Type);

    for (i, param) in eff_params.iter().enumerate() {
        map.insert(0x2F8 + (i as u16), Address::Eff1Param(*param));
        map.insert(0x320 + (i as u16), Address::Eff2Param(*param));
    }
}