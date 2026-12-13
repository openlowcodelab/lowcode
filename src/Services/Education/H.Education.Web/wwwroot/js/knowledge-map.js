// 知识地图：Leaflet 负责绘制，图层开关、子类筛选与时间轴由 Blazor 页面驱动。
// 点状图层按起止年份过滤（诗词取创作年后、名人取在世年间），事件取本时期内截至当年的条目；
// 现代省份、现代地级市与地形不随年份变化，始终作为古今对照；地级市数据体积大，勾选时才加载。
// 动画演示交给 event-demo.js 的播放器，这里只负责把数据组装成 scene。
import { createDemoPlayer, TYPE_STYLE } from './event-demo.js';

const MODULE_URL = import.meta.url;

// 初始视野比现代中国大出一圈，历史疆域与古地名里超出今日国界的部分（和林、奴儿干、碎叶等）也看得见
const INITIAL_BOUNDS = [[8, 56], [60, 150]];
// 地形底图覆盖范围，拖出这个范围后地图留白
const TERRAIN_BOUNDS = [[-5, 25], [70, 180]];

const POINT_LAYERS = [
    { id: 'culture', pane: 'culture', color: '#165dff', radius: 6, labelZoom: 7, label: it => it.name },
    { id: 'poems', pane: 'poems', color: '#7b5cd6', radius: 5.5, labelZoom: 7, label: it => `${it.author}·${it.name}` },
    { id: 'figures', pane: 'figures', color: '#b0623a', radius: 6.5, labelZoom: 6, label: it => it.name },
    { id: 'economy', pane: 'economy', color: '#12a150', radius: 5.5, labelZoom: 7, label: it => it.name }
];

let L = null;
let map = null;
let data = null;
let citiesData = null;
let citiesPromise = null;
let landLayer = null;
let terrainLayer = null;
let provincesLayer = null;
let provinceLabelLayer = null;
let citiesLayer = null;
let groups = null;
let player = null;
let catColors = {};
let refIndex = {};
let rootEl = null;
let hostRef = null;
let cssFullscreen = false;
let linkHandler = null;
let state = { year: 0, eraStart: 0, layers: new Set(), excluded: new Set() };
let lastSig = '';
let lastResult = null;

function assetUrl(relative) {
    return new URL(relative, MODULE_URL).href;
}

async function ensureLeaflet() {
    if (!L) {
        await import('./leaflet.js');
        L = window.L;
    }

    const href = assetUrl('../css/leaflet.css');
    if (document.querySelector(`link[href="${href}"]`)) return;

    await new Promise(resolve => {
        const link = document.createElement('link');
        link.rel = 'stylesheet';
        link.href = href;
        link.onload = resolve;
        link.onerror = resolve;
        document.head.appendChild(link);
    });
}

async function loadData() {
    const names = ['china-provinces.json', 'territories.json', 'places.json', 'geography.json',
        'culture.json', 'poems.json', 'figures.json', 'economy.json',
        'routes.json', 'capitals.json', 'eras.json', 'events.json', 'demos.json'];
    const parts = await Promise.all(names.map(async name => {
        try {
            const r = await fetch(assetUrl(`../data/${name}`));
            return r.ok ? await r.json() : null;
        } catch (err) {
            console.error(`图层数据加载失败：${name}`, err);
            return null;
        }
    }));

    const out = {};
    names.forEach((name, i) => { out[name.replace('.json', '')] = parts[i] || (name === 'geography' || name === 'eras' || name === 'demos' ? {} : []); });
    return out;
}

function ensureCities() {
    if (citiesData) return Promise.resolve();
    if (!citiesPromise) {
        citiesPromise = fetch(assetUrl('../data/china-cities.json'))
            .then(r => {
                if (!r.ok) throw new Error(`HTTP ${r.status}`);
                return r.json();
            })
            .then(json => { citiesData = json; })
            .catch(err => {
                citiesPromise = null;
                console.error('现代地级市数据加载失败', err);
            });
    }

    return citiesPromise;
}

function esc(text) {
    return String(text ?? '').replace(/[&<>"']/g, ch => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[ch]));
}

function yearText(year) {
    return (year < 0 ? `公元前${-year}` : `公元${year}`) + '年';
}

function shortYear(year) {
    if (year == null) return '?';
    return year < 0 ? `前${-year}` : `${year}`;
}

function spanText(start, end) {
    return `${yearText(start)} — ${yearText(end)}`;
}

// 诗词只有 year、名人只有 birth/death、其余用 start/end，统一成区间后所有点图层共用一套过滤
function beginOf(item) {
    return item.start ?? item.year ?? item.birth;
}

function endOf(item) {
    return item.end ?? (item.death != null ? item.death : 2026);
}

function colorOf(layerId, item) {
    return (catColors[layerId] || {})[item.category]
        || (POINT_LAYERS.find(p => p.id === layerId) || {}).color || '#165dff';
}

function metaHtml(text) {
    return `<div class="km-pop-meta">${text}</div>`;
}

function quoteHtml(lines) {
    return lines ? `<div class="km-pop-quote">${esc(lines)}</div>` : '';
}

function tagsHtml(items) {
    return items && items.length
        ? `<div class="km-pop-tags">${items.map(t => `<span>${esc(t)}</span>`).join('')}</div>`
        : '';
}

// 跨图层引用写成 chip，点击后定位到对方并弹出详情，让各图层连成一张网
function linksHtml(links) {
    if (!links || !links.length) return '';
    const chips = links.map(name => {
        const kind = refIndex[`figures:${name}`] ? 'figures'
            : refIndex[`events:${name}`] ? 'events'
                : refIndex[`poems:${name}`] ? 'poems'
                    : refIndex[`culture:${name}`] ? 'culture'
                        : refIndex[`economy:${name}`] ? 'economy' : null;
        return kind
            ? `<button type="button" class="km-pop-link" data-ref="${kind}:${esc(name)}">${esc(name)}</button>`
            : `<span class="km-pop-link plain">${esc(name)}</span>`;
    }).join('');
    return `<div class="km-pop-links">${chips}</div>`;
}

function demoBtnHtml(kind, key, label) {
    return `<button type="button" class="km-pop-demo" data-demo="${kind}:${esc(key)}">▶ ${esc(label)}</button>`;
}

function popupShell(title, meta, body, foot) {
    return `<div class="km-pop"><div class="km-pop-title">${esc(title)}</div>`
        + (meta ? metaHtml(meta) : '')
        + (body || '')
        + (foot || '')
        + `</div>`;
}

function popupForLayer(layerId, it) {
    const color = colorOf(layerId, it);
    const dot = `<i class="km-pop-dot" style="background:${color}"></i>`;
    const life = layerId === 'figures'
        ? `${shortYear(it.birth)}—${shortYear(it.death)} · ${esc(it.place)}`
        : `${esc(it.category)} · ${esc(it.place)} · ${esc(spanText(beginOf(it), endOf(it)))}`;

    if (layerId === 'poems') {
        const foot = linksHtml([it.author, ...(it.links || [])]) + demoBtnHtml('poems', it.name, '吟诵演示');
        return popupShell(it.name,
            `${dot}${esc(it.author)} · ${esc(it.dynasty)} · ${yearText(it.year)} · ${esc(it.place)}`,
            quoteHtml(it.lines) + `<div class="km-pop-desc">${esc(it.note)}</div>`, foot);
    }

    if (layerId === 'figures') {
        const hasTrail = it.trail && it.trail.length > 2;
        const foot = linksHtml([...(it.works || []), ...(it.links || [])])
            + (hasTrail ? demoBtnHtml('trail', it.name, '足迹演示') : '');
        return popupShell(it.name,
            `${dot}${esc(it.category)} · ${esc(it.role)} · ${esc(it.place)}`,
            `<div class="km-pop-desc">${esc(it.deeds)}</div>`, foot);
    }

    const demoKind = ['culture', 'economy'].includes(layerId)
        ? demoBtnHtml(layerId, it.name, guideDemoLabel(layerId, it)) : '';
    const foot = linksHtml(it.links || []) + demoKind;
    return popupShell(it.name,
        `${dot}${esc(it.category)} · ${esc(it.place)} · ${esc(life)}`,
        `<div class="km-pop-desc">${esc(it.desc)}</div>`, foot);
}

function drawGeography(counts) {
    const { year } = state;
    const geo = data.geography || { countries: [], peoples: [] };
    const peoples = (geo.peoples || []).filter(p => p.start <= year && year <= p.end);
    counts.geo = (geo.countries || []).length + peoples.length;
    if (!state.layers.has('geo')) return;

    for (const c of geo.countries || []) {
        L.marker([c.lat, c.lon], {
            icon: L.divIcon({ className: 'km-anchor', html: '', iconSize: [0, 0] }),
            interactive: false
        }).bindTooltip(esc(c.name), {
            permanent: true, direction: 'center', className: 'km-country-label'
        }).addTo(groups.geo);
    }

    for (const p of peoples) {
        L.marker([p.lat, p.lon], {
            icon: L.divIcon({ className: 'km-anchor', html: '', iconSize: [0, 0] })
        }).bindPopup(popupShell(p.name, spanText(p.start, p.end), `<div class="km-pop-desc">${esc(p.note)}</div>`))
            .bindTooltip(esc(p.name), {
                permanent: true, direction: 'center', className: 'km-people-label'
            })
            .addTo(groups.geo);
    }
}

// 疆域的环是按大势手写的稀疏点，相邻顶点常隔 3~6 度，直连出来像个多边形压在精细的现代省界旁边。
// 这里先 Chaikin 切一次角把硬拐点磨成缓弯，再反复取中点并沿法线偏移（分形位移），
// 长边就不再是一根直线，而是有山脉河流感的曲折；顶点位置基本保留，半岛与河西走廊还认得出来。
// 首层位移量取平均边长的比例并封顶，小诸侯国只抖出细纹，邻国之间也不至于互相咬穿。
// 结果只由「政权名 + 起始年 + 环序号」决定（战国的魏和三国的魏重名），拖时间轴与缩放重画时同一条边界不会跳形。
const RING_LEVELS = 3;
const RING_AMP = .17;
const RING_DECAY = .35;
const RING_MAX = .5;
const ringCache = new Map();

function hashText(text) {
    let h = 2166136261;
    for (const ch of String(text)) h = Math.imul(h ^ ch.codePointAt(0), 16777619);
    return h >>> 0;
}

function randFrom(seed) {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6D2B79F5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

function dist(a, b) {
    return Math.hypot(b[0] - a[0], b[1] - a[1]);
}

// Chaikin 切角：每条边取 25%/75% 两点，尖角变成缓弯而整体轮廓基本不缩
function roundCorners(pts) {
    const n = pts.length;
    const out = [];
    for (let i = 0; i < n; i++) {
        const a = pts[i], b = pts[(i + 1) % n];
        out.push([a[0] * .75 + b[0] * .25, a[1] * .75 + b[1] * .25]);
        out.push([a[0] * .25 + b[0] * .75, a[1] * .25 + b[1] * .75]);
    }
    return out;
}

function subdivide(pts, amp, rand) {
    const n = pts.length;
    const out = [];
    for (let i = 0; i < n; i++) {
        const a = pts[i], b = pts[(i + 1) % n];
        const dx = b[0] - a[0], dy = b[1] - a[1];
        const len = Math.hypot(dx, dy) || 1;
        const off = (rand() - .5) * 2 * amp;
        out.push(a);
        out.push([(a[0] + b[0]) / 2 + dy / len * off, (a[1] + b[1]) / 2 - dx / len * off]);
    }
    return out;
}

function softenRing(key, ring) {
    const cached = ringCache.get(key);
    if (cached) return cached;

    const pts = ring.slice();
    // 重合顶点会算出零长度边，法线一除就成 NaN
    for (let i = pts.length - 1; i > 0; i--) {
        if (dist(pts[i], pts[i - 1]) < 1e-4) pts.splice(i, 1);
    }
    if (pts.length > 1 && dist(pts[0], pts[pts.length - 1]) < 1e-4) pts.pop();

    let out = pts;
    if (pts.length >= 4) {
        let perim = 0;
        for (let i = 0; i < pts.length; i++) perim += dist(pts[i], pts[(i + 1) % pts.length]);
        const rand = randFrom(hashText(key));
        const amp = Math.min(RING_MAX, perim / pts.length * RING_AMP);
        out = roundCorners(pts);
        for (let level = 0; level < RING_LEVELS; level++) {
            out = subdivide(out, amp * Math.pow(RING_DECAY, level), rand);
        }
    }
    ringCache.set(key, out);
    return out;
}

function drawTerritories(counts, legend) {
    const { year } = state;
    const visible = (data.territories || []).filter(t => t.start <= year && year <= t.end);
    counts.territory = visible.length;
    if (!state.layers.has('territory')) return visible;

    for (const t of visible) {
        legend.push({ name: t.name, color: t.color });
        const rings = t.polygons.map((ring, i) => softenRing(`${t.name} ${t.start}#${i}`, ring.map(([lon, lat]) => [lat, lon])));
        const capital = t.capital
            ? `<div class="km-pop-capital">都城：${esc(t.capital.name)}</div>`
            : '';
        const cap = capitalEntry(t);
        const moves = capitalMoves(cap);
        const polygon = L.polygon(rings, {
            pane: 'territory', color: t.color, weight: 1.8, fillColor: t.color, fillOpacity: 0.42, smoothFactor: .5
        }).bindPopup(() => popupShell(t.name, spanText(t.start, t.end),
            `<div class="km-pop-desc">${esc(t.note)}</div>${capital}${moves}`
            + (cap ? demoBtnHtml('capitals', cap.polity, '迁都演示') : '')))
            .bindTooltip(esc(t.name), { permanent: true, direction: 'center', className: 'km-territory-label' })
            .on('mouseover', function () { this.setStyle({ weight: 3 }); })
            .on('mouseout', function () { this.setStyle({ weight: 1.8 }); })
            .addTo(groups.territory);

        polygon.bringToFront();

        if (t.capital) {
            L.marker([t.capital.lat, t.capital.lon], {
                icon: L.divIcon({
                    className: 'km-capital', html: '<span class="km-capital-dot"></span>',
                    iconSize: [13, 13], iconAnchor: [6.5, 6.5]
                })
            }).bindPopup(popupShell(t.capital.name, `${esc(t.name)}都城`, ''))
                .bindTooltip(esc(t.capital.name), { direction: 'bottom', offset: [0, 8], className: 'km-tip' })
                .addTo(groups.territory);
        }
    }

    return visible;
}

function sharesToken(a, b) {
    if (a.includes(b) || b.includes(a)) return true;
    for (let i = 0; i + 2 <= a.length; i++) {
        if (b.includes(a.slice(i, i + 2))) return true;
    }
    return false;
}

// 都城变迁数据按政权名单独存放，名字是"北宋南宋"这类合写，只能按包含关系对上疆域要素
function capitalEntry(territory) {
    return (data.capitals || []).find(c => c.moves && c.moves.length > 1
        && sharesToken(territory.name, c.polity)) || null;
}

function capitalMoves(entry) {
    if (!entry) return '';
    const rows = entry.moves.map(m => `<li><b>${esc(yearText(m.year))}</b>${esc(m.name)}<span>${esc(m.note || '')}</span></li>`).join('');
    return `<div class="km-pop-capital">都城变迁</div><ul class="km-pop-moves">${rows}</ul>`;
}

function drawCapitalArrows(counts) {
    if (!state.layers.has('territory')) return;
    const { year } = state;
    for (const c of data.capitals || []) {
        if (c.start > year || year > c.end || !c.moves || c.moves.length < 2) continue;
        for (let i = 1; i < c.moves.length; i++) {
            const a = c.moves[i - 1];
            const b = c.moves[i];
            if (b.year > year) continue;
            const pts = bend([[a.lat, a.lon], [b.lat, b.lon]], 0.18);
            L.polyline(pts, { pane: 'routes', color: '#8b5a2b', weight: 1.6, opacity: .8, dashArray: '5 5', interactive: false }).addTo(groups.routes);
            L.marker(b, {
                pane: 'routes', interactive: false,
                icon: L.divIcon({ className: 'km-move-flag', html: '<i></i>', iconSize: [0, 0] })
            }).addTo(groups.routes);
            counts.capitals++;
        }
    }
}

function bend(pts, k) {
    if (pts.length === 2) {
        const [a, b] = pts;
        const out = [];
        for (let i = 0; i <= 16; i++) {
            const u = i / 16;
            const v = 1 - u;
            const cLat = (a[0] + b[0]) / 2 - (b[1] - a[1]) * k;
            const cLon = (a[1] + b[1]) / 2 + (b[0] - a[0]) * k;
            out.push([v * v * a[0] + 2 * v * u * cLat + u * u * b[0], v * v * a[1] + 2 * v * u * cLon + u * u * b[1]]);
        }
        return out;
    }
    return pts;
}

function addGraticule() {
    const lines = [];
    const [south, west] = TERRAIN_BOUNDS[0];
    const [north, east] = TERRAIN_BOUNDS[1];
    for (let lon = 30; lon <= 170; lon += 10) lines.push([[south, lon], [north, lon]]);
    for (let lat = 0; lat <= 70; lat += 10) lines.push([[lat, west], [lat, east]]);
    L.polyline(lines, { pane: 'base', color: '#d8d2c6', weight: 1, dashArray: '2 6', interactive: false }).addTo(map);
}

function namedCount(collection) {
    return collection.features.filter(f => f.properties.name).length;
}

// 现代中国陆地作为底色，历史疆域叠在其上，读图时始终有今日版图作参照
function buildLandLayer() {
    return L.geoJSON(data['china-provinces'], {
        pane: 'land',
        interactive: false,
        style: feature => feature.properties.name
            ? { stroke: false, fillColor: '#f1ebdf', fillOpacity: 1 }
            // 无名要素是南海诸岛归属范围线
            : { color: '#b9c4cf', weight: 1.2, dashArray: '4 4', fillOpacity: 0 }
    });
}

// 地形是带透明通道的山体阴影图，叠在陆地底色之上，只压暗山体、不改变海陆配色
function buildTerrainLayer() {
    return L.imageOverlay(assetUrl('../data/terrain.webp'), TERRAIN_BOUNDS, {
        pane: 'terrain',
        interactive: false
    });
}

function buildProvinceLayer() {
    const provinces = data['china-provinces'];
    const provinceStyle = feature => feature.properties.name
        ? { pane: 'base', color: '#a9b3bd', weight: 1, fillColor: '#ffffff', fillOpacity: 0 }
        : { pane: 'base', color: '#a9b3bd', weight: 1.2, dashArray: '4 4', fillOpacity: 0 };

    const polygons = L.geoJSON(provinces, {
        style: provinceStyle,
        onEachFeature: (feature, layer) => {
            const name = feature.properties.name;
            if (name) layer.bindPopup(popupShell(name, '现代省份', ''));
        }
    });

    const labels = provinces.features
        .filter(f => f.properties.name && f.properties.label)
        .map(f => L.marker([f.properties.label[1], f.properties.label[0]], {
            icon: L.divIcon({ className: 'km-anchor', html: '', iconSize: [0, 0] }),
            interactive: false
        }).bindTooltip(esc(f.properties.name), {
            permanent: true, direction: 'center', className: 'km-province-label'
        }));

    return { polygons, labels: L.layerGroup(labels) };
}

function buildCityLayer() {
    return L.geoJSON(citiesData, {
        pane: 'base',
        style: { color: '#9fb0bd', weight: 0.8, dashArray: '3 3', fillColor: '#ffffff', fillOpacity: 0 },
        onEachFeature: (feature, layer) => {
            const name = feature.properties.name;
            if (!name) return;
            layer.bindTooltip(esc(name), { direction: 'center', className: 'km-tip' })
                .bindPopup(popupShell(name, '现代地级市', ''));
        }
    });
}


function filtered(list, layerId) {
    const { year } = state;
    const skip = state.excluded;
    return (list || []).filter(it => {
        const start = beginOf(it);
        if (start == null || start > year || endOf(it) < year) return false;
        return !skip.has(`${layerId}:${it.category}`);
    });
}

function visiblePlaces(territories) {
    const { year } = state;
    const capitals = territories.map(t => t.capital?.name).filter(Boolean);
    const candidates = (data.places || [])
        .filter(p => p.start <= year && year <= p.end)
        // 都城优先，其次存在时间早的先占位，保证被去重掉的是次要条目
        .sort((a, b) => (a.kind === '都城' ? 0 : 1) - (b.kind === '都城' ? 0 : 1) || a.start - b.start);

    const names = new Set();
    const cells = new Set();
    const result = [];

    for (const p of candidates) {
        // 已有都城标记的地方不再重复标古地名
        if (capitals.some(name => name.includes(p.name) || p.name.includes(name))) continue;

        // 同一座城的不同古称（长安/大兴城、建康/应天府/江宁等）只保留一个
        const cell = `${Math.round(p.lon * 10)}:${Math.round(p.lat * 10)}`;
        if (names.has(p.name) || cells.has(cell)) continue;

        names.add(p.name);
        cells.add(cell);
        result.push(p);
    }

    return result;
}

function drawPlaces(territories, counts) {
    const places = visiblePlaces(territories);
    counts.places = places.length;
    if (!state.layers.has('territory')) return;

    const zoom = map.getZoom();
    for (const p of places) {
        const isCapital = p.kind === '都城';
        // 全景下只给都城、重镇、关隘挂常显标签，其余放大后或悬停才显示，避免文字糊成一片
        const alwaysLabel = zoom >= 6 || isCapital || p.kind === '重镇' || p.kind === '关隘';
        const marker = L.marker([p.lat, p.lon], {
            icon: L.divIcon({
                className: isCapital ? 'km-place capital' : 'km-place',
                html: '<span class="km-place-dot"></span>',
                iconSize: [9, 9], iconAnchor: [4.5, 4.5]
            })
        }).bindPopup(() => popupShell(p.name,
            `${esc(p.kind)} · ${esc(p.modern)} · ${esc(spanText(p.start, p.end))}`,
            `<div class="km-pop-desc">${esc(p.desc)}</div>`));

        marker.bindTooltip(esc(p.name), alwaysLabel
            ? {
                permanent: true, direction: 'right', offset: [6, 0],
                className: isCapital ? 'km-place-label capital' : 'km-place-label'
            }
            : { direction: 'top', className: 'km-tip' });

        marker.addTo(groups.territory);
    }
}

// 文化/诗词/名人/经济四个点图层结构一致，共用一套画法，差别只在配色与弹窗
function drawPoints(def, items, counts) {
    counts[def.id] = items.length;
    if (!state.layers.has(def.id)) return;

    const group = groups[def.id];
    const zoom = map.getZoom();
    for (const it of items) {
        const color = colorOf(def.id, it);
        const marker = L.circleMarker([it.lat, it.lon], {
            pane: def.pane, radius: def.radius, color: '#fff', weight: 1.4, fillColor: color, fillOpacity: 0.94
        }).bindPopup(() => popupForLayer(def.id, it));

        marker.bindTooltip(esc(def.label(it)), zoom >= def.labelZoom
            ? { permanent: true, direction: 'right', offset: [7, 0], className: `km-dot-label km-dot-${def.id}` }
            : { direction: 'top', className: 'km-tip' });

        marker.addTo(group);
        refIndex[`${def.id}:${it.name}`] = marker;
    }
}

function routePath(route) {
    const stops = (route.stops || []).map(s => [s.lat, s.lon]);
    if (stops.length < 2) return [];
    const out = [];
    for (let i = 1; i < stops.length; i++) {
        const seg = bend([stops[i - 1], stops[i]], 0.12);
        out.push(...(i === 1 ? seg : seg.slice(1)));
    }
    return out;
}

function drawRoutes(counts) {
    const { year } = state;
    const visible = (data.routes || []).filter(r => r.start <= year && year <= r.end);
    counts.routes = visible.length;
    if (!state.layers.has('routes')) return;

    for (const r of visible) {
        const pts = routePath(r);
        if (pts.length < 2) continue;
        const color = r.color || (catColors.routes || {})[r.category] || '#c9a24a';
        const line = L.polyline(pts, {
            pane: 'routes', color, weight: 2.6, opacity: 0.9, dashArray: r.category === '其他' ? null : '9 6'
        }).bindPopup(() => popupShell(r.name,
            `${esc(r.category)} · ${esc(spanText(r.start, r.end))}`,
            `<div class="km-pop-desc">${esc(r.desc)}</div>`
            + `<ol class="km-pop-stops">${(r.stops || []).map(s => `<li><b>${esc(yearText(s.year))}</b>${esc(s.label)}<span>${esc(s.note || '')}</span></li>`).join('')}</ol>`,
            demoBtnHtml('route', r.name, '路线演示')))
            .addTo(groups.routes);

        const mid = pts[Math.floor(pts.length / 2)];
        L.marker(mid, {
            pane: 'routes', interactive: false,
            icon: L.divIcon({ className: 'km-route-label', html: `<span style="color:${color}">${esc(r.name)}</span>`, iconSize: [0, 0] })
        }).addTo(groups.routes);
        refIndex[`routes:${r.name}`] = line;
    }
}

function drawEvents(counts) {
    const { year, eraStart } = state;
    const demos = data.demos || {};
    const visible = (data.events || [])
        .filter(e => e.year >= eraStart && e.year <= year)
        .sort((a, b) => b.year - a.year);
    counts.events = visible.length;
    if (!state.layers.has('events')) return;

    for (const e of visible) {
        const hasDemo = !!demos[e.name];
        // 事件点按类型换形状，战争带刀、起义带火、建国带星，与动画基调对上
        const styleKey = TYPE_STYLE[e.type] || 'other';
        const marker = L.marker([e.lat, e.lon], {
            icon: L.divIcon({
                className: `km-event ev-${styleKey}`,
                html: `<span class="km-event-dot"></span><b class="km-event-sym"></b>`,
                iconSize: [15, 15], iconAnchor: [7.5, 7.5]
            })
        }).bindPopup(() => popupShell(e.name,
            `${esc(yearText(e.year))} · ${esc(e.type || '事件')} · ${esc(e.place)}`,
            `<div class="km-pop-desc">${esc(e.desc)}</div>`,
            hasDemo ? demoBtnHtml('event', e.name, '动画演示') : ''))
            .bindTooltip(`${esc(e.name)}${e.type ? ` · ${esc(e.type)}` : ''}`, { direction: 'top', className: 'km-tip' })
            .addTo(groups.events);

        refIndex[`events:${e.name}`] = marker;
    }
}

// 战争/建国类动画最后那道推进线就是决胜一击，给它补上插旗；其余线不插，免得满屏旗子
function decisiveBanner(steps, style) {
    if (style !== 'war' && style !== 'state') return steps;
    let last = -1;
    for (let i = steps.length - 1; i >= 0; i--) {
        if (steps[i].kind === 'arrow' || steps[i].kind === 'march') { last = i; break; }
    }
    if (last < 0) return steps;
    return steps.map((s, i) => (s.kind === 'arrow' || s.kind === 'march')
        ? { ...s, banner: i === last ? s.banner !== false : s.banner === true }
        : s);
}

function sceneForEvent(name) {
    const demo = (data.demos || {})[name];
    if (!demo) return null;
    const ev = (data.events || []).find(e => e.name === name);
    const style = demo.style || (ev && TYPE_STYLE[ev.type]);
    return {
        title: name, dur: demo.dur, sides: demo.sides, steps: decisiveBanner(demo.steps, style),
        intro: ev ? ev.desc : '', tag: demo.tag || (ev && ev.type), style
    };
}

// 长途跋涉的走法不一样：跨海用船、北上用马、搬家用车，其余步行
function gaitFor(lon1, lat1, lon2, lat2, hint) {
    if (hint) return hint;
    const dLat = Math.abs(lat2 - lat1);
    const dLon = Math.abs(lon2 - lon1);
    if (dLat > 6 || dLon > 18) return 'horse';
    return 'walk';
}

// 人物足迹：不再画成一根根箭头，而是一步一个脚印，人骑在推进端
function sceneForTrail(name) {
    const f = (data.figures || []).find(it => it.name === name);
    if (!f || !f.trail || f.trail.length < 3) return null;
    const steps = [{ t: 0, kind: 'cap', cap: `${f.name} · ${f.role}` }];
    const span = f.trail.length;
    const sea = (f.category === '探索' && /海|洋|港|岛/.test(f.trail.map(p => p.label || '').join('')));
    f.trail.forEach((p, i) => {
        const t = Math.min(0.93, 0.05 + i * (0.84 / span));
        steps.push({ t, kind: 'point', lon: p.lon, lat: p.lat, label: p.label, side: '足迹', sym: i === 0 ? 'star' : 'city', cap: `${yearText(p.year)} ${p.label}${p.note ? ` · ${p.note}` : ''}` });
        if (i > 0) {
            const q = f.trail[i - 1];
            steps.push({
                t: Math.min(0.95, t + 0.01), kind: 'foot',
                from: [q.lon, q.lat], to: [p.lon, p.lat], side: '足迹',
                gait: sea ? 'ship' : gaitFor(q.lon, q.lat, p.lon, p.lat),
                steps: 10, curve: 0.14
            });
        }
    });
    steps.push({ t: 0.99, kind: 'cap', cap: `${f.deeds}` });
    return { title: `${f.name}的足迹`, dur: 14 + span * 1.6, sides: { 足迹: '#8b5a2b' }, steps, tag: '足迹', style: 'trail' };
}

function sceneForCapitals(polity) {
    const hit = (data.capitals || []).find(c => c.polity === polity);
    if (!hit || !hit.moves || hit.moves.length < 2) return null;
    const steps = [{ t: 0, kind: 'cap', cap: `${hit.polity}的都城一路搬过 ${hit.moves.length - 1} 次` }];
    hit.moves.forEach((m, i) => {
        const t = Math.min(0.9, 0.06 + i * (0.78 / hit.moves.length));
        steps.push({ t, kind: 'point', lon: m.lon, lat: m.lat, label: m.name, side: '都', sym: 'star', cap: `${yearText(m.year)} ${m.name} · ${m.note || ''}` });
        if (i > 0) {
            const q = hit.moves[i - 1];
            // 迁都是拖家带口搬家，用车马双辙而不是行军箭头
            steps.push({ t: Math.min(0.94, t + 0.01), kind: 'foot', from: [q.lon, q.lat], to: [m.lon, m.lat], side: '迁', gait: 'cart', steps: 12, curve: 0.18 });
        }
    });
    return { title: `${hit.polity}迁都`, dur: 10 + hit.moves.length * 2.4, sides: { 都: '#b03a2e', 迁: '#8b5a2b' }, steps, tag: '迁都', style: 'travel' };
}

function sceneForRoute(name) {
    const r = (data.routes || []).find(x => x.name === name);
    if (!r || !r.stops || r.stops.length < 2) return null;
    const sea = r.category === '海上丝路' || r.category === '东渡出海';
    const steps = [{ t: 0, kind: 'cap', cap: r.desc }];
    r.stops.forEach((s, i) => {
        const t = Math.min(0.9, 0.04 + i * (0.86 / r.stops.length));
        steps.push({ t, kind: 'point', lon: s.lon, lat: s.lat, label: s.label, side: '线', sym: i === 0 ? 'star' : 'city', cap: `${yearText(s.year)} ${s.label}${s.note ? ` · ${s.note}` : ''}` });
    });
    steps.push({ t: 0.97, kind: 'route', ref: r.name, gait: sea ? 'ship' : 'horse' });
    return {
        title: r.name, dur: 12 + r.stops.length * 1.8, sides: { 线: r.color || '#c9a24a' }, steps,
        tag: '路线', style: 'travel'
    };
}

// 诗词：走到那一地才写下那一句，所以先演作者的来路，再逐句浮出名句
function sceneForPoem(name) {
    const p = (data.poems || []).find(it => it.name === name);
    if (!p || !Number.isFinite(p.lon)) return null;
    const author = (data.figures || []).find(f => f.name === p.author);
    const steps = [{
        t: 0, kind: 'cap',
        cap: `${p.dynasty || ''} ${p.author} 于${p.place || '其地'}作《${p.name}》`
    }];
    let t = 0.06;
    if (author && Number.isFinite(author.lon)) {
        steps.push({ t, kind: 'point', lon: author.lon, lat: author.lat, label: `${author.name}起家处`, side: '行旅', sym: 'dot' });
        steps.push({
            t: Math.min(0.42, t + 0.02), kind: 'foot',
            from: [author.lon, author.lat], to: [p.lon, p.lat], side: '行旅',
            gait: gaitFor(author.lon, author.lat, p.lon, p.lat), steps: 14, curve: 0.16
        });
        t = 0.46;
    }
    steps.push({ t, kind: 'ink', lon: p.lon, lat: p.lat, side: '诗', label: p.place || '创作地', radius: 260000, cap: p.note || p.theme || '' });
    // 名句按逗号句号切开，一句一条字幕，像逐行落墨
    const clauses = String(p.lines || '').split(/[，。；！？、]/).map(x => x.trim()).filter(x => x.length > 1);
    clauses.slice(0, 5).forEach((clause, i) => {
        steps.push({ t: Math.min(0.96, t + 0.05 + i * (0.46 / Math.max(1, clauses.length))), kind: 'cap', cap: `《${p.name}》${clause}` });
    });
    const linked = (p.links || []).filter(x => (data.events || []).some(e => e.name === x));
    for (const evName of linked.slice(0, 1)) {
        const ev = (data.events || []).find(e => e.name === evName);
        if (ev) steps.push({ t: 0.97, kind: 'ink', lon: ev.lon, lat: ev.lat, side: '事', label: ev.name, radius: 200000, cap: `${ev.name}：${ev.desc}` });
    }
    return {
        title: `${p.author}·${p.name}`, dur: 12 + clauses.length * 1.6,
        sides: { 行旅: '#8b5a2b', 诗: '#7b5cd6', 事: '#b03a2e' }, steps, tag: '诗词', style: 'poem'
    };
}

// 文化成就：起源地生根，再沿 spread 往多地传，全程不出现进攻箭头
function sceneForCulture(name) {
    const c = (data.culture || []).find(it => it.name === name);
    if (!c || !Number.isFinite(c.lon)) return null;
    const color = colorOf('culture', c);
    const steps = [{ t: 0, kind: 'cap', cap: c.desc }];
    steps.push({ t: 0.06, kind: 'ink', lon: c.lon, lat: c.lat, side: '源', label: c.place || '起源地', radius: 300000 });
    const spread = (c.spread || []).filter(s => Number.isFinite(s.lon));
    if (!spread.length) {
        steps.push({ t: 0.4, kind: 'point', lon: c.lon, lat: c.lat, side: '源', sym: c.category === '建筑' ? 'tower' : 'book', label: c.name, cap: `${c.category}·${c.place || ''}` });
        steps.push({ t: 0.6, kind: 'ripple', lon: c.lon, lat: c.lat, side: '源', radius: 620000, cap: '影响就此铺开' });
        steps.push({ t: 0.95, kind: 'cap', cap: `${c.name}：${c.desc}` });
        return { title: c.name, dur: 13, sides: { 源: color }, steps, tag: c.category || '文化', style: 'culture' };
    }
    steps.push({ t: 0.16, kind: 'point', lon: c.lon, lat: c.lat, side: '源', sym: 'seal', label: c.place || '' });
    const each = 0.72 / spread.length;
    spread.forEach((s, i) => {
        const t = 0.24 + i * each;
        steps.push({
            t, kind: 'flow', from: [c.lon, c.lat], to: [s.lon, s.lat], side: '传',
            label: s.label, count: 3, curve: 0.14, goods: GOODS_BY_CATEGORY[c.category]
        });
        steps.push({ t: Math.min(0.94, t + each * 0.6), kind: 'point', lon: s.lon, lat: s.lat, side: '传', sym: 'city', cap: s.note ? `${yearText(s.year)} ${s.label} · ${s.note}` : `${s.year ? yearText(s.year) + ' ' : ''}${s.label}` });
    });
    steps.push({ t: 0.97, kind: 'cap', cap: `${c.name}从${c.place || '起源地'}一路传到${spread[spread.length - 1].label || '四方'}` });
    return { title: c.name, dur: 14 + spread.length * 2, sides: { 源: color, 传: '#4c6ef5' }, steps, tag: c.category || '文化', style: 'culture' };
}

// 经济条目：产地盖印，货物沿 flow 走动，讲钱从哪里来
function sceneForEconomy(name) {
    const e = (data.economy || []).find(it => it.name === name);
    if (!e || !Number.isFinite(e.lon)) return null;
    const color = colorOf('economy', e);
    const steps = [{ t: 0, kind: 'cap', cap: e.desc }];
    steps.push({ t: 0.07, kind: 'point', lon: e.lon, lat: e.lat, side: '地', sym: 'seal', label: e.place || '', cap: `${e.category} · ${e.place || ''}` });
    const flow = (e.flow || []).filter(s => Number.isFinite(s.lon));
    if (!flow.length) {
        steps.push({ t: 0.4, kind: 'ripple', lon: e.lon, lat: e.lat, side: '地', radius: 560000, cap: '行用范围渐开' });
        steps.push({ t: 0.8, kind: 'cap', cap: e.desc });
        return { title: e.name, dur: 12, sides: { 地: color }, steps, tag: e.category || '经济', style: 'economy' };
    }
    const each = 0.7 / flow.length;
    flow.forEach((s, i) => {
        const t = 0.18 + i * each;
        steps.push({
            t, kind: 'flow', from: [e.lon, e.lat], to: [s.lon, s.lat], side: '货',
            label: s.label, goods: s.goods, count: 3, curve: 0.12
        });
        if (s.note) steps.push({ t: Math.min(0.95, t + each * 0.55), kind: 'cap', cap: `${s.label} · ${s.note}` });
    });
    steps.push({ t: 0.97, kind: 'point', lon: e.lon, lat: e.lat, side: '地', sym: 'coin', label: e.name });
    return { title: e.name, dur: 13 + flow.length * 1.8, sides: { 地: color, 货: '#c9a24a' }, steps, tag: e.category || '经济', style: 'economy' };
}

// 文化创造对外传播时路上带的东西，只影响流向点上的小字
const GOODS_BY_CATEGORY = { 科技: '书', 思想: '书', 文学: '书', 宗教: '书', 艺术: '书', 医学: '书', 教育: '书', 建筑: '书' };

// 图层名与弹窗里的 kind 不同名，统一走这一个入口，弹窗和讲解面板就不会各演各的
function sceneFor(kind, name) {
    switch (kind) {
        case 'events': case 'event': return sceneForEvent(name);
        case 'figures': case 'trail': return sceneForTrail(name);
        case 'routes': case 'route': return sceneForRoute(name);
        case 'capitals': return sceneForCapitals(name);
        case 'poems': return sceneForPoem(name);
        case 'culture': return sceneForCulture(name);
        case 'economy': return sceneForEconomy(name);
        default: return null;
    }
}

function startScene(scene) {
    if (!scene || !player) return false;
    const ok = player.play(scene);
    if (ok) hostRef?.invokeMethodAsync('OnDemoStart');
    return ok;
}

function focusRef(key) {
    const target = refIndex[key];
    if (!target) return;
    const latlng = target.getLatLng ? target.getLatLng() : target.getBounds?.().getCenter();
    if (!latlng) return;
    map.closePopup();
    const still = map.getZoom() >= 6 && map.getCenter().equals(latlng, 6);
    if (still) {
        target.openPopup?.();
        return;
    }
    // 平移动画结束后再弹窗，否则弹窗会被 setView 的落点变化甩开
    map.once('moveend', () => target.openPopup?.());
    map.setView(latlng, Math.max(map.getZoom(), 6), { animate: true });
}

function onPopupClick(e) {
    const demo = e.target.closest('[data-demo]');
    const link = e.target.closest('[data-ref]');
    if (!demo && !link) return;
    // 不阻断的话这次点击会冒泡到地图，Leaflet 的 closePopupOnClick 会把刚打开的详情关掉
    e.stopPropagation();

    if (demo) {
        const [kind, key] = demo.dataset.demo.split(/:(.+)/);
        const scene = sceneFor(kind, key);
        if (scene) {
            map.closePopup();
            startScene(scene);
        }
        return;
    }

    focusRef(link.dataset.ref);
}

function collectVisible() {
    return {
        culture: filtered(data.culture, 'culture'),
        // 诗词写成后就一直存在，按年份累加而不是只取本朝代，越往后地图上的文学版图越丰富
        poems: filtered(data.poems, 'poems'),
        figures: filtered(data.figures, 'figures'),
        economy: filtered(data.economy, 'economy'),
        routes: (data.routes || []).filter(r => r.start <= state.year && state.year <= r.end
            && !state.excluded.has(`routes:${r.category}`)),
        territories: (data.territories || []).filter(t => t.start <= state.year && state.year <= t.end),
        events: (data.events || []).filter(e => e.year >= state.eraStart && e.year <= state.year)
    };
}

function signatureOf(vis) {
    return [state.year, state.eraStart, map.getZoom(),
        [...state.layers].sort().join(','), [...state.excluded].sort().join(','),
        vis.culture.length, vis.poems.length, vis.figures.length, vis.economy.length,
        vis.routes.length, vis.territories.length, vis.events.length].join('|');
}

function render() {
    const vis = collectVisible();
    // 时间轴播放时每帧都在重算，画面没变化就跳过整轮 DOM 重建
    const sig = signatureOf(vis);
    if (sig === lastSig && lastResult) return lastResult;
    lastSig = sig;

    const counts = { provinces: 0, cities: 0, geo: 0, territory: 0, places: 0, routes: 0, capitals: 0, culture: 0, poems: 0, figures: 0, economy: 0, events: 0 };
    const legend = [];

    counts.provinces = namedCount(data['china-provinces']);
    // -1 表示数据尚未加载，面板上显示为「勾选后加载」
    counts.cities = citiesData ? citiesData.features.length : -1;

    toggleLayer('geo', landLayer);
    toggleLayer('terrain', terrainLayer);
    syncProvinces();
    syncCities();

    for (const key of Object.keys(groups)) groups[key].clearLayers();
    refIndex = {};

    drawGeography(counts);
    const territories = drawTerritories(counts, legend);
    drawPlaces(territories, counts);
    drawCapitalArrows(counts);
    for (const def of POINT_LAYERS) drawPoints(def, vis[def.id], counts);
    drawRoutes(counts);
    drawEvents(counts);

    lastResult = { ...counts, legend };
    return lastResult;
}

function toggleLayer(id, layer) {
    if (!layer) return;
    const on = state.layers.has(id);
    if (on && !map.hasLayer(layer)) layer.addTo(map);
    else if (!on && map.hasLayer(layer)) map.removeLayer(layer);
}

function syncProvinces() {
    const on = state.layers.has('provinces');
    if (on && !map.hasLayer(provincesLayer)) {
        provincesLayer.addTo(map);
        provinceLabelLayer.addTo(map);
    } else if (!on && map.hasLayer(provincesLayer)) {
        map.removeLayer(provincesLayer);
        map.removeLayer(provinceLabelLayer);
    }
}

function syncCities() {
    const on = state.layers.has('cities') && !!citiesData;
    if (on && !citiesLayer) citiesLayer = buildCityLayer();
    if (on && !map.hasLayer(citiesLayer)) citiesLayer.addTo(map);
    else if (!on && citiesLayer && map.hasLayer(citiesLayer)) map.removeLayer(citiesLayer);
}

function isFullscreen() {
    return document.fullscreenElement === rootEl || cssFullscreen;
}

function applySize() {
    if (!map) return;
    map.invalidateSize();
    setTimeout(() => { if (map) map.invalidateSize(); }, 250);
}

function onFullscreenChange() {
    applySize();
    hostRef?.invokeMethodAsync('OnFullscreenChange', isFullscreen());
}

// 内嵌页面或权限受限时原生全屏不可用，退回到铺满视口
function setCssFullscreen(on) {
    if (!rootEl) return;
    cssFullscreen = on;
    rootEl.classList.toggle('km-css-fullscreen', on);
    if (on) document.addEventListener('keydown', onEscKey);
    else document.removeEventListener('keydown', onEscKey);
    applySize();
    hostRef?.invokeMethodAsync('OnFullscreenChange', isFullscreen());
}

function onEscKey(e) {
    if (e.key !== 'Escape') return;
    if (player && player.isRunning()) player.stop();
    else if (cssFullscreen) setCssFullscreen(false);
}

export async function toggleFullscreen() {
    if (!rootEl) return false;

    if (document.fullscreenElement === rootEl) {
        try {
            await document.exitFullscreen();
        } catch (err) {
            console.error('退出全屏失败', err);
        }
        return false;
    }

    if (cssFullscreen) {
        setCssFullscreen(false);
        return false;
    }

    try {
        await rootEl.requestFullscreen();
    } catch (err) {
        setCssFullscreen(true);
    }

    return isFullscreen();
}

// categoryColors 由页面下发，保证地图上的点和面板图例用同一套配色
export async function init(containerId, categoryColors, dotnetRef) {
    await ensureLeaflet();
    data = await loadData();
    catColors = categoryColors || {};
    hostRef = dotnetRef || null;

    const container = document.getElementById(containerId);
    if (!container) throw new Error(`地图容器不存在：${containerId}`);

    // 全屏作用于整块地图区域，时间轴、图例、图层面板一起保留
    rootEl = container.closest('.edu-km-root') || container;
    document.addEventListener('fullscreenchange', onFullscreenChange);
    container.addEventListener('click', onPopupClick);

    // 不设 maxBounds：拖到数据边缘后仍可继续拖，范围外留白
    map = L.map(container, {
        center: [35, 106], zoom: 4, minZoom: 3, maxZoom: 9,
        zoomControl: false, attributionControl: false
    });
    L.control.zoom({ position: 'topleft' }).addTo(map);

    // 底图、地形、政区、疆域、点图层、路线各占一层，保证叠放顺序与勾选顺序无关
    [['land', 200], ['terrain', 210], ['base', 220], ['territory', 240], ['routes', 250],
    ['culture', 260], ['economy', 262], ['poems', 264], ['figures', 266], ['events', 280]]
        .forEach(([name, z]) => { map.createPane(name).style.zIndex = z; });

    addGraticule();
    landLayer = buildLandLayer();
    terrainLayer = buildTerrainLayer();

    const provinces = buildProvinceLayer();
    provincesLayer = provinces.polygons;
    provinceLabelLayer = provinces.labels;

    groups = {
        geo: L.layerGroup().addTo(map),
        territory: L.layerGroup().addTo(map),
        routes: L.layerGroup().addTo(map),
        culture: L.layerGroup().addTo(map),
        poems: L.layerGroup().addTo(map),
        figures: L.layerGroup().addTo(map),
        economy: L.layerGroup().addTo(map),
        events: L.layerGroup().addTo(map)
    };

    player = createDemoPlayer(L, map, rootEl, name => {
        const r = (data.routes || []).find(x => x.name === name);
        return r ? routePath(r) : null;
    }, () => hostRef?.invokeMethodAsync('OnDemoEnd'));

    map.invalidateSize();
    // 首次定位不做动画：后台标签页里 rAF 不触发，动画平移会停在半路，视野就落不到目标范围
    map.fitBounds(INITIAL_BOUNDS, { animate: false });
    // 缩放后标签密度策略会变，需要重画
    map.on('zoomend', () => { if (data && groups) { lastSig = ''; render(); } });

    return data.eras || {};
}

export function setState(year, eraStart, eraEnd, layerIds, excludedCats) {
    state = {
        year, eraStart, eraEnd,
        layers: new Set(layerIds || []),
        excluded: new Set(excludedCats || [])
    };
    if (state.layers.has('cities')) return ensureCities().then(render);
    return render();
}

const GUIDE_KINDS = ['events', 'culture', 'poems', 'figures', 'economy', 'routes'];

// 讲解按整个时期取数（不受当前年份截断），这样拖到时期开头也能看到全貌；
// 地图仍是逐年显示，点讲解条目时页面会把年份推到该条目上
function inPeriod(start) {
    return start != null && start >= state.eraStart && start <= state.eraEnd;
}

function guideText(kind, it) {
    switch (kind) {
        case 'poems': return it.lines || it.note;
        case 'figures': return it.deeds;
        default: return it.desc;
    }
}

function guideSub(kind, it) {
    switch (kind) {
        case 'poems': return `${it.author}·${it.category}`;
        case 'figures': return `${it.category}·${it.role}`;
        default: return it.category || it.place || '';
    }
}

function guideHasDemo(kind, it) {
    if (kind === 'events') return !!(data.demos || {})[it.name];
    if (kind === 'figures') return !!(it.trail && it.trail.length > 2);
    if (kind === 'routes') return !!(it.stops && it.stops.length > 1);
    // 诗词/文化/经济的动画是现场从条目数据拼的，只要有落点就能演
    return Number.isFinite(it.lon) && Number.isFinite(it.lat);
}

// 讲解条目右侧的按钮文案，直接告诉用户这点下去会看到什么过程
function guideDemoLabel(kind, it) {
    switch (kind) {
        case 'events': return '动画演示';
        case 'figures': return '足迹演示';
        case 'routes': return '路线演示';
        case 'poems': return '吟诵演示';
        case 'culture': return (it && it.spread && it.spread.length) ? '传播演示' : '影响演示';
        case 'economy': return (it && it.flow && it.flow.length) ? '流通演示' : '影响演示';
        default: return '动画演示';
    }
}

function guideTag(kind, it) {
    if (kind === 'events') return it.type || '';
    if (kind === 'figures') return it.trail && it.trail.length > 2 ? '足迹' : '';
    if (kind === 'routes') return '路线';
    if (kind === 'poems') return '诗词';
    if (kind === 'culture') return '文化';
    if (kind === 'economy') return '经济';
    return '';
}

function guideYear(kind, it) {
    if (kind === 'events') return it.year;
    if (kind === 'figures') return it.birth;
    return beginOf(it);
}

function guideBelongs(kind, it) {
    if (kind === 'events') return inPeriod(it.year);
    // 人不能按出生年归代：郭守敬、关汉卿生在宋金，做的事在元，按"这一时期活过"才列得出来
    if (kind === 'figures') return it.birth <= state.eraEnd && it.death >= state.eraStart;
    return inPeriod(beginOf(it));
}

function guideEntries(kinds) {
    const out = [];
    for (const kind of kinds) {
        const source = (data[kind] || []).filter(it => guideBelongs(kind, it));
        for (const it of source) {
            if (kind !== 'events' && state.excluded.has(`${kind}:${it.category}`)) continue;
            out.push({
                kind,
                year: guideYear(kind, it),
                name: it.name,
                sub: guideSub(kind, it),
                text: guideText(kind, it) || '',
                place: it.place || '',
                hasDemo: guideHasDemo(kind, it),
                demoLabel: guideDemoLabel(kind, it),
                tag: guideTag(kind, it)
            });
        }
    }
    // 讲解按年代正序排，从上往下读就是这个时期一步步走过来
    out.sort((a, b) => a.year - b.year || a.kind.localeCompare(b.kind) || a.name.localeCompare(b.name));
    return out;
}

// 面板只拉当前分类的条目，避免每次年份变化都把六个图层全量传过互操作层
export function getGuide(kind) {
    if (!data) return [];
    return guideEntries(kind === 'all' ? GUIDE_KINDS : [kind]);
}

export function focusGuide(kind, name) {
    const target = refIndex[`${kind}:${name}`];
    if (!target) return false;
    const latlng = target.getLatLng ? target.getLatLng() : target.getBounds?.().getCenter();
    if (!latlng) return false;
    map.closePopup();
    map.setView(latlng, Math.max(map.getZoom(), 6), { animate: true });
    window.setTimeout(() => target.openPopup?.(), 320);
    return true;
}

export function startGuideDemo(kind, name) {
    return startScene(sceneFor(kind, name));
}


export function startDemo(name) {
    return startScene(sceneForEvent(name));
}

export function stopDemo() {
    player?.stop();
    hostRef?.invokeMethodAsync('OnDemoEnd');
    return true;
}

export function invalidate() {
    if (!map) return;
    map.invalidateSize();
    map.fitBounds(INITIAL_BOUNDS, { animate: false });
}

export function dispose() {
    if (!map) return;
    player?.destroy();
    player = null;
    document.removeEventListener('fullscreenchange', onFullscreenChange);
    document.removeEventListener('keydown', onEscKey);
    if (document.fullscreenElement === rootEl) document.exitFullscreen().catch(() => { });
    if (rootEl) {
        rootEl.classList.remove('km-css-fullscreen');
        rootEl.classList.remove('km-demo-active');
        const container = rootEl.querySelector('.edu-km-map');
        container?.removeEventListener('click', onPopupClick);
    }
    cssFullscreen = false;
    hostRef = null;
    rootEl = null;
    map.remove();
    map = null;
    groups = null;
    landLayer = null;
    terrainLayer = null;
    provincesLayer = null;
    provinceLabelLayer = null;
    citiesLayer = null;
    refIndex = {};
    lastSig = '';
    lastResult = null;
    data = null;
}



