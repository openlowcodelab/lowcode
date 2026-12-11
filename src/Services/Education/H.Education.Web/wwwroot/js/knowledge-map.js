// 知识地图：Leaflet 负责绘制，图层开关与时间轴由 Blazor 页面驱动。
// 图层数据按年份过滤：疆域、古地名、周边部族、文化按起止年份区间，事件显示本时期内截至当年的条目，
// 现代省份与现代地级市只在 1912 年之后出现；地级市数据体积大，勾选该图层时才加载。
const MODULE_URL = import.meta.url;

// 初始视野比现代中国略大，历史疆域与古地名里超出今日国界的部分（和林、奴儿干、碎叶等）也看得见
const INITIAL_BOUNDS = [[14, 66], [56, 142]];
const MAX_BOUNDS = [[2, 40], [66, 170]];
const MODERN_START_YEAR = 1912;

let L = null;
let map = null;
let data = null;
let citiesData = null;
let citiesPromise = null;
let landLayer = null;
let provincesLayer = null;
let provinceLabelLayer = null;
let citiesLayer = null;
let groups = null;
let categories = {};
let renderedEvents = [];
let state = { year: 0, eraStart: 0, layers: new Set() };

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
    const [provinces, territories, places, culture, events, geography] = await Promise.all(
        ['china-provinces.json', 'territories.json', 'places.json', 'culture.json', 'events.json', 'geography.json']
            .map(name => fetch(assetUrl(`../data/${name}`)).then(r => r.json())));
    return { provinces, territories, places, culture, events, geography };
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

function spanText(start, end) {
    return `${yearText(start)} — ${yearText(end)}`;
}

function popupHtml(title, meta, desc) {
    return `<div class="km-pop">`
        + `<div class="km-pop-title">${esc(title)}</div>`
        + (meta ? `<div class="km-pop-meta">${meta}</div>` : '')
        + (desc ? `<div class="km-pop-desc">${esc(desc)}</div>` : '')
        + `</div>`;
}

function addGraticule() {
    const lines = [];
    for (let lon = 60; lon <= 150; lon += 10) lines.push([[15, lon], [60, lon]]);
    for (let lat = 10; lat <= 60; lat += 10) lines.push([[lat, 60], [lat, 150]]);
    L.polyline(lines, { pane: 'base', color: '#d8d2c6', weight: 1, dashArray: '2 6', interactive: false }).addTo(map);
}

function namedCount(collection) {
    return collection.features.filter(f => f.properties.name).length;
}

// 现代中国陆地作为底色，历史疆域叠在其上，读图时始终有今日版图作参照
function buildLandLayer() {
    return L.geoJSON(data.provinces, {
        pane: 'land',
        interactive: false,
        style: feature => feature.properties.name
            ? { stroke: false, fillColor: '#f1ebdf', fillOpacity: 1 }
            // 无名要素是南海诸岛归属范围线
            : { color: '#b9c4cf', weight: 1.2, dashArray: '4 4', fillOpacity: 0 }
    });
}

function buildProvinceLayer() {
    const provinceStyle = feature => feature.properties.name
        ? { pane: 'base', color: '#a9b3bd', weight: 1, fillColor: '#ffffff', fillOpacity: 0 }
        : { pane: 'base', color: '#a9b3bd', weight: 1.2, dashArray: '4 4', fillOpacity: 0 };

    const polygons = L.geoJSON(data.provinces, {
        style: provinceStyle,
        onEachFeature: (feature, layer) => {
            const name = feature.properties.name;
            if (name) layer.bindPopup(popupHtml(name, '现代省份', ''));
        }
    });

    const labels = data.provinces.features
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
                .bindPopup(popupHtml(name, '现代地级市', ''));
        }
    });
}

function drawGeography(counts) {
    const { year } = state;
    const peoples = data.geography.peoples.filter(p => p.start <= year && year <= p.end);
    counts.geo = data.geography.countries.length + peoples.length;
    if (!state.layers.has('geo')) return;

    for (const c of data.geography.countries) {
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
        }).bindPopup(popupHtml(p.name, spanText(p.start, p.end), p.note))
            .bindTooltip(esc(p.name), {
                permanent: true, direction: 'center', className: 'km-people-label'
            })
            .addTo(groups.geo);
    }
}

function drawTerritories(counts, legend) {
    const { year } = state;
    const visible = data.territories.filter(t => t.start <= year && year <= t.end);
    counts.territory = visible.length;
    if (!state.layers.has('territory')) return visible;

    for (const t of visible) {
        legend.push({ name: t.name, color: t.color });
        const rings = t.polygons.map(ring => ring.map(([lon, lat]) => [lat, lon]));
        const capital = t.capital
            ? `<div class="km-pop-capital">都城：${esc(t.capital.name)}</div>`
            : '';
        const polygon = L.polygon(rings, {
            pane: 'territory',
            color: t.color,
            weight: 1.8,
            fillColor: t.color,
            fillOpacity: 0.42
        }).bindPopup(
            `<div class="km-pop">`
            + `<div class="km-pop-title">${esc(t.name)}</div>`
            + `<div class="km-pop-meta">${esc(spanText(t.start, t.end))}</div>`
            + capital
            + `<div class="km-pop-desc">${esc(t.note)}</div>`
            + `</div>`)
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
            }).bindPopup(popupHtml(t.capital.name, `${esc(t.name)}都城`, ''))
                .bindTooltip(esc(t.capital.name), { direction: 'bottom', offset: [0, 8], className: 'km-tip' })
                .addTo(groups.territory);
        }
    }

    return visible;
}

function visiblePlaces(territories) {
    const { year } = state;
    const capitals = territories.map(t => t.capital?.name).filter(Boolean);
    const candidates = data.places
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
        }).bindPopup(popupHtml(
            p.name,
            `${esc(p.kind)} · ${esc(p.modern)} · ${esc(spanText(p.start, p.end))}`,
            p.desc));

        marker.bindTooltip(esc(p.name), alwaysLabel
            ? {
                permanent: true, direction: 'right', offset: [6, 0],
                className: isCapital ? 'km-place-label capital' : 'km-place-label'
            }
            : { direction: 'top', className: 'km-tip' });

        marker.addTo(groups.territory);
    }
}

function drawCulture(counts) {
    const { year } = state;
    const visible = data.culture.filter(c => c.start <= year && year <= c.end);
    counts.culture = visible.length;
    if (!state.layers.has('culture')) return;

    for (const c of visible) {
        const color = categories[c.category] || '#165dff';
        L.circleMarker([c.lat, c.lon], {
            pane: 'culture',
            radius: 6, color: '#fff', weight: 1.5, fillColor: color, fillOpacity: 0.95
        }).bindPopup(popupHtml(
            c.name,
            `${esc(c.category)} · ${esc(c.place)} · ${esc(spanText(c.start, c.end))}`,
            c.desc))
            .bindTooltip(esc(c.name), { direction: 'top', className: 'km-tip' })
            .addTo(groups.culture);
    }
}

function drawEvents(counts, eventList) {
    const { year, eraStart } = state;
    const visible = data.events
        .filter(e => e.year >= eraStart && e.year <= year)
        .sort((a, b) => b.year - a.year);
    counts.events = visible.length;
    renderedEvents = [];
    if (!state.layers.has('events')) return;

    for (const e of visible) {
        const marker = L.marker([e.lat, e.lon], {
            icon: L.divIcon({
                className: 'km-event', html: '<span class="km-event-dot"></span>',
                iconSize: [13, 13], iconAnchor: [6.5, 6.5]
            })
        }).bindPopup(popupHtml(e.name, `${esc(yearText(e.year))} · ${esc(e.place)}`, e.desc))
            .bindTooltip(esc(e.name), { direction: 'top', className: 'km-tip' })
            .addTo(groups.events);

        renderedEvents.push(marker);
        eventList.push({ year: e.year, name: e.name, place: e.place, desc: e.desc });
    }
}

function render() {
    const counts = { provinces: 0, cities: 0, geo: 0, territory: 0, places: 0, culture: 0, events: 0 };
    const legend = [];
    const eventList = [];
    const modern = state.year >= MODERN_START_YEAR;

    counts.provinces = modern ? namedCount(data.provinces) : 0;
    // -1 表示数据尚未加载，面板上显示为「勾选后加载」
    counts.cities = !modern ? 0 : (citiesData ? citiesData.features.length : -1);

    const showLand = state.layers.has('geo');
    if (showLand && !map.hasLayer(landLayer)) landLayer.addTo(map);
    else if (!showLand && map.hasLayer(landLayer)) map.removeLayer(landLayer);

    const showProvinces = state.layers.has('provinces') && counts.provinces > 0;
    if (showProvinces && !map.hasLayer(provincesLayer)) {
        provincesLayer.addTo(map);
        provinceLabelLayer.addTo(map);
    } else if (!showProvinces && map.hasLayer(provincesLayer)) {
        map.removeLayer(provincesLayer);
        map.removeLayer(provinceLabelLayer);
    }

    const showCities = state.layers.has('cities') && modern && !!citiesData;
    if (showCities && !citiesLayer) citiesLayer = buildCityLayer();
    if (showCities && !map.hasLayer(citiesLayer)) {
        citiesLayer.addTo(map);
    } else if (!showCities && citiesLayer && map.hasLayer(citiesLayer)) {
        map.removeLayer(citiesLayer);
    }

    groups.geo.clearLayers();
    groups.territory.clearLayers();
    groups.culture.clearLayers();
    groups.events.clearLayers();

    drawGeography(counts);
    const territories = drawTerritories(counts, legend);
    drawPlaces(territories, counts);
    drawCulture(counts);
    drawEvents(counts, eventList);

    return { ...counts, legend, eventList };
}

export async function init(containerId, cultureCategories) {
    await ensureLeaflet();
    data = await loadData();
    categories = cultureCategories || {};

    const container = document.getElementById(containerId);
    if (!container) throw new Error(`地图容器不存在：${containerId}`);

    map = L.map(container, {
        center: [35, 106],
        zoom: 4,
        minZoom: 3,
        maxZoom: 9,
        zoomControl: false,
        attributionControl: false,
        maxBounds: MAX_BOUNDS,
        maxBoundsViscosity: 1
    });
    L.control.zoom({ position: 'topleft' }).addTo(map);

    // 底图、政区、疆域、文化各占一层，保证叠放顺序与勾选顺序无关
    [['land', 200], ['base', 220], ['territory', 240], ['culture', 260]].forEach(([name, z]) => {
        map.createPane(name).style.zIndex = z;
    });

    addGraticule();
    landLayer = buildLandLayer();

    const provinces = buildProvinceLayer();
    provincesLayer = provinces.polygons;
    provinceLabelLayer = provinces.labels;

    groups = {
        geo: L.layerGroup().addTo(map),
        territory: L.layerGroup().addTo(map),
        culture: L.layerGroup().addTo(map),
        events: L.layerGroup().addTo(map)
    };

    map.invalidateSize();
    map.fitBounds(INITIAL_BOUNDS);
    // 缩放后古地名的标签密度策略会变，需要重画
    map.on('zoomend', () => { if (data && groups) render(); });
}

export async function setState(year, eraStart, layerIds) {
    state = { year, eraStart, layers: new Set(layerIds || []) };
    if (state.layers.has('cities') && state.year >= MODERN_START_YEAR) await ensureCities();

    return render();
}

export function focusEvent(index) {
    const marker = renderedEvents[index];
    if (!marker) return;
    map.setView(marker.getLatLng(), Math.max(map.getZoom(), 6));
    marker.openPopup();
}

export function invalidate() {
    if (!map) return;
    map.invalidateSize();
    map.fitBounds(INITIAL_BOUNDS);
}

export function dispose() {
    if (!map) return;
    map.remove();
    map = null;
    groups = null;
    landLayer = null;
    provincesLayer = null;
    provinceLabelLayer = null;
    citiesLayer = null;
    renderedEvents = [];
    data = null;
}
