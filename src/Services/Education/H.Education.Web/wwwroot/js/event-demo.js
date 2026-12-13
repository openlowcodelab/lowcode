// 知识地图的动画演示播放器：把 demos.json 里的原语序列回放成进攻箭头、行军战线、
// 迁徙脚印、货物流动与起义扩散，字幕与进度条整块由 JS 拥有，避免每帧走 Blazor 互操作。
//
// 同一批原语在不同「事件类型」下要长得不一样：战争要粗箭头压境、出行要一步一个脚印、
// 改革要盖印加辐射、起义要一地举火四下响应。所以每种风格给一套主题（见 THEMES），
// 播放器按主题决定 arrow 怎么画、clash 用什么符号、点标记多大，数据里没写 style 时
// 由 events.json 的 type 推导（见 TYPE_STYLE）。
//
// 字幕可以整句朗读出来（见下面的 narrate 一节）：念完一句才放行下一句的字幕，
// 否则十来个节拍十秒钟走完，每句都被掐成半截。

import { narrate, narrateLocal, stop as stopSpeech } from './tts.js';

const KIND_WINDOW = 0.14;
const VOICE_STORE_KEY = 'km-demo-voice';

function loadVoicePref() {
    try { return localStorage.getItem(VOICE_STORE_KEY) !== 'off'; } catch (err) { return true; }
}

function saveVoicePref(on) {
    try { localStorage.setItem(VOICE_STORE_KEY, on ? 'on' : 'off'); } catch (err) { /* 无痕模式存取失败就算了 */ }
}

// 服务端合成端点在应用同源，讲解词全是中文，语种交给后端按汉字判定
function speechUrl(text) {
    return `/api/education/speech?text=${encodeURIComponent(text)}`;
}

// 事件类型 → 动画风格，数据侧只写中文 type，这里统一换成风格键
export const TYPE_STYLE = {
    '战争': 'war', '起义': 'revolt', '政变': 'coup', '改革': 'reform', '制度': 'reform',
    '出行': 'travel', '迁都': 'travel', '外交': 'diplomacy', '建国': 'state', '疆域': 'state',
    '科技': 'science'
};

// arrowMode 决定 arrow/route 步骤长成什么样；clashSym 决定 clash 的符号
const THEMES = {
    war: {
        tag: '战争', accent: '#a3282a', arrowMode: 'march', clashSym: 'sword',
        note: '粗箭头表示进攻方向', headScale: 1.12, sym: 'flag'
    },
    revolt: {
        tag: '起义', accent: '#cf5a1f', arrowMode: 'raid', clashSym: 'fire',
        note: '一地举火、四方响应', sym: 'flame'
    },
    coup: {
        tag: '政变', accent: '#5b3ea8', arrowMode: 'dart', clashSym: 'bolt',
        note: '宫门一夜易主', sym: 'bolt'
    },
    reform: {
        tag: '改革', accent: '#1268a8', arrowMode: 'flow', clashSym: 'ring',
        note: '一纸令下、逐地推行', sym: 'seal'
    },
    travel: {
        tag: '出行', accent: '#8b5a2b', arrowMode: 'foot', clashSym: 'ring',
        note: '一步一步走出去', sym: 'city'
    },
    diplomacy: {
        tag: '外交', accent: '#2f8f7a', arrowMode: 'twin', clashSym: 'ring',
        note: '两边走到一张桌前', sym: 'banner'
    },
    state: {
        tag: '建国', accent: '#b03a2e', arrowMode: 'sweep', clashSym: 'star',
        note: '定都并向外铺开', headScale: 1.05, sym: 'star'
    },
    science: {
        tag: '科技', accent: '#2d6cdf', arrowMode: 'thin', clashSym: 'pulse',
        note: '一次突破', sym: 'tower'
    },
    poem: {
        tag: '诗词', accent: '#7b5cd6', arrowMode: 'foot', clashSym: 'ink',
        note: '走到那一地，写下那一句', sym: 'book'
    },
    culture: {
        tag: '文化', accent: '#165dff', arrowMode: 'flow', clashSym: 'ink',
        note: '从一处生根，往多地开花', sym: 'book'
    },
    economy: {
        tag: '经济', accent: '#12a150', arrowMode: 'flow', clashSym: 'ring',
        note: '产在地，钱在路上', sym: 'coin'
    },
    trail: {
        tag: '足迹', accent: '#8b5a2b', arrowMode: 'foot', clashSym: 'ring',
        note: '一生走过的路', sym: 'city'
    }
};

function themeOf(scene) {
    const key = scene.style || TYPE_STYLE[scene.tag] || '';
    return THEMES[key] ? { key, ...THEMES[key] } : { key: '', tag: scene.tag || '演示', accent: '#b03a2e', arrowMode: 'sweep', clashSym: 'burst', headScale: 1, sym: 'dot', note: '' };
}

export function createDemoPlayer(L, map, root, resolveRoute, onStop) {
    let paneReady = false;
    let host = null;
    let layer = null;
    let actors = [];
    let scene = null;
    let theme = themeOf({});
    let timer = 0;
    let clock = 0;
    let progress = 0;
    let running = false;
    let speed = 1;
    let beat = 0;
    let voiceOn = loadVoicePref();
    let speaking = false;
    let spoken = null;
    let spokenAt = 0;
    let speakSeq = 0;
    let warmers = new Set();
    let warmed = new Set();
    let scrubbing = false;
    let scrubSettle = 0;

    function ensurePane() {
        if (paneReady) return;
        map.createPane('demo').style.zIndex = 320;
        paneReady = true;
    }

    function ensureHost() {
        if (host) return host;
        host = document.createElement('div');
        host.className = 'km-demo';
        host.innerHTML = ''
            + '<div class="km-demo-head">'
            + '<span class="km-demo-tag"></span>'
            + '<span class="km-demo-title"></span>'
            + '<span class="km-demo-sides"></span>'
            + '<button type="button" class="km-demo-x" title="退出演示">✕</button>'
            + '</div>'
            + '<div class="km-demo-cap"></div>'
            + '<div class="km-demo-foot">'
            + '<button type="button" class="km-demo-btn km-demo-play" title="播放/暂停">❚❚</button>'
            + '<button type="button" class="km-demo-btn km-demo-replay" title="重播">↻</button>'
            + '<input type="range" class="km-demo-track" min="0" max="1000" value="0" aria-label="演示进度" />'
            + '<button type="button" class="km-demo-btn km-demo-voice" title="朗读字幕">朗读</button>'
            + '<button type="button" class="km-demo-btn km-demo-speed" title="播放速度">1×</button>'
            + '</div>';
        root.appendChild(host);
        host.querySelector('.km-demo-x').addEventListener('click', stop);
        host.querySelector('.km-demo-play').addEventListener('click', toggle);
        host.querySelector('.km-demo-replay').addEventListener('click', replay);
        host.querySelector('.km-demo-speed').addEventListener('click', cycleSpeed);
        host.querySelector('.km-demo-voice').addEventListener('click', toggleVoice);
        host.querySelector('.km-demo-track').addEventListener('input', onScrub);
        document.addEventListener('keydown', onKey);
        return host;
    }

    // ---- 字幕朗读 ----

    function setVoiceButton() {
        const btn = host?.querySelector('.km-demo-voice');
        if (!btn) return;
        btn.textContent = voiceOn ? '朗读' : '静音';
        btn.classList.toggle('on', voiceOn);
        btn.title = voiceOn ? '正在念字幕，点击关闭' : '已静音，点击开启字幕朗读';
    }

    function markSpeaking(on) {
        speaking = on;
        host?.classList.toggle('km-demo-speaking', on);
    }

    function toggleVoice() {
        voiceOn = !voiceOn;
        saveVoicePref(voiceOn);
        setVoiceButton();
        if (!voiceOn) {
            speakSeq++;
            stopSpeech();
            markSpeaking(false);
        } else if (running && spoken) {
            // 关掉再打开时把当前这句补念上，不然用户会以为按钮没反应
            speakLine(spoken);
        }
    }

    // 一句念完才放行下一句的字幕；服务端不通或被自动播放策略拦下，就退回浏览器本地音色。
    // 两条路都不通也不能把动画卡住，所以无论结果如何最后都要把 speaking 摘掉。
    async function speakLine(text) {
        if (!text) return;
        const seq = ++speakSeq;
        spokenAt = progress;
        markSpeaking(true);
        // 趁这句在放，先把下一句丢给服务端合成；等这句念完再发就白等了
        warmAhead(text);
        let status = await narrate(speechUrl(text), speed);
        if (status !== 'ok' && status !== 'stopped') status = await narrateLocal(text, speed);
        if (seq !== speakSeq) return;      // 期间已经切句/暂停/退出，别再动状态
        markSpeaking(false);
        clock = performance.now();
    }

    function cancelSpeech() {
        speakSeq++;
        if (speaking) stopSpeech();
        markSpeaking(false);
    }

    // 下一句只要提前塞进 Audio 元素，浏览器会走同一份 HTTP 缓存，正式念到时几乎是零延迟
    function warmAhead(text) {
        if (!voiceOn || !scene) return;
        const next = scene.steps.find(s => s.cap && s.cap !== text && s.t > spokenAt + 0.001);
        if (!next || warmed.has(next.cap)) return;
        warmed.add(next.cap);
        const el = new Audio();
        el.preload = 'auto';
        el.src = speechUrl(next.cap);
        warmers.add(el);
    }

    function onKey(e) {
        if (e.key === 'Escape' && running) stop();
    }

    function cycleSpeed() {
        speed = speed === 1 ? 2 : speed === 2 ? 0.5 : 1;
        host.querySelector('.km-demo-speed').textContent = `${speed}×`;
        clock = performance.now();
        // 正在念的那句按新速率重来，否则变速只对画面生效、语速跟不上
        if (voiceOn && running && spoken) speakLine(spoken);
        else cancelSpeech();
    }

    function onScrub(e) {
        progress = Number(e.target.value) / 1000;
        resetActors();
        // 不复位 spoken 就没法念新落点这句
        spoken = null;
        // 拖动过程中只挪画面，别每帧都发一次朗读请求；松手 settle 后再念落点这句
        scrubbing = true;
        clearTimeout(scrubSettle);
        scrubSettle = setTimeout(() => {
            scrubbing = false;
            if (running && voiceOn && spoken) speakLine(spoken);
        }, 300);
        paint(true);
        clock = performance.now();
    }

    // 二次贝塞尔采样，curve 是垂直方向的偏移比例，用来把行军线画成有朝向的弧线
    function bendPath(from, to, curve, n) {
        const [lat1, lon1] = from;
        const [lat2, lon2] = to;
        const dLat = lat2 - lat1;
        const dLon = lon2 - lon1;
        const k = curve || 0;
        const cLat = (lat1 + lat2) / 2 - dLon * k;
        const cLon = (lon1 + lon2) / 2 + dLat * k;
        const pts = [];
        const steps = n || 40;
        for (let i = 0; i <= steps; i++) {
            const u = i / steps;
            const v = 1 - u;
            pts.push([
                v * v * lat1 + 2 * v * u * cLat + u * u * lat2,
                v * v * lon1 + 2 * v * u * cLon + u * u * lon2
            ]);
        }
        return pts;
    }

    // 折点序列转连续路径：route/foot 给了 via 时按顺序分段弯曲，不是一段直线
    function chainPath(waypoints, curve) {
        const pts = [];
        for (let i = 1; i < waypoints.length; i++) {
            const seg = bendPath(waypoints[i - 1], waypoints[i], curve, 22);
            pts.push(...(i === 1 ? seg : seg.slice(1)));
        }
        return pts.length > 1 ? pts : [];
    }

    // 屏幕正北为 0 度，经度差按纬度收缩后才能对上真实方位
    function bearing(a, b) {
        const dLon = (b[1] - a[1]) * Math.cos(((a[0] + b[0]) / 2) * Math.PI / 180);
        return Math.atan2(dLon, b[0] - a[0]) * 180 / Math.PI;
    }

    function alongPath(pts, k) {
        const count = Math.max(2, Math.round(pts.length * k));
        return pts.slice(0, count);
    }

    function pointAt(pts, k) {
        if (!pts.length) return null;
        return pts[Math.min(pts.length - 1, Math.max(0, Math.round((pts.length - 1) * k)))];
    }

    // 沿路径左右错开 amt 度，用来画脚印的双脚、车马的双辙、双线箭头
    function sidePath(pts, amt) {
        return pts.map((p, i) => {
            const a = pts[Math.max(0, i - 1)];
            const b = pts[Math.min(pts.length - 1, i + 1)];
            const cos = Math.cos(p[0] * Math.PI / 180) || 1;
            const dLon = (b[1] - a[1]) * cos;
            const dLat = b[0] - a[0];
            const n = Math.hypot(dLat, dLon) || 1;
            return [p[0] + (-dLon / n) * amt, p[1] + (dLat / n) * amt / cos];
        });
    }

    // 把路径折成锯齿，用来画两军对峙的战线；取前后两点才量得出垂直方向
    function zigPath(pts, amp, waves) {
        const out = [];
        const n = waves * 2;
        for (let i = 0; i <= n; i++) {
            const u = i / n;
            const p = pointAt(pts, u);
            const q = pointAt(pts, Math.min(1, u + 1 / n));
            out.push(i % 2 ? sidePath([p, q], amp)[0] : p);
        }
        return out;
    }

    function sideColor(name) {
        return (scene && scene.sides && scene.sides[name]) || theme.accent;
    }

    function own(a, ...items) {
        for (const it of items) if (it) a.layers.push(it);
        return items[0];
    }

    // 每个 actor 统一一个 layers 数组，撤场时整批移除，不必再逐个字段判断
    function actor(step, extra) {
        const a = { step, layers: [], update: () => { }, drop: null, ...extra };
        return a;
    }

    function markerAt(latlng, className, html) {
        return L.marker(latlng, {
            pane: 'demo', interactive: false,
            icon: L.divIcon({ className, html, iconSize: [0, 0] })
        }).addTo(layer);
    }

    function labelAt(latlng, text, color) {
        return markerAt(latlng, 'km-demo-label', `<span style="border-color:${color}">${esc(text)}</span>`);
    }

    function setRot(el, deg) {
        el?.style.setProperty('--rot', `${deg}deg`);
    }

    // ---------- 箭头家族：同一个 arrow 步骤按风格长成粗进攻箭头/袭扰短线/闪电/流向 ----------

    function makeGrow(step, pts, opts) {
        const color = sideColor(step.side);
        const weight = opts.weight || 3.4;
        const a = actor(step, { kind: 'grow', pts });
        const line = own(a, L.polyline([], {
            pane: 'demo', color, weight, opacity: 0.95,
            dashArray: opts.dash ? opts.dashStr || '7 6' : null, lineCap: 'round',
            className: opts.className || null
        }).addTo(layer));
        const head = own(a, markerAt(pts[0], `km-demo-arrow ${opts.headClass || ''}`,
            `<i style="border-bottom-color:${color}"></i>`));
        a.line = line;
        a.head = head;
        a.done = false;
        a.update = function (k) {
            const part = alongPath(this.pts, k);
            this.line.setLatLngs(part);
            const tip = part[part.length - 1];
            const prev = part[Math.max(0, part.length - 3)];
            this.head.setLatLng(tip);
            setRot(this.head.getElement()?.firstElementChild, bearing(prev, tip));
            if (k >= 1 && !this.done) {
                this.done = true;
                if (step.label) own(this, labelAt(tip, step.label, color));
                if (step.banner) own(this, markerAt(tip, 'km-demo-point s-banner', `<i style="--c:${color}"></i>`));
            }
        };
        return a;
    }

    // 进攻粗箭头：宽实线 + 大白描边 + 大号箭头 + 沿线流动的方向纹
    function makeMarch(step, pts) {
        const color = sideColor(step.side);
        const w = 7.2 * (step.width || 1) * (theme.headScale || 1);
        const a = actor(step, { kind: 'march', pts });
        own(a, L.polyline([], {
            pane: 'demo', color: '#fff6ef', weight: w + 5.5, opacity: 0.62, lineCap: 'round', interactive: false
        }).addTo(layer));
        const band = own(a, L.polyline([], {
            pane: 'demo', color, weight: w, opacity: 0.94, lineCap: 'butt', interactive: false
        }).addTo(layer));
        // 纹路线压在粗箭头上做"推进感"，靠 CSS 动 stroke-dashoffset
        const flow = own(a, L.polyline([], {
            pane: 'demo', color: '#ffffff', weight: Math.max(1.6, w * 0.26), opacity: 0.75,
            dashArray: '2 16', className: 'km-march-flow', interactive: false
        }).addTo(layer));
        const head = own(a, markerAt(pts[0], 'km-demo-arrow km-arrow-war', `<i style="border-bottom-color:${color}"></i>`));
        // 起点留一个出发标记，箭头是从这里推出去的
        own(a, markerAt(pts[0], 'km-demo-tail', `<i style="--c:${color}"></i>`));
        a.band = band;
        a.head = head;
        a.done = false;
        a.update = function (k) {
            const part = alongPath(this.pts, k);
            this.band.setLatLngs(part);
            flow.setLatLngs(part);
            const tip = part[part.length - 1];
            const prev = part[Math.max(0, part.length - 4)];
            this.head.setLatLng(tip);
            setRot(this.head.getElement()?.firstElementChild, bearing(prev, tip));
            if (k >= 1 && !this.done) {
                this.done = true;
                if (step.label) own(this, labelAt(tip, step.label, color));
                // 插旗由数据或 sceneForEvent 指定，一场仗只在一处决胜点插旗，免得满屏旗子
                if (step.banner === true) {
                    own(this, markerAt(tip, 'km-demo-point s-banner', `<i style="--c:${color}"></i>`));
                }
            }
        };
        return a;
    }

    // 袭扰线：起义/流寇用的短促虚线，到点起火
    function makeRaid(step, pts) {
        const color = sideColor(step.side);
        const a = makeGrow(step, pts, { weight: 4.2, dash: true, dashStr: '3 7', headClass: 'km-arrow-raid' });
        const wrap = a.update;
        a.update = function (k) {
            wrap.call(this, k);
            if (k >= 1 && !this.burned) {
                this.burned = true;
                own(this, markerAt(pointAt(this.pts, 1), 'km-demo-point s-flame', `<i style="--c:${color}"></i>`));
            }
        };
        return a;
    }

    // 闪电线：政变用的短急直线，几乎不带弯曲
    function makeDart(step, pts) {
        return makeGrow(step, pts, { weight: 2.6, headClass: 'km-arrow-dart', dash: false });
    }

    // 双线对进：外交使团从两边往一张桌前走
    function makeTwin(step, pts) {
        const color = sideColor(step.side);
        const a = actor(step, { kind: 'twin', pts });
        const left = own(a, L.polyline([], { pane: 'demo', color, weight: 2.4, opacity: 0.9, dashArray: '10 5', interactive: false }).addTo(layer));
        const right = own(a, L.polyline([], { pane: 'demo', color, weight: 2.4, opacity: 0.9, dashArray: '10 5', interactive: false }).addTo(layer));
        const head = own(a, markerAt(pts[0], 'km-demo-ring', `<i style="--c:${color}"></i>`));
        const gap = Math.min(0.22, Math.max(0.02, spanDeg(pts) * 0.03));
        a.update = function (k) {
            const part = alongPath(this.pts, k);
            left.setLatLngs(sidePath(part, gap));
            right.setLatLngs(sidePath(part, -gap));
            head.setLatLng(pointAt(part, 1));
            if (k >= 1 && step.label && !this.tip) own(this, labelAt(pointAt(this.pts, 1), step.label, color));
        };
        return a;
    }

    // 细线：科技/工程，笔画干净，到点打脉冲
    function makeThin(step, pts) {
        const color = sideColor(step.side);
        const a = makeGrow(step, pts, { weight: 1.8, dash: false, headClass: 'km-arrow-thin' });
        const wrap = a.update;
        a.update = function (k) {
            wrap.call(this, k);
            if (k >= 1 && !this.pulsed) {
                this.pulsed = true;
                own(this, L.circle(pointAt(this.pts, 1), { pane: 'demo', radius: 0, color, weight: 2, opacity: 0.9, fillOpacity: 0, className: 'km-pulse', interactive: false }).addTo(layer));
            }
        };
        return a;
    }

    // ---------- 脚印：一步一个印，人骑在推进端 ----------

    // 不同走法留下不同的印子：步行是脚窝、骑马是马蹄、行船是尾迹、车马是双辙
    function footGlyph(i, gait) {
        const flip = i % 2 ? ' r' : '';
        if (gait === 'ship') return `fp wake${flip}`;
        if (gait === 'horse') return `fp hoof${flip}`;
        if (gait === 'cart') return `fp rut${flip}`;
        if (gait === 'fly') return `fp dash${flip}`;
        return `fp step${flip}`;
    }

    function walkerGlyph(gait, color) {
        const cls = `km-demo-walker g-${gait || 'walk'}`;
        if (gait === 'ship') return markerAt([0, 0], cls, `<i style="--c:${color}"><b class="hull"></b><b class="sail"></b></i>`);
        if (gait === 'horse') return markerAt([0, 0], cls, `<i style="--c:${color}"><b class="body"></b><b class="leg a"></b><b class="leg b"></b><b class="head"></b></i>`);
        if (gait === 'fly') return markerAt([0, 0], cls, `<i style="--c:${color}"><b class="plane"></b></i>`);
        if (gait === 'cart') return markerAt([0, 0], cls, `<i style="--c:${color}"><b class="wheel"></b><b class="box"></b></i>`);
        return markerAt([0, 0], cls, `<i style="--c:${color}"><b class="leg a"></b><b class="leg b"></b><b class="body"></b><b class="head"></b></i>`);
    }

    function makeFoot(step, pts) {
        const color = sideColor(step.side);
        const gait = step.gait || 'walk';
        const a = actor(step, { kind: 'foot', pts });
        const total = pts.length;
        const n = Math.max(4, Math.min(26, step.steps || Math.round(total / 4)));
        const spacing = 1 / n;
        // 左右错开的距离随路径长短走，近距离 hops 才不会被两枚脚窝劈成两条线
        const lateral = Math.min(0.14, Math.max(0.012, spanDeg(pts) * 0.022));
        const prints = [];
        // 车马双辙画成两条平行细线，其余都是一枚一枚落点
        if (gait === 'cart') {
            const rut = Math.min(0.12, Math.max(0.01, lateral * 0.9));
            own(a, L.polyline(sidePath(pts, rut), { pane: 'demo', color, weight: 1.5, opacity: 0.55, interactive: false }).addTo(layer));
            own(a, L.polyline(sidePath(pts, -rut), { pane: 'demo', color, weight: 1.5, opacity: 0.55, interactive: false }).addTo(layer));
        }
        for (let i = 0; i < n; i++) {
            const at = (i + 0.5) * spacing;
            const base = pointAt(pts, at);
            const prev = pointAt(pts, Math.max(0, at - 0.03));
            const next = pointAt(pts, Math.min(1, at + 0.03));
            const off = (i % 2 ? lateral : -lateral) * (gait === 'walk' ? 1 : 0.6);
            const spot = sidePath([prev, base, next], off)[1];
            const m = own(a, markerAt(spot, 'km-demo-fp',
                `<i class="${footGlyph(i, gait)}" style="--c:${color};--rot:${bearing(prev, next).toFixed(1)}deg"></i>`));
            m.setOpacity(0);
            prints.push({ m, at });
        }
        const trail = own(a, L.polyline([], {
            pane: 'demo', color, weight: gait === 'ship' ? 2.2 : 1.4, opacity: 0.4,
            dashArray: gait === 'ship' ? '1 9' : '2 6', interactive: false
        }).addTo(layer));
        const walker = own(a, walkerGlyph(gait, color));
        const halo = own(a, L.circle(pts[0], {
            pane: 'demo', radius: 0, color, weight: 1, opacity: 0, fillOpacity: 0, interactive: false
        }).addTo(layer));
        // 步行/骑马的小人必须站正，只有船、车、飞机会随路径转向
        const spin = gait === 'ship' || gait === 'cart' || gait === 'fly';
        a.update = function (k) {
            const tip = pointAt(this.pts, k);
            trail.setLatLngs(alongPath(this.pts, k));
            walker.setLatLng(tip);
            if (spin) {
                const ahead = pointAt(this.pts, Math.min(1, k + 0.04));
                const behind = pointAt(this.pts, Math.max(0, k - 0.04));
                if (ahead && behind) setRot(walker.getElement()?.firstElementChild, bearing(behind, ahead));
            }
            // 脚印按落地顺序出现，越早的越淡，看着像人已经走过去了
            for (const p of prints) {
                if (k < p.at) continue;
                p.m.setOpacity(Math.max(0.24, 1 - (k - p.at) * 1.1));
            }
            if (k < 1) {
                // 脚下的一点微光表示"此刻正走到这里"，随 beat 轻轻起伏
                const pulse = 52000 + Math.abs(Math.sin(beat / 9)) * 24000;
                halo.setLatLng(tip);
                halo.setRadius(pulse);
                halo.setStyle({ opacity: 0.2 });
            } else {
                halo.setStyle({ opacity: 0 });
            }
            if (k >= 1 && !this.done) {
                this.done = true;
                if (step.label) own(this, labelAt(pointAt(this.pts, 1), step.label, color));
            }
        };
        a.walker = walker;
        a.gait = gait;
        return a;
    }

    // ---------- 流向线：货物流通、政令下达、思想传播 ----------

    const GOODS_GLYPH = { 丝绸: '丝', 茶叶: '茶', 瓷器: '瓷', 盐: '盐', 粮: '粮', 银: '银', 马: '马', 书: '书' };

    function makeFlow(step, pts) {
        const color = sideColor(step.side);
        const a = actor(step, { kind: 'flow', pts });
        const base = own(a, L.polyline([], {
            pane: 'demo', color, weight: 2.1, opacity: 0.72, dashArray: '9 7',
            className: 'km-flow-line', interactive: false
        }).addTo(layer));
        const count = Math.max(1, Math.min(6, step.count || 3));
        const tag = GOODS_GLYPH[step.goods];
        const dots = [];
        for (let i = 0; i < count; i++) {
            dots.push(own(a, markerAt(pts[0], 'km-demo-flow-dot',
                `<i style="--c:${color}">${tag ? `<b>${tag}</b>` : ''}</i>`)));
        }
        a.update = function (k) {
            const drawn = Math.min(1, k * 1.25);
            base.setLatLngs(alongPath(this.pts, drawn));
            dots.forEach((d, i) => {
                if (k < 0.04) { d.setOpacity(0); return; }
                // 光点只能跑在已经画出来的那段线上，否则会脱离线条
                const u = ((k * 1.7 + i / count) % 1) * drawn;
                d.setOpacity(Math.min(1, k * 2) * 0.95);
                d.setLatLng(pointAt(this.pts, u));
            });
            if (k >= 1 && step.label && !this.tip) {
                this.tip = own(this, labelAt(pointAt(this.pts, 1), step.label, color));
            }
        };
        return a;
    }

    // ---------- 战线 / 墨晕 / 落点 / 交战 / 区域 ----------

    // 路径跨度越大，战线锯齿也要跟着放大，否则在缩小的地图上退化成一条直线
    function spanDeg(pts) {
        let sum = 0;
        for (let i = 1; i < pts.length; i++) sum += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
        return sum;
    }

    function makeFront(step, pts) {
        const color = sideColor(step.side);
        const a = actor(step, { kind: 'front', pts });
        const amp = step.zig ? step.zig / 120 : Math.min(0.75, Math.max(0.05, spanDeg(pts) * 0.045));
        const shape = zigPath(pts, amp, step.waves || 9);
        const line = own(a, L.polyline([], {
            pane: 'demo', color, weight: 3.6, opacity: 0, lineCap: 'round', lineJoin: 'round', interactive: false
        }).addTo(layer));
        const posts = [pointAt(pts, 0), pointAt(pts, 1)].map(p => own(a, markerAt(p, 'km-demo-shield', `<i style="--c:${color}"></i>`)));
        a.update = function (k) {
            line.setStyle({ opacity: Math.min(0.95, k * 1.3) });
            line.setLatLngs(shape.slice(0, Math.max(2, Math.round(shape.length * Math.min(1, k * 1.4)))));
            posts.forEach((p, i) => p.setOpacity(i === 0 || k > 0.5 ? 1 : 0));
            if (k >= 1 && step.label && !this.tip) this.tip = own(this, labelAt(pointAt(this.pts, 1), step.label, color));
        };
        return a;
    }

    function makeInk(step) {
        const color = sideColor(step.side);
        const at = [step.lat, step.lon];
        const a = actor(step, { kind: 'ink' });
        const blobs = [0, 1, 2].map(i => own(a, L.circle(at, {
            pane: 'demo', radius: 0, color, weight: 0, fillColor: color, fillOpacity: 0,
            className: 'km-ink', interactive: false
        }).addTo(layer)));
        const seal = own(a, markerAt(at, 'km-demo-point s-ink', `<i style="--c:${color}"></i>`));
        if (step.label) own(a, labelAt(at, step.label, color));
        a.update = function (k) {
            const r = step.radius || 320000;
            blobs.forEach((b, i) => {
                const local = Math.min(1, k * 1.5 - i * 0.18);
                if (local <= 0) return;
                b.setRadius(local * r * (0.5 + i * 0.3));
                b.setStyle({ fillOpacity: (1 - local) * 0.2 + 0.04 });
            });
            seal.setOpacity(Math.min(1, k * 3));
        };
        return a;
    }

    // 只有画过样式的符号能用，数据里写错或写了没实现的，退回主题默认符号而不是画成看不见
    const POINT_SYMS = new Set(['dot', 'city', 'star', 'flag', 'flame', 'seal', 'gate', 'ship', 'book', 'coin', 'tower', 'banner', 'bolt', 'ink', 'orbit', 'kiln']);
    const CLASH_SYMS = new Set(['burst', 'sword', 'bolt', 'fire', 'ring', 'star', 'pulse', 'ink']);

    function makePoint(step) {
        const color = sideColor(step.side);
        const want = step.sym || theme.sym || 'dot';
        const sym = POINT_SYMS.has(want) ? want : 'dot';
        const a = actor(step, { kind: 'pop' });
        own(a, markerAt([step.lat, step.lon], `km-demo-point s-${sym}`, `<i style="--c:${color}"></i>`));
        if (step.label) own(a, labelAt([step.lat, step.lon], step.label, color));
        return a;
    }

    function makeClash(step) {
        const color = sideColor(step.side);
        const at = [step.lat, step.lon];
        const want = step.sym || theme.clashSym || 'burst';
        const sym = CLASH_SYMS.has(want) ? want : 'burst';
        const a = actor(step, { kind: 'clash' });
        own(a, markerAt(at, `km-demo-clash c-${sym}`, `<i style="--c:${color}"></i>`));
        const rings = [0, 1, 2].map(i => own(a, L.circle(at, {
            pane: 'demo', radius: 0, color, weight: 2, opacity: 0, fillOpacity: 0, interactive: false
        }).addTo(layer)));
        if (step.label) own(a, labelAt(at, step.label, color));
        a.update = function (k) {
            rings.forEach((r, i) => {
                const local = Math.min(1, k * 1.6 - i * 0.22);
                r.setRadius(local * (step.radius || 260000));
                r.setStyle({ opacity: local < 1 ? 0.8 - local * 0.8 : 0 });
            });
        };
        return a;
    }

    function makeRegion(step) {
        const color = sideColor(step.side);
        const rings = (step.rings || []).map(ring => ring.map(([lon, lat]) => [lat, lon]));
        const a = actor(step, { kind: 'region' });
        const poly = own(a, L.polygon(rings, {
            pane: 'demo', color, weight: 2, fillColor: color, fillOpacity: 0
        }).addTo(layer));
        if (step.label && rings.length) own(a, labelAt(poly.getBounds().getCenter(), step.label, color));
        a.update = k => poly.setStyle({ fillOpacity: k * (step.fill ?? 0.32) });
        return a;
    }

    // 起义/政变这类"一地首事、各地响应"，用同心圆扩散加射向各响应点的细线表现
    function makeRipple(step) {
        const color = sideColor(step.side);
        const at = [step.lat, step.lon];
        const a = actor(step, { kind: 'ripple' });
        const rings = [0, 1, 2].map(() => own(a, L.circle(at, {
            pane: 'demo', radius: 0, color, weight: 1.8, opacity: 0, fillOpacity: 0, interactive: false
        }).addTo(layer)));
        const wantSeed = theme.sym === 'flame' ? 'flame' : (step.sym || 'star');
        const seedSym = POINT_SYMS.has(wantSeed) ? wantSeed : 'star';
        const seed = own(a, markerAt(at, `km-demo-point s-${seedSym}`, `<i style="--c:${color}"></i>`));
        if (step.label) own(a, labelAt(at, step.label, color));
        const spokes = (step.to || []).map(target => own(a, L.polyline(
            bendPath(at, [target[1], target[0]], 0.1, 18),
            { pane: 'demo', color, weight: 2, opacity: 0, dashArray: '5 5', interactive: false }).addTo(layer)));
        a.update = function (k) {
            rings.forEach((r, i) => {
                const local = Math.min(1, k * 1.5 - i * 0.2);
                if (local <= 0) return;
                r.setRadius(local * (step.radius || 900000));
                r.setStyle({ opacity: (1 - local) * 0.75 });
            });
            spokes.forEach((s, i) => {
                const local = Math.min(1, Math.max(0, k * 2 - 0.5 - i * 0.08));
                s.setStyle({ opacity: local * 0.85 });
                if (local >= 1 && !s.ended) {
                    s.ended = true;
                    const dot = L.circleMarker([step.to[i][1], step.to[i][0]], {
                        pane: 'demo', radius: 5, color: '#fff', weight: 1.4, fillColor: color, fillOpacity: 1
                    }).addTo(layer);
                    own(a, dot);
                    if (theme.arrowMode === 'raid' || step.sym === 'flame') {
                        own(a, markerAt([step.to[i][1], step.to[i][0]], 'km-demo-point s-flame', `<i style="--c:${color}"></i>`));
                    }
                }
            });
        };
        return a;
    }

    function esc(text) {
        return String(text ?? '').replace(/[&<>"']/g, ch => ({
            '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
        }[ch]));
    }

    function endpoints(step) {
        const a = [step.from[1], step.from[0]];
        const b = [step.to[1], step.to[0]];
        return [a, b];
    }

    function arrowPts(step) {
        const way = endpoints(step);
        if (step.via) step.via.forEach(v => way.splice(way.length - 1, 0, [v[1], v[0]]));
        return way.length > 2 ? chainPath(way, step.curve || 0.12) : bendPath(way[0], way[1], step.curve);
    }

    function byMode(mode, step, pts) {
        switch (mode) {
            case 'march': return makeMarch(step, pts);
            case 'raid': return makeRaid(step, pts);
            case 'dart': return makeDart(step, pts);
            case 'twin': return makeTwin(step, pts);
            case 'flow': return makeFlow(step, pts);
            case 'foot': return makeFoot(step, pts);
            case 'thin': return makeThin(step, pts);
            default: return makeGrow(step, pts, { weight: 4.2 * (theme.headScale || 1), dash: step.dash, dashStr: '8 6', headClass: 'km-arrow-sweep' });
        }
    }

    function spawn(step) {
        switch (step.kind) {
            case 'march': return makeMarch(step, arrowPts(step));
            case 'foot': {
                // step.path 是给定的稀疏折点，要逐段弯曲；arrowPts 已经是采样好的密集曲线，不能再弯一次
                const way = step.path ? step.path.map(([lon, lat]) => [lat, lon]) : null;
                const pts = way && way.length > 2
                    ? chainPath(way, step.curve || 0.12)
                    : (way && way.length === 2 ? bendPath(way[0], way[1], step.curve) : arrowPts(step));
                return makeFoot(step, pts);
            }
            case 'flow': return makeFlow(step, arrowPts(step));
            case 'front': return makeFront(step, bendPath([step.from[1], step.from[0]], [step.to[1], step.to[0]], step.curve || 0.06));
            case 'ink': return makeInk(step);
            case 'arrow': {
                const pts = arrowPts(step);
                return byMode(step.mode || theme.arrowMode || 'sweep', step, pts);
            }
            case 'route': {
                const path = resolveRoute(step.ref);
                if (!path || path.length < 2) return null;
                if (theme.arrowMode === 'foot') return makeFoot({ ...step, gait: step.gait || 'walk', steps: 18 }, path);
                if (theme.arrowMode === 'flow') return makeFlow({ ...step, count: 4 }, path);
                return makeGrow(step, path, { dash: true, weight: 3, dashStr: '9 6' });
            }
            case 'point': return makePoint(step);
            case 'clash': return makeClash(step);
            case 'ripple': return makeRipple(step);
            case 'region': return makeRegion(step);
            default: return null;
        }
    }

    // 每一步给自己留一段生长时间，太挤时按到下一步的间隔收敛
    function planWindow(steps) {
        return steps.map((s, i) => {
            const gap = i + 1 < steps.length ? steps[i + 1].t - s.t : 1 - s.t;
            return { ...s, window: Math.min(KIND_WINDOW, Math.max(0.03, gap * 0.85)) };
        });
    }

    function removeOne(a) {
        a?.drop?.();
        (a?.layers || []).forEach(l => layer?.removeLayer(l));
    }

    function resetActors() {
        for (const a of actors) removeOne(a);
        actors = [];
    }

    function findActor(step) { return actors.find(a => a.step === step); }

    // 字幕节拍表：朗读开的时候画面走到下一句就该停住等上一句念完
    function captionBeats(steps) {
        return steps.filter(s => s.cap).map(s => s.t);
    }

    function holdLine(from) {
        const next = (scene.caps || []).find(t => t > from + 0.001);
        return next === undefined ? 1 : next;
    }

    function paint() {
        let lastCap = scene.intro || '';

        for (const s of scene.steps) {
            const live = findActor(s);
            if (progress < s.t) {
                if (live) { removeOne(live); actors = actors.filter(a => a !== live); }
                continue;
            }
            if (s.cap) lastCap = s.cap;
            if (s.kind === 'cap') continue;
            // 清场节点用于分阶段重演：越过它就把此前的画面全部撤掉
            if (s.kind === 'clear') { if (!live) { resetActors(); actors.push(actor(s)); } continue; }
            if (!live) {
                const made = spawn(s);
                if (!made) continue;
                made.step = s;
                actors.push(made);
                made.update(0);
            } else {
                live.update(clamp01((progress - s.t) / s.window));
            }
        }

        host.querySelector('.km-demo-cap').textContent = lastCap;
        host.querySelector('.km-demo-track').value = Math.round(progress * 1000);

        // 只在播放中补念：暂停时拖进度条不该连着打一串朗读请求
        if (lastCap !== spoken) {
            spoken = lastCap;
            if (voiceOn && running && !scrubbing) speakLine(lastCap);
            else cancelSpeech();
        }
    }

    function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
    function tick() {
        if (!running || !scene) return;
        const span = Math.max(2000, (scene.dur || 18) * 1000);
        const now = performance.now();
        let delta = (now - clock) / span * speed;
        clock = now;
        // 上一句还没念完就把画面按在下一句字幕"之前"——停在边界上会把那句字幕直接切进来，
        // 等于没等，所以留一点余量，等朗读结束再由下一帧跨过去。
        // 已经拖过这个边界时不能再往回夹，否则进度条会倒着走。
        if (voiceOn && speaking) {
            const hold = Math.max(0, holdLine(spokenAt) - 0.0005);
            if (progress >= hold) { paint(); return; }
            progress = Math.min(progress + delta, hold);
            beat++;
            paint();
            if (progress >= 1) finish();
            return;
        }
        progress += delta;
        beat++;
        if (progress >= 1) {
            progress = 1;
            paint();
            finish();
            return;
        }
        paint();
    }

    function finish() {
        running = false;
        clearInterval(timer);
        host.querySelector('.km-demo-play').textContent = '↻';
        host.classList.add('done');
    }

    function toggle() {
        if (host.classList.contains('done')) { replay(); return; }
        running ? pause() : resume();
    }

    function pause() {
        running = false;
        clearInterval(timer);
        cancelSpeech();
        host.querySelector('.km-demo-play').textContent = '▶';
    }

    function resume() {
        if (progress >= 1) progress = 0;
        running = true;
        clock = performance.now();
        host.querySelector('.km-demo-play').textContent = '❚❚';
        // 暂停时掐掉了这句，继续播放就从头再念一遍，不然用户会少听一句
        if (voiceOn && spoken && !speaking) speakLine(spoken);
        timer = setInterval(tick, 40);
    }

    function replay() {
        host.classList.remove('done');
        resetActors();
        cancelSpeech();
        spoken = null;
        warmed.clear();
        progress = 0;
        frameBounds();
        resume();
    }

    function frameBounds() {
        if (!scene.bounds) return;
        map.fitBounds(scene.bounds, { padding: [48, 48], animate: { duration: 0.6 } });
    }

    function fillSides() {
        const box = host.querySelector('.km-demo-sides');
        box.innerHTML = Object.entries(scene.sides || {}).map(([name, color]) =>
            `<span><i style="background:${color}"></i>${esc(name)}</span>`).join('');
    }

    function fillChrome() {
        host.className = `km-demo s-${theme.key}`;
        host.style.setProperty('--accent', theme.accent);
        host.querySelector('.km-demo-title').textContent = scene.title || '动画演示';
        const tag = host.querySelector('.km-demo-tag');
        tag.textContent = scene.tag || theme.tag || '';
        tag.title = scene.note || theme.note || '';
        setVoiceButton();
    }

    // scene: { title, dur, sides, steps, bounds?, style?, tag? }，steps 里的 t 必须升序
    function play(next) {
        if (!next || !next.steps || !next.steps.length) return false;
        ensurePane();
        ensureHost();
        if (layer) { map.removeLayer(layer); }
        layer = L.layerGroup().addTo(map);
        scene = { ...next, steps: planWindow(next.steps) };
        scene.caps = captionBeats(scene.steps);
        theme = themeOf(scene);
        cancelSpeech();
        spoken = null;
        warmers.clear();
        warmed.clear();
        if (scene.bbox) scene.bounds = scene.bbox;

        if (!scene.bounds) {
            const pts = [];
            const push = (lat, lon) => {
                if (Number.isFinite(lat) && Number.isFinite(lon)) pts.push([lat, lon]);
            };
            for (const s of scene.steps) {
                push(s.lat, s.lon);
                if (s.from) push(s.from[1], s.from[0]);
                if (s.via) s.via.forEach(p => push(p[1], p[0]));
                if (s.path) s.path.forEach(p => push(p[0], p[1]));
                // arrow 的 to 是一对坐标，ripple 的 to 是坐标数组，形状不同要分开处理
                if (s.to && Array.isArray(s.to[0])) s.to.forEach(p => push(p[1], p[0]));
                else if (s.to) push(s.to[1], s.to[0]);
                if (s.rings) s.rings.forEach(ring => ring.forEach(p => push(p[1], p[0])));
            }
            if (pts.length) scene.bounds = L.latLngBounds(pts.map(p => L.latLng(p[0], p[1]))).pad(0.22);
        }

        resetActors();
        progress = 0;
        beat = 0;
        root.classList.add('km-demo-active');
        fillChrome();
        host.querySelector('.km-demo-speed').textContent = `${speed}×`;
        fillSides();
        frameBounds();
        // 先画一帧：后台标签页里 rAF 不触发，否则开场字幕与起点都是空的
        paint();
        resume();
        return true;
    }

    function stop() {
        running = false;
        clearInterval(timer);
        clearTimeout(scrubSettle);
        scrubbing = false;
        cancelSpeech();
        warmers.forEach(el => { el.pause(); el.removeAttribute('src'); });
        warmers.clear();
        if (layer) { map.removeLayer(layer); layer = null; }
        actors = [];
        scene = null;
        root.classList.remove('km-demo-active');
        if (host) host.remove();
        host = null;
    }

    function destroy() {
        stop();
        document.removeEventListener('keydown', onKey);
    }

    return { play, stop, isRunning: () => running, destroy };
}
