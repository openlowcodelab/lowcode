// 登山赛车音效：全部用 WebAudio 现场合成，不依赖音频文件。
// 引擎声是一条常驻的低频锯齿波，转速与负载由 C# 每隔几帧推一次；其余音效都是一次性的短音。

let ctx = null;
let muted = false;
let engineNodes = null;

function ensure() {
    if (muted) return null;
    if (!ctx) {
        const Ctx = window.AudioContext || window.webkitAudioContext;
        if (!Ctx) return null;
        try { ctx = new Ctx(); } catch { ctx = null; }
    }
    if (ctx && ctx.state === "suspended") ctx.resume().catch(() => {});
    return ctx;
}

export function setMuted(value) {
    muted = !!value;
    if (muted) stopEngine();
}

/** rpm / load 都是 0–1，on 为 false 时熄火，air 为 true 表示腾空（轮子 unloaded，转速冲得更高） */
export function engine(rpm, load, on, air = false) {
    if (!on || muted) { stopEngine(); return; }
    const c = ensure();
    if (!c) return;

    if (!engineNodes) {
        const osc = c.createOscillator();
        const sub = c.createOscillator();
        const filter = c.createBiquadFilter();
        const gain = c.createGain();
        osc.type = "sawtooth";
        sub.type = "square";
        filter.type = "lowpass";
        filter.frequency.value = 500;
        gain.gain.value = 0.0001;
        osc.connect(filter);
        sub.connect(filter);
        filter.connect(gain);
        gain.connect(c.destination);
        osc.start();
        sub.start();
        engineNodes = { osc, sub, filter, gain };
    }

    const t = c.currentTime;
    // 腾空时负载骤降、声音更尖更亮，像松了离合空踩一脚
    const pitch = 38 + rpm * (air ? 165 : 110);
    engineNodes.osc.frequency.setTargetAtTime(pitch, t, air ? 0.04 : 0.06);
    engineNodes.sub.frequency.setTargetAtTime(pitch / (air ? 2.6 : 2), t, 0.06);
    engineNodes.filter.frequency.setTargetAtTime(320 + load * 700 + rpm * (air ? 900 : 500), t, 0.1);
    engineNodes.gain.gain.setTargetAtTime(0.016 + load * 0.028 + rpm * (air ? 0.026 : 0.016), t, 0.1);
}

export function stopEngine() {
    if (!engineNodes || !ctx) { engineNodes = null; return; }
    const { osc, sub, gain } = engineNodes;
    engineNodes = null;
    try {
        gain.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.05);
        osc.stop(ctx.currentTime + 0.25);
        sub.stop(ctx.currentTime + 0.25);
    } catch { /* 节点已停 */ }
}

function tone(c, freq, dur, type, vol, delay = 0, slideTo = 0) {
    const t0 = c.currentTime + delay;
    const osc = c.createOscillator();
    const amp = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo > 0) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    amp.gain.setValueAtTime(0.0001, t0);
    amp.gain.exponentialRampToValueAtTime(vol, t0 + 0.012);
    amp.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(amp);
    amp.connect(c.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.03);
}

function noise(c, dur, vol, cutoff, delay = 0) {
    const length = Math.max(1, Math.floor(c.sampleRate * dur));
    const buffer = c.createBuffer(1, length, c.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length);

    const source = c.createBufferSource();
    source.buffer = buffer;
    const filter = c.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = cutoff;
    const amp = c.createGain();
    amp.gain.value = vol;
    source.connect(filter);
    filter.connect(amp);
    amp.connect(c.destination);
    source.start(c.currentTime + delay);
}

/** intensity 是 0–1 的力度，落地与碰撞按它调音量 */
export function play(name, intensity = 1) {
    const c = ensure();
    if (!c) return;
    const k = Math.max(0.15, Math.min(1, intensity));

    switch (name) {
        case "coin":
            tone(c, 988, 0.07, "square", 0.045);
            tone(c, 1319, 0.11, "square", 0.04, 0.06);
            break;
        case "fuel":
            tone(c, 330, 0.1, "triangle", 0.07);
            tone(c, 494, 0.14, "triangle", 0.07, 0.09);
            break;
        case "nitro":
            noise(c, 0.45, 0.09, 2400);
            tone(c, 180, 0.4, "sawtooth", 0.035, 0, 620);
            break;
        case "land":
            noise(c, 0.18, 0.05 + 0.1 * k, 420 + 500 * k);
            tone(c, 90, 0.14, "sine", 0.06 + 0.08 * k, 0, 45);
            break;
        // 离地：一瞬上扬的胎噪 + 短促哨音，越猛越亮
        case "takeoff":
            noise(c, 0.22, 0.05 + 0.06 * k, 1800 + 1600 * k);
            tone(c, 260, 0.18, "triangle", 0.03 + 0.02 * k, 0, 620);
            break;
        // 底盘刮地：一串细碎的沙石声
        case "scrape":
            noise(c, 0.16, 0.05, 2600);
            noise(c, 0.12, 0.04, 1500, 0.05);
            break;
        // 熄火：转速滑落到底
        case "stall":
            tone(c, 190, 0.5, "sawtooth", 0.06, 0, 52);
            break;
        case "flip":
            tone(c, 523, 0.08, "triangle", 0.06);
            tone(c, 659, 0.08, "triangle", 0.06, 0.07);
            tone(c, 784, 0.14, "triangle", 0.06, 0.14);
            break;
        // 连翻：圈数越多音阶爬得越高
        case "combo": {
            const n = Math.max(2, Math.min(5, Math.round(intensity)));
            for (let i = 0; i < n; i++) tone(c, 523 * Math.pow(1.122, i * 3), 0.12, "square", 0.05, i * 0.07);
            break;
        }
        case "bonus":
            tone(c, 659, 0.08, "square", 0.04);
            tone(c, 880, 0.12, "square", 0.04, 0.07);
            break;
        case "milestone":
            tone(c, 587, 0.1, "triangle", 0.06);
            tone(c, 880, 0.18, "triangle", 0.06, 0.09);
            break;
        case "crash":
            noise(c, 0.5, 0.18, 900);
            tone(c, 140, 0.4, "sawtooth", 0.08, 0, 40);
            break;
        case "win":
            [523, 659, 784, 1047].forEach((f, i) => tone(c, f, 0.18, "triangle", 0.07, i * 0.11));
            break;
        default:
            break;
    }
}
