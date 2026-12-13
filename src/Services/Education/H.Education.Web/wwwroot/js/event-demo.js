// 知识地图的动画演示播放器：把 demos.json 里的原语序列回放成行军箭头、区域扩张、
// 起义扩散与交战闪光，字幕与进度条整块由 JS 拥有，避免每帧走 Blazor 互操作。

const KIND_WINDOW = 0.14;

export function createDemoPlayer(L, map, root, resolveRoute, onStop) {
    let paneReady = false;
    let host = null;
    let layer = null;
    let actors = [];
    let scene = null;
    let timer = 0;
    let clock = 0;
    let progress = 0;
    let running = false;
    let speed = 1;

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
            + '<span class="km-demo-title"></span>'
            + '<span class="km-demo-sides"></span>'
            + '<button type="button" class="km-demo-x" title="退出演示">✕</button>'
            + '</div>'
            + '<div class="km-demo-cap"></div>'
            + '<div class="km-demo-foot">'
            + '<button type="button" class="km-demo-btn km-demo-play" title="播放/暂停">❚❚</button>'
            + '<button type="button" class="km-demo-btn km-demo-replay" title="重播">↻</button>'
            + '<input type="range" class="km-demo-track" min="0" max="1000" value="0" aria-label="演示进度" />'
            + '<button type="button" class="km-demo-btn km-demo-speed" title="播放速度">1×</button>'
            + '</div>';
        root.appendChild(host);
        host.querySelector('.km-demo-x').addEventListener('click', stop);
        host.querySelector('.km-demo-play').addEventListener('click', toggle);
        host.querySelector('.km-demo-replay').addEventListener('click', replay);
        host.querySelector('.km-demo-speed').addEventListener('click', cycleSpeed);
        host.querySelector('.km-demo-track').addEventListener('input', onScrub);
        document.addEventListener('keydown', onKey);
        return host;
    }

    function onKey(e) {
        if (e.key === 'Escape' && running) stop();
    }

    function cycleSpeed() {
        speed = speed === 1 ? 2 : speed === 2 ? 0.5 : 1;
        host.querySelector('.km-demo-speed').textContent = `${speed}×`;
        clock = performance.now();
    }

    function onScrub(e) {
        progress = Number(e.target.value) / 1000;
        resetActors();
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

    // 屏幕正北为 0 度，经度差按纬度收缩后才能对上真实方位
    function bearing(a, b) {
        const dLon = (b[1] - a[1]) * Math.cos(((a[0] + b[0]) / 2) * Math.PI / 180);
        return Math.atan2(dLon, b[0] - a[0]) * 180 / Math.PI;
    }

    function alongPath(pts, k) {
        const count = Math.max(2, Math.round(pts.length * k));
        return pts.slice(0, count);
    }

    function sideColor(name) {
        return (scene && scene.sides && scene.sides[name]) || '#b03a2e';
    }
    function makeGrow(step, pts, opts) {
        const color = sideColor(step.side);
        const line = L.polyline([], {
            pane: 'demo', color, weight: opts.weight || 3.4, opacity: 0.95,
            dashArray: opts.dash ? '7 6' : null, lineCap: 'round'
        }).addTo(layer);
        const head = L.marker(pts[0], {
            pane: 'demo', interactive: false,
            icon: L.divIcon({ className: 'km-demo-arrow', html: `<i style="border-bottom-color:${color}"></i>`, iconSize: [0, 0] })
        }).addTo(layer);
        return {
            kind: 'grow', pts, step, line, head, done: false,
            update(k) {
                const part = alongPath(this.pts, k);
                this.line.setLatLngs(part);
                const tip = part[part.length - 1];
                const prev = part[Math.max(0, part.length - 3)];
                this.head.setLatLng(tip);
                this.head.getElement()?.firstElementChild
                    ?.style.setProperty('--rot', `${bearing(prev, tip)}deg`);
                if (k >= 1 && !this.done) {
                    this.done = true;
                    if (step.label) this.tip = labelAt(tip, step.label, color);
                }
            }
        };
    }

    function labelAt(latlng, text, color) {
        return L.marker(latlng, {
            pane: 'demo', interactive: false,
            icon: L.divIcon({
                className: 'km-demo-label', html: `<span style="border-color:${color}">${esc(text)}</span>`,
                iconSize: [0, 0]
            })
        }).addTo(layer);
    }

    function makePoint(step) {
        const color = sideColor(step.side);
        const sym = step.sym || 'dot';
        const marker = L.marker([step.lat, step.lon], {
            pane: 'demo', interactive: false,
            icon: L.divIcon({
                className: `km-demo-point s-${sym}`,
                html: `<i style="--c:${color}"></i>`,
                iconSize: [0, 0]
            })
        }).addTo(layer);
        if (step.label) labelAt([step.lat, step.lon], step.label, color);
        return { kind: 'pop', step, update: () => { } };
    }

    function makeClash(step) {
        const color = sideColor(step.side);
        const at = [step.lat, step.lon];
        const burst = L.marker(at, {
            pane: 'demo', interactive: false,
            icon: L.divIcon({ className: 'km-demo-clash', html: `<i style="--c:${color}"></i>`, iconSize: [0, 0] })
        }).addTo(layer);
        const rings = [0, 1, 2].map(i => L.circle(at, {
            pane: 'demo', radius: 0, color, weight: 2, opacity: 0, fillOpacity: 0, interactive: false
        }).addTo(layer));
        if (step.label) labelAt(at, step.label, color);
        return {
            kind: 'clash', step, burst, rings,
            update(k) {
                rings.forEach((r, i) => {
                    const local = Math.min(1, Math.max(0, k * 1.6 - i * 0.22));
                    r.setRadius(local * (step.radius || 260000));
                    r.setStyle({ opacity: local < 1 ? 0.8 - local * 0.8 : 0 });
                });
            }
        };
    }

    function makeRegion(step) {
        const color = sideColor(step.side);
        const rings = (step.rings || []).map(ring => ring.map(([lon, lat]) => [lat, lon]));
        const poly = L.polygon(rings, {
            pane: 'demo', color, weight: 2, fillColor: color, fillOpacity: 0
        }).addTo(layer);
        const label = step.label && rings.length
            ? labelAt(poly.getBounds().getCenter(), step.label, color) : null;
        return {
            kind: 'region', step, poly,
            update(k) { poly.setStyle({ fillOpacity: k * (step.fill ?? 0.32) }); },
            drop() { if (label) layer.removeLayer(label); }
        };
    }
    // 起义/政变这类"一地首事、各地响应"，用同心圆扩散加射向各响应点的细线表现
    function makeRipple(step) {
        const color = sideColor(step.side);
        const at = [step.lat, step.lon];
        const rings = [0, 1, 2].map(() => L.circle(at, {
            pane: 'demo', radius: 0, color, weight: 1.8, opacity: 0, fillOpacity: 0, interactive: false
        }).addTo(layer));
        const seed = L.marker(at, {
            pane: 'demo', interactive: false,
            icon: L.divIcon({ className: 'km-demo-point s-star', html: `<i style="--c:${color}"></i>`, iconSize: [0, 0] })
        }).addTo(layer);
        if (step.label) labelAt(at, step.label, color);
        const spokes = (step.to || []).map(target => L.polyline(
            bendPath(at, [target[1], target[0]], 0.1, 18),
            { pane: 'demo', color, weight: 2, opacity: 0, dashArray: '5 5' }).addTo(layer));
        return {
            kind: 'ripple', step, rings, seed, spokes,
            update(k) {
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
                        L.circleMarker([step.to[i][1], step.to[i][0]], {
                            pane: 'demo', radius: 5, color: '#fff', weight: 1.4, fillColor: color, fillOpacity: 1
                        }).addTo(layer);
                    }
                });
            }
        };
    }

    function esc(text) {
        return String(text ?? '').replace(/[&<>"']/g, ch => ({
            '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
        }[ch]));
    }

    function spawn(step) {
        switch (step.kind) {
            case 'arrow': {
                const pts = bendPath([step.from[1], step.from[0]], [step.to[1], step.to[0]], step.curve);
                return makeGrow(step, pts, { dash: step.dash, weight: step.weight });
            }
            case 'route': {
                const path = resolveRoute(step.ref);
                if (!path) return null;
                return makeGrow(step, path, { dash: true, weight: 3 });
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

    function resetActors() {
        for (const a of actors) {
            if (a.drop) a.drop();
            if (a.line) layer.removeLayer(a.line);
            if (a.head) layer.removeLayer(a.head);
            if (a.tip) layer.removeLayer(a.tip);
            if (a.burst) layer.removeLayer(a.burst);
            if (a.seed) layer.removeLayer(a.seed);
            if (a.poly) layer.removeLayer(a.poly);
            if (a.rings) a.rings.forEach(r => layer.removeLayer(r));
            if (a.spokes) a.spokes.forEach(s => layer.removeLayer(s));
        }
        actors = [];
    }

    function caption(step) {
        if (!step) return '';
        return step.cap || (step.label ? `${step.label}` : '');
    }

    function findActor(step) { return actors.find(a => a.step === step); }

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
            if (s.kind === 'clear') { if (!live) { resetActors(); actors.push({ step: s }); } continue; }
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
    }

    function removeOne(a) {
        if (a.drop) a.drop();
        if (a.line) layer.removeLayer(a.line);
        if (a.head) layer.removeLayer(a.head);
        if (a.tip) layer.removeLayer(a.tip);
        if (a.burst) layer.removeLayer(a.burst);
        if (a.seed) layer.removeLayer(a.seed);
        if (a.poly) layer.removeLayer(a.poly);
        if (a.rings) a.rings.forEach(r => layer.removeLayer(r));
        if (a.spokes) a.spokes.forEach(s => layer.removeLayer(s));
    }

    function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
    function tick() {
        if (!running || !scene) return;
        const span = Math.max(2000, (scene.dur || 18) * 1000);
        const now = performance.now();
        progress += (now - clock) / span * speed;
        clock = now;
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
        host.querySelector('.km-demo-play').textContent = '▶';
    }

    function resume() {
        if (progress >= 1) progress = 0;
        running = true;
        clock = performance.now();
        host.querySelector('.km-demo-play').textContent = '❚❚';
        timer = setInterval(tick, 40);
    }

    function replay() {
        host.classList.remove('done');
        resetActors();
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

    // scene: { title, dur, sides, steps, bounds? }，steps 里的 t 必须升序
    function play(next) {
        if (!next || !next.steps || !next.steps.length) return false;
        ensurePane();
        ensureHost();
        if (layer) { map.removeLayer(layer); }
        layer = L.layerGroup().addTo(map);
        scene = { ...next, steps: planWindow(next.steps) };
        if (scene.bbox) scene.bounds = scene.bbox;

        if (!scene.bounds) {
            const pts = [];
            const push = (lat, lon) => {
                if (Number.isFinite(lat) && Number.isFinite(lon)) pts.push([lat, lon]);
            };
            for (const s of scene.steps) {
                push(s.lat, s.lon);
                if (s.from) push(s.from[1], s.from[0]);
                // arrow 的 to 是一对坐标，ripple 的 to 是坐标数组，形状不同要分开处理
                if (s.to && Array.isArray(s.to[0])) s.to.forEach(p => push(p[1], p[0]));
                else if (s.to) push(s.to[1], s.to[0]);
                if (s.rings) s.rings.forEach(ring => ring.forEach(p => push(p[1], p[0])));
            }
            if (pts.length) scene.bounds = L.latLngBounds(pts.map(p => L.latLng(p[0], p[1]))).pad(0.22);
        }

        resetActors();
        progress = 0;
        root.classList.add('km-demo-active');
        host.classList.remove('done');
        host.querySelector('.km-demo-title').textContent = scene.title || '动画演示';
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
