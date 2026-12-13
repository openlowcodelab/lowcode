/* 关卡表：8 世界 × 4 关，按官方超级马里奥兄弟的场地节奏排布（地面 / 地下 / 水底 / 高台 / 城堡）。
   每关由小块（piece）按关卡序号做确定性随机拼接，同一关每次进入布局完全一致。 */

export const WORLD_COUNT = 8;
export const STAGE_COUNT = 4;
export const LEVEL_COUNT = WORLD_COUNT * STAGE_COUNT;

const GROUND = 450;

// 官方世界节奏：x-1 地面、x-2 地下或水底、x-3 高台、x-4 城堡
const THEME_MATRIX = [
    ["overworld", "underground", "sky", "castle"],
    ["sky", "water", "sky", "castle"],
    ["overworld", "underground", "overworld", "castle"],
    ["overworld", "underground", "sky", "castle"],
    ["overworld", "water", "overworld", "castle"],
    ["sky", "underground", "sky", "castle"],
    ["overworld", "water", "sky", "castle"],
    ["overworld", "underground", "overworld", "castle"]
];

// 夜晚配色：官方 3-3 / 6-3 / 8-x 这类关的深色天空
const NIGHT_LEVELS = new Set(["3-3", "6-3", "8-1", "8-3"]);
// 官方带隐藏传送区的关：1-2、4-2、8-2
const WARP_TARGETS = { "1-2": [4, 8, 12], "4-2": [16, 20, 24], "8-2": [28] };

const mulberry32 = (seed) => () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

const label = (index) => `${Math.floor(index / STAGE_COUNT) + 1}-${(index % STAGE_COUNT) + 1}`;

/* ---------- 场地配色：draw 系列函数按这些字段取色 ---------- */

export const PALETTES = {
    overworld: {
        key: "overworld", skyTop: "#68b8ff", skyBottom: "#91d0ff", decor: "hills", horizon: "#3b8f4d",
        ground: ["#a85e32", "#e5a05a", "#774028", "#c77b43"],
        stone: ["#8b7f9c", "#b0a4c2", "#6a5f79"],
        platform: ["#8f492b", "#dc9050", "#6f3524"],
        pipe: ["#1c6630", "#4fc653", "#91e77b", "#237a38"],
        brick: ["#9c5a2f", "#c7813f", "#6f3c1c"],
        ceiling: null, lava: null
    },
    night: {
        key: "night", skyTop: "#0a1230", skyBottom: "#1b2a55", decor: "stars", horizon: "#16213f",
        ground: ["#5a3a26", "#8f6141", "#3a2418", "#6f4a30"],
        stone: ["#4a4463", "#6d6588", "#332f47"],
        platform: ["#5a3a26", "#8f6141", "#3a2418"],
        pipe: ["#12451f", "#2f8f43", "#5cc46e", "#0d3317"],
        brick: ["#6a4326", "#8f6141", "#45291a"],
        ceiling: null, lava: null
    },
    underground: {
        key: "underground", skyTop: "#050a1c", skyBottom: "#0a1430", decor: "none", horizon: "#0a1430",
        ground: ["#1d3f7a", "#356bb5", "#122a55", "#2a5da8"],
        stone: ["#26406f", "#3d5f9c", "#16294c"],
        platform: ["#2b4a86", "#4a6fbd", "#1d3566"],
        pipe: ["#14512a", "#2f9e57", "#63d17c", "#0e3d20"],
        brick: ["#3a5b96", "#5b83c4", "#1f3766"],
        ceiling: ["#26406f", "#3d5f9c"], lava: null
    },
    water: {
        key: "water", skyTop: "#0b3f86", skyBottom: "#1f79c8", decor: "coral", horizon: "#0a3a72",
        ground: ["#1f6b4f", "#38a878", "#124a37", "#2c8a63"],
        stone: ["#2a5f8f", "#4a8bc0", "#1c4468"],
        platform: ["#2f7d6a", "#57b79a", "#1d5648"],
        pipe: ["#155e63", "#2fa5a8", "#7fdcd6", "#0e4145"],
        brick: ["#2f6f9c", "#4f9ac6", "#1d4a6b"],
        ceiling: ["#123a63", "#1f5488"], lava: null
    },
    sky: {
        key: "sky", skyTop: "#2f6fd0", skyBottom: "#7fb4f0", decor: "clouds", horizon: "#5a8fd8",
        ground: ["#8a5a3a", "#c98f5c", "#5f3a24", "#a97248"],
        stone: ["#7d6f9a", "#a99cc4", "#5b5075"],
        platform: ["#2f8f57", "#63c98c", "#1f6340"],
        pipe: ["#1c6630", "#4fc653", "#91e77b", "#237a38"],
        brick: ["#9c5a2f", "#c7813f", "#6f3c1c"],
        ceiling: null, lava: null
    },
    castle: {
        key: "castle", skyTop: "#120a14", skyBottom: "#241423", decor: "pillars", horizon: "#241423",
        ground: ["#4b4257", "#6d6379", "#312b3a", "#5c5268"],
        stone: ["#574d63", "#7b6f8c", "#3a3346"],
        platform: ["#5f5568", "#847a92", "#413a4c"],
        pipe: ["#3f3a4c", "#6a6178", "#9a92a8", "#2b2735"],
        brick: ["#6d6379", "#93899e", "#4a4256"],
        ceiling: ["#3a3346", "#584f66"], lava: ["#ff7a2f", "#ffd23f", "#b83a12"]
    },
    // 管道另一头的密室统一用这套蓝调，和主场景区分开
    room: {
        key: "room", skyTop: "#10203c", skyBottom: "#10203c", decor: "none", horizon: "#10203c",
        ground: ["#2b4a86", "#4a6fbd", "#1d3566", "#3a5b96"],
        stone: ["#26406f", "#3d5f9c", "#16294c"],
        platform: ["#2b4a86", "#4a6fbd", "#1d3566"],
        pipe: ["#1c6630", "#4fc653", "#91e77b", "#237a38"],
        brick: ["#3a5b96", "#5b83c4", "#1f3766"],
        ceiling: ["#26406f", "#3d5f9c"], lava: null
    }
};

/* ---------- 小块库 ----------
 * 坐标都相对小块起点：ground [[x0, 长度]]（缺省整块实地，null 表示整块是坑）
 * platforms [[x, y, w]]；blocks [[x, y, kind, item, coins]]；pipes [[x, y]]（会长食人花）
 * roomPipes [[x, y]]（可钻入的密室管）；coins [[x, y]]；stairs [[x, y]]；pillars [[x, y]]（砖柱）
 * lifts [{x, y, w, dx, dy, period}]；enemies [[x, kind]]；bars [{x, y, arms, len, speed}]
 */

const PIECES = {
    overworld: [
        { w: 420, platforms: [[120, 350, 140]], blocks: [[150, 240, "question", "coin"], [230, 240, "brick", null]], enemies: [[300, "goomba"]] },
        { w: 380, pipes: [[150, 390]], enemies: [[280, "koopa"]] },
        { w: 460, ground: [[0, 160], [310, 150]], platforms: [[175, 350, 120]], coins: [[205, 288], [250, 288]], enemies: [[360, "goomba"]] },
        { w: 440, blocks: [[120, 240, "brick", null], [160, 240, "question", "coin"], [200, 240, "brick", "coin", 4], [240, 240, "question", "mushroom"]], enemies: [[330, "goomba"], [380, "goomba"]] },
        { w: 400, platforms: [[100, 350, 120], [260, 285, 120]], blocks: [[290, 175, "question", "coin"]], coins: [[130, 315], [300, 250]] },
        { w: 520, ground: [[0, 130], [400, 120]], lifts: [{ x: 190, y: 414, w: 66, dx: 80, dy: 0, period: 3.4 }], coins: [[215, 350], [255, 330]] },
        { w: 380, roomPipes: [[160, 372]], enemies: [[300, "goomba"]] },
        { w: 440, blocks: [[140, 240, "hidden", "oneup"]], platforms: [[240, 340, 160]], enemies: [[330, "koopa"]] }
    ],
    underground: [
        { w: 400, ceiling: true, blocks: [[120, 240, "brick", null], [160, 240, "question", "coin"], [200, 240, "brick", "coin", 5]], coins: [[260, 300], [300, 300]] },
        { w: 460, ceiling: true, blocks: [[100, 300, "brick", null], [140, 300, "brick", null], [180, 300, "brick", null], [220, 300, "question", "mushroom"]], enemies: [[320, "koopa"]] },
        { w: 420, ceiling: true, ground: [[0, 150], [320, 100]], coins: [[190, 300], [230, 280], [270, 300]] },
        { w: 380, ceiling: true, roomPipes: [[150, 390]], enemies: [[280, "goomba"]] },
        { w: 440, ceiling: true, platforms: [[120, 340, 120], [300, 270, 120]], coins: [[150, 300], [330, 230]], enemies: [[360, "koopa"]] },
        { w: 400, ceiling: true, blocks: [[120, 240, "question", "coin"], [160, 240, "question", "star"], [200, 240, "question", "coin"]], enemies: [[300, "goomba"], [350, "goomba"]] }
    ],
    water: [
        { w: 420, ceiling: true, platforms: [[120, 330, 130]], coins: [[150, 250], [150, 290], [150, 330]], enemies: [[300, "fish"]] },
        { w: 460, ceiling: true, blocks: [[160, 240, "brick", null], [200, 240, "question", "coin"], [240, 240, "brick", null]], enemies: [[330, "fish"]] },
        { w: 440, ceiling: true, pillars: [[180, 300], [320, 240]], coins: [[230, 350], [250, 320]], enemies: [[120, "fish"], [380, "fish"]] },
        { w: 400, ceiling: true, platforms: [[100, 300, 120], [280, 240, 100]], coins: [[320, 300], [320, 340]], enemies: [[200, "fish"]] },
        { w: 480, ceiling: true, lifts: [{ x: 200, y: 330, w: 62, dx: 0, dy: -110, period: 3.6 }], coins: [[220, 210], [220, 250]], enemies: [[360, "fish"]] },
        { w: 380, ceiling: true, roomPipes: [[150, 390]], enemies: [[280, "fish"]] }
    ],
    sky: [
        { w: 440, ground: [[0, 120]], platforms: [[180, 340, 120], [340, 285, 100]], enemies: [[380, "koopa"]] },
        { w: 500, ground: null, platforms: [[120, 350, 100], [300, 300, 100]], coins: [[150, 310], [330, 260]], lifts: [{ x: 420, y: 350, w: 62, dx: 0, dy: -90, period: 3.4 }] },
        { w: 420, ground: [[0, 100], [330, 90]], platforms: [[150, 350, 130]], enemies: [[190, "goomba"], [370, "koopa"]] },
        { w: 460, ground: [[0, 130]], platforms: [[200, 350, 200], [430, 285, 100]], blocks: [[240, 240, "question", "coin"], [320, 240, "brick", "coin", 4]], enemies: [[260, "koopa"]] },
        { w: 480, ground: [[0, 110], [400, 80]], lifts: [{ x: 170, y: 400, w: 66, dx: 90, dy: 0, period: 3.2 }], coins: [[200, 330], [240, 310]], enemies: [[430, "goomba"]] },
        { w: 400, ground: [[0, 400]], platforms: [[120, 350, 120], [280, 285, 100]], roomPipes: [[320, 390]], enemies: [[160, "goomba"]] }
    ],
    castle: [
        { w: 400, ceiling: true, bars: [{ x: 200, y: 300, arms: 4, len: 46, speed: 1.5 }], enemies: [[320, "koopa"]] },
        { w: 460, ceiling: true, ground: [[0, 140], [340, 120]], lifts: [{ x: 190, y: 400, w: 62, dx: 0, dy: -110, period: 3.2 }], bars: [{ x: 300, y: 250, arms: 2, len: 40, speed: -1.8 }] },
        { w: 440, ceiling: true, blocks: [[120, 300, "brick", null], [160, 300, "brick", null], [200, 300, "question", "flower"]], bars: [{ x: 300, y: 320, arms: 4, len: 44, speed: 1.7 }] },
        { w: 480, ceiling: true, ground: [[0, 120], [240, 100], [420, 60]], platforms: [[150, 350, 80], [340, 310, 70]], bars: [{ x: 240, y: 220, arms: 2, len: 42, speed: -1.4 }] },
        { w: 420, ceiling: true, stairs: [[120, 410], [160, 370], [200, 330], [240, 370], [280, 410]], bars: [{ x: 60, y: 340, arms: 4, len: 46, speed: 1.6 }] },
        { w: 460, ceiling: true, lifts: [{ x: 180, y: 380, w: 62, dx: 0, dy: -120, period: 3.8 }], enemies: [[360, "koopa"]], bars: [{ x: 320, y: 300, arms: 2, len: 44, speed: 2 }] }
    ]
};

const ENTRY = {
    overworld: { w: 380, platforms: [[220, 350, 120]], blocks: [[250, 240, "question", "coin"]], enemies: [[300, "goomba"]] },
    underground: { w: 360, ceiling: true, blocks: [[140, 240, "question", "coin"], [180, 240, "brick", null]], coins: [[240, 300]] },
    water: { w: 360, ceiling: true, platforms: [[150, 330, 120]], coins: [[180, 280], [180, 320]] },
    sky: { w: 380, ground: [[0, 300]], platforms: [[200, 340, 120]], enemies: [[250, "goomba"]] },
    castle: { w: 380, ceiling: true, bars: [{ x: 240, y: 320, arms: 2, len: 42, speed: 1.4 }] }
};

const ROOM_POOL = [
    {
        key: "coin", label: "金币密室", tip: "按住 ↓ 下蹲，从矮洞里钻过去", width: 1120, gate: { x: 600, w: 220 }, exitX: 980,
        coinRows: [[180, 300, 6], [180, 252, 6], [640, 412, 4], [860, 320, 4]], blocks: []
    },
    {
        key: "vault", label: "砖块密室", tip: "顶开砖块，里面藏着 1UP", width: 1120, gate: { x: 620, w: 200 }, exitX: 960,
        coinRows: [[200, 300, 5], [660, 412, 4]],
        blocks: [[240, 250, "brick", null], [280, 250, "hidden", "oneup"], [320, 250, "brick", "coin", 5], [880, 250, "question", "mushroom"]]
    },
    {
        key: "star", label: "星星密室", tip: "顶出无敌星，8 秒内横冲直撞", width: 1040, gate: { x: 540, w: 200 }, exitX: 900,
        coinRows: [[180, 300, 4], [760, 412, 3]], blocks: [[300, 250, "question", "star"]]
    }
];

/** 1-1 保留手工排布的原版节奏（草地、管道、多金币砖、四台阶 + 旗杆），后面 31 关由小块拼接生成 */
const CLASSIC_1_1 = {
    width: 6200, finishX: 5980, castleX: 6050, ceiling: false,
    ground: [[0, 1100], [1220, 900], [2240, 950], [3310, 900], [4330, 1050], [5500, 700]],
    platforms: [
        [360, 350, 160], [620, 285, 120], [900, 340, 160], [1350, 350, 200], [1630, 290, 120], [1930, 355, 160],
        [2400, 340, 200], [2690, 280, 160], [2900, 350, 120], [3470, 345, 200], [3760, 285, 120], [4020, 350, 160],
        [4490, 340, 160], [4750, 275, 160], [5060, 350, 200], [5650, 340, 160]
    ],
    pipes: [
        [700, 390], [820, 372, "coin"], [1250, 372, null, "coin"], [1840, 386],
        [3040, 386, "vault"], [3330, 372, null, "vault"], [4400, 390],
        [5290, 386, "star"], [5540, 384, null, "star"]
    ],
    blocks: [
        [420, 240, "question", "coin"], [560, 290, "question", "mushroom"], [670, 170, "question", "coin"],
        [870, 220, "question", "coin"], [1440, 240, "brick", null], [1480, 240, "question", "coin"],
        [1520, 240, "brick", null], [1700, 180, "question", "coin"], [2000, 240, "hidden", "oneup"],
        [2460, 230, "question", "mushroom"], [2730, 170, "question", "star"], [3060, 240, "brick", "coin", 5],
        [3530, 230, "question", "coin"], [3790, 170, "question", "flower"], [3900, 290, "brick", "coin", 4],
        [3940, 290, "question", "coin"], [4560, 230, "question", "coin"], [4810, 165, "question", "star"],
        [5120, 240, "question", "coin"], [5710, 220, "question", "flower"]
    ],
    lifts: [
        { x: 1104, y: 414, w: 66, dx: 64, dy: 0, period: 3.4 },
        { x: 2280, y: 372, w: 62, dx: 0, dy: -120, period: 3.8 },
        { x: 3194, y: 414, w: 66, dx: 64, dy: 0, period: 3.2 },
        { x: 4980, y: 372, w: 62, dx: 0, dy: -114, period: 3.6 }
    ],
    enemies: [
        [520, "goomba"], [920, "koopa"], [1400, "goomba"], [2000, "goomba"], [2500, "koopa"], [2900, "goomba"],
        [3500, "goomba"], [3950, "koopa"], [4130, "koopa"], [4560, "goomba"], [4900, "goomba"], [5200, "goomba"],
        [5680, "goomba"]
    ],
    stairs: [[5760, 410], [5800, 370], [5840, 330], [5880, 290]],
    coins: [], bars: [], checkpoints: [80, 2360, 4380]
};

const hits = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

/**
 * 在 [fromX, toX] 里找一个能放下 66 宽管道的位置：实地、左右不挨别的管、管顶上方 62px 无遮挡、
 * 且整段避开城堡火柱的旋转范围——火柱压住管顶时玩家既站不上去也跳不过去，密室直接变死路。
 * 第一轮还要求不压住小怪——乌龟生成坐标被管道盖住时会被管壁挤到另一侧，龟壳还会卡在管脚反复弹回来；
 * 整段都找不到就让位给管道，密室比这点小瑕疵重要。
 */
function findPipeSpot(out, fromX, toX) {
    for (let strict = 1; strict >= 0; strict--) {
        for (let x = Math.round(fromX / 40) * 40; x + 66 <= toX; x += 40) {
            const clear = { x, y: 306, w: 66, h: 66 };
            let ok = true;
            for (const s of out.platforms) if (hits(clear, { x: s[0], y: s[1], w: s[2], h: 26 })) { ok = false; break; }
            if (ok) for (const s of out.blocks) if (hits(clear, { x: s[0], y: s[1], w: 40, h: 40 })) { ok = false; break; }
            if (ok) for (const s of out.stairs) if (hits(clear, { x: s[0], y: s[1], w: 40, h: GROUND - s[1] })) { ok = false; break; }
            if (ok) for (const b of out.bars) {
                const nx = Math.max(clear.x, Math.min(b.x, clear.x + clear.w));
                const ny = Math.max(clear.y, Math.min(b.y, clear.y + clear.h));
                const reach = b.len + 17;
                if ((b.x - nx) ** 2 + (b.y - ny) ** 2 <= reach * reach) { ok = false; break; }
            }
            if (ok) for (const s of out.pipes) if (!(x + 66 + 12 <= s[0] || s[0] + 66 + 12 <= x)) { ok = false; break; }
            if (ok && strict) for (const [ex, kind] of out.enemies) {
                if (kind === "fish") continue;
                const w = kind === "koopa" ? 32 : 34;
                if (!(x + 66 + 24 <= ex || ex + w + 24 <= x)) { ok = false; break; }
            }
            if (!ok) continue;
            if (out.ground.some(g => x >= g[0] && x + 66 <= g[0] + g[1])) return x;
        }
    }
    return null;
}

function stamp(target, piece, cursor, world) {
    const w = piece.w;
    const ground = piece.ground === null ? [] : (piece.ground || [[0, w]]);
    for (const [x0, len] of ground) target.ground.push([cursor + x0, len]);
    for (const [x, y, len] of piece.platforms || []) target.platforms.push([cursor + x, y, len]);
    for (const [x, y, kind, item, coins] of piece.blocks || []) target.blocks.push([cursor + x, y, kind, item, coins]);
    for (const [x, y] of piece.pipes || []) target.pipes.push([cursor + x, y]);
    for (const [x, y] of piece.roomPipes || []) target.roomPipes.push([cursor + x, y]);
    for (const [x, y] of piece.coins || []) target.coins.push([cursor + x, y]);
    for (const [x, y] of piece.stairs || []) target.stairs.push([cursor + x, y]);
    for (const [x, y] of piece.pillars || []) {
        for (let yy = y; yy <= GROUND - 50; yy += 40) target.blocks.push([cursor + x, yy, "brick", null]);
    }
    if (piece.lifts) for (const l of piece.lifts) target.lifts.push({ ...l, x: cursor + l.x });
    if (piece.bars) for (const b of piece.bars) target.bars.push({ ...b, x: cursor + b.x });
    // 越往后的世界敌人越密，同一小块里再补派一只
    const extra = Math.min(2, Math.floor((world - 1) / 3));
    for (const [x, kind] of piece.enemies || []) {
        target.enemies.push([cursor + x, kind]);
        if (extra > 0) {
            const swap = kind === "goomba" ? "koopa" : "goomba";
            target.enemies.push([cursor + Math.max(60, x - 90), kind === "fish" ? "fish" : swap]);
        }
    }
    if (target.theme === "castle" && !piece.bars && world >= 3) {
        target.bars.push({ x: cursor + w / 2, y: 300, arms: 4, len: 46, speed: world % 2 ? 1.6 : -1.6 });
    }
}

/** 检查点必须落在实地上、且不被管道盖住：否则复活点悬在坑上或嵌进管壁，会连续掉命 */
function snapCheckpoints(out, ideal) {
    const inside = (x) => out.ground.some(g => x >= g[0] + 40 && x + 30 <= g[0] + g[1] - 40);
    const onPipe = (x) => out.pipes.some(p => x + 42 > p[0] && p[0] + 78 > x);
    let base = ideal;
    if (!inside(base)) {
        const starts = out.ground.map(g => g[0] + 40).filter(x => x >= 120);
        const behind = starts.filter(x => x < ideal);
        base = behind.length ? Math.max(...behind) : (starts.length ? Math.min(...starts) : 80);
    }
    if (inside(base) && !onPipe(base)) return Math.round(base);
    for (let off = 20; off <= 320; off += 20) {
        for (const x of [base - off, base + off]) {
            if (x >= 120 && inside(x) && !onPipe(x)) return Math.round(x);
        }
    }
    return Math.round(base);
}

function assemble(theme, world, targetOverride) {
    const rng = mulberry32((world * 4 + theme.length) * 7919 + 104729);
    const out = {
        theme, ground: [], platforms: [], blocks: [], pipes: [], roomPipes: [],
        lifts: [], enemies: [], coins: [], stairs: [], bars: [], ceiling: false, width: 0
    };
    const pieces = PIECES[theme];
    stamp(out, ENTRY[theme], out.width, world);
    out.width += ENTRY[theme].w;
    if (ENTRY[theme].ceiling) out.ceiling = true;
    const target = targetOverride || 3400 + world * 90;
    let guard = 0;
    while (out.width < target && guard++ < 40) {
        const piece = pieces[Math.floor(rng() * pieces.length)];
        stamp(out, piece, out.width, world);
        out.width += piece.w;
        if (piece.ceiling) out.ceiling = true;
    }
    return out;
}

/** 王座厅：一段实地入场，桥跨熔岩，库巴在桥上，斧子在对面实地。final 为真时桥后是通关的门，否则接下一段回廊 */
function makeBossArena(out, start, heat, final) {
    const bridge = { x: start + 300, y: 410, w: 420 };
    const land = { x: bridge.x + bridge.w, w: final ? 460 : 520 };
    out.ground.push([start, bridge.x - start], [land.x, land.w]);
    return {
        bridge,
        // 巡逻范围留出桥头与桥尾两段空地：玩家能冲上桥，也有机会从他身后跳过去
        bowser: {
            x: bridge.x + bridge.w - 150,
            min: bridge.x + 96,
            max: bridge.x + bridge.w - 140,
            heat
        },
        axe: { x: land.x + 120, y: GROUND },
        gate: land.x + 190,
        doorX: land.x + 250,
        final,
        width: land.x + land.w
    };
}

/** 两座王座厅之间的回廊，用城堡小块拼一段 */
function stampCorridor(out, cursor, world, rng, count) {
    const pieces = PIECES.castle;
    for (let i = 0; i < count; i++) {
        const piece = pieces[Math.floor(rng() * pieces.length)];
        stamp(out, piece, cursor, world);
        cursor += piece.w;
    }
    out.width = cursor;
    return cursor;
}

/** 8-4 按官方那样连打三场，越往后库巴越凶；其余世界第 4 关只打一场 */
function makeBossRun(out, world, rng) {
    if (out.theme !== "castle" || world !== 8) {
        return [makeBossArena(out, out.width, 1, true)];
    }
    const arenas = [];
    let cursor = out.width;
    [1, 1.35, 1.75].forEach((heat, i) => {
        const arena = makeBossArena(out, cursor, heat, i === 2);
        arenas.push(arena);
        cursor = arena.width;
        if (i < 2) cursor = stampCorridor(out, cursor, world, rng, 2);
    });
    return arenas;
}

export function buildLevels() {
    return Array.from({ length: LEVEL_COUNT }, (_, index) => {
        const world = Math.floor(index / STAGE_COUNT) + 1;
        const stage = (index % STAGE_COUNT) + 1;
        const name = label(index);
        const theme = THEME_MATRIX[world - 1][stage - 1];
        const night = NIGHT_LEVELS.has(name);
        const out = index === 0
            ? Object.assign(JSON.parse(JSON.stringify(CLASSIC_1_1)), { theme, roomPipes: [] })
            : assemble(theme, world, index === LEVEL_COUNT - 1 ? 2400 : 0);

        // 收尾：地面 / 高台用台阶 + 旗杆，地下 / 水底用大门，世界第 4 关是库巴王座厅
        const useFlag = theme === "overworld" || theme === "sky";
        const isBoss = index !== 0 && theme === "castle" && stage === 4;
        let bosses = null;
        if (isBoss) {
            bosses = makeBossRun(out, world, mulberry32(index * 7717 + 13));
            out.width = bosses[bosses.length - 1].width;
        } else if (index !== 0) {
            const pad = useFlag ? 520 : 420;
            const finishX = out.width + (useFlag ? 380 : 300);
            if (useFlag) {
                for (let i = 0; i < 4; i++) out.stairs.push([finishX - 320 + i * 40, 410 - i * 40]);
            }
            out.ground.push([out.width, pad + 240]);
            out.width = finishX + 300;
        }
        const finishX = bosses ? bosses[bosses.length - 1].doorX : (out.finishX || out.width - 220);

        // 密室：小块自带的可进入管先登记，再补抽一到两处落点；找不到落点就退回普通管道
        const rooms = {};
        for (const rp of out.roomPipes) out.pipes.push(rp);
        const slots = out.roomPipes.slice(0, 2);
        if (index !== 0) {
            for (let i = slots.length; i < 2; i++) {
                const x = findPipeSpot(out, i === 0 ? 480 : Math.round(finishX * 0.45), i === 0 ? finishX - 820 : finishX - 660);
                if (x === null) continue;
                const pipe = [x, 372];
                out.pipes.push(pipe);
                slots.push(pipe);
            }
            for (const [i, entry] of slots.entries()) {
                const spec = ROOM_POOL[(index + i) % ROOM_POOL.length];
                const exitX = findPipeSpot(out, entry[0] + 420, Math.min(entry[0] + 1000, finishX - 520));
                if (exitX === null) continue;
                out.pipes.push([exitX, 372, null, spec.key]);
                entry[2] = spec.key;
                rooms[spec.key] = spec;
            }
        } else {
            for (const spec of ROOM_POOL) rooms[spec.key] = spec;
        }

        // 隐藏传送区：一根藏起来的管道进「传送区」，里面几条管各通向后面的世界
        let warpRoom = null;
        if (WARP_TARGETS[name]) {
            const x = findPipeSpot(out, finishX - 1600, finishX - 900);
            if (x !== null) {
                out.pipes.push([x, 372, "warp"]);
                warpRoom = {
                    key: "warp", label: "传送区", tip: "挑一条管道，直接跳到更后面的世界",
                    width: 1120, gate: { x: 620, w: 200 }, exitX: 0,
                    coinRows: [[180, 300, 4]], blocks: [], warps: WARP_TARGETS[name]
                };
            }
        }

        const checkpoints = out.checkpoints
            ? out.checkpoints
            : [80, snapCheckpoints(out, Math.round(finishX * 0.42)), snapCheckpoints(out, Math.round(finishX * 0.76))];
        return {
            index, world, stage, name, theme, night,
            palette: night ? PALETTES.night : PALETTES[theme],
            width: out.width, finishX, castleX: out.castleX || finishX + 70,
            finish: isBoss ? "boss" : (useFlag ? "flag" : "door"),
            bosses,
            swim: theme === "water",
            lava: theme === "castle",
            ceiling: out.ceiling,
            ground: out.ground, platforms: out.platforms, blocks: out.blocks,
            pipes: out.pipes, lifts: out.lifts, stairs: out.stairs,
            enemies: out.enemies, coins: out.coins, bars: out.bars,
            rooms, warpRoom, checkpoints,
            warps: WARP_TARGETS[name] || null
        };
    });
}

export const LEVELS = buildLevels();
