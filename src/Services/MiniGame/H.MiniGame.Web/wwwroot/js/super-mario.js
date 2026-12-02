const WIDTH = 960;
const HEIGHT = 540;
const GROUND = 450;
const WORLD_WIDTH = 6200;
const FINISH_X = 5980;
const CASTLE_X = 6050;
const GRAVITY = 1750;
const JUMP_V = -610;
const PLAYER_W = 30;

// 站立 / 下蹲两套碰撞高度：大马里奥下蹲后刚好能钻进密室的 52px 矮洞
const H_SMALL = 42;
const H_SMALL_DUCK = 30;
const H_BIG = 62;
const H_BIG_DUCK = 40;
const TUNNEL_CLEAR = 52;

// 像素心（7×6 个「1」格），画布 HUD 用它表示剩余生命
const HEART = ["0110110", "1111111", "1111111", "0111110", "0011100", "0001000"];

// 连续踩踏 / 无敌冲撞的分数阶梯，超过 8 段给 1UP（原作同款）
const STOMP_SCORES = [100, 200, 400, 800, 1000, 2000, 4000, 8000];

const PRESETS = {
    "简单": { lives: 5, time: 240, speed: 215, enemySpeed: 34, enemyCount: 7, lasers: false },
    "中等": { lives: 3, time: 180, speed: 250, enemySpeed: 50, enemyCount: 10, lasers: false },
    "挑战": { lives: 3, time: 150, speed: 285, enemySpeed: 76, enemyCount: 13, lasers: true }
};

const GROUND_SEGMENTS = [
    [0, 1100], [1220, 900], [2240, 950], [3310, 900], [4330, 1050], [5500, 700]
];

const PLATFORMS = [
    [360, 350, 160], [620, 285, 120], [900, 340, 160],
    [1350, 350, 200], [1630, 290, 120], [1930, 355, 160],
    [2400, 340, 200], [2690, 280, 160], [2900, 350, 120],
    [3470, 345, 200], [3760, 285, 120], [4020, 350, 160],
    [4490, 340, 160], [4750, 275, 160], [5060, 350, 200],
    [5650, 340, 160]
];

/**
 * 管道。room 非空表示可按住 ↓ 进入的传送管，exitOf 表示某间密室的落点。
 * 管口上方 62px 内不能有平台，否则大马里奥站不上去（管道顶是唯一的入口判定区）。
 */
const PIPES = [
    { x: 700, y: 390 },
    { x: 820, y: 372, room: "coin" },
    { x: 1250, y: 372, exitOf: "coin" },
    { x: 1840, y: 386 },
    { x: 3040, y: 386, room: "vault" },
    { x: 3330, y: 372, exitOf: "vault" },
    { x: 4400, y: 390 },
    { x: 5290, y: 386, room: "star" },
    { x: 5540, y: 384, exitOf: "star" }
];

/** [x, y, kind, item] —— kind: question / brick / hidden；落在平台上方的块都留够了大马里奥的净空 */
const BLOCKS = [
    [420, 240, "question", "coin"],
    [560, 290, "question", "mushroom"],
    [670, 170, "question", "coin"],
    [870, 220, "question", "coin"],
    [1440, 240, "brick", null],
    [1480, 240, "question", "coin"],
    [1520, 240, "brick", null],
    [1700, 180, "question", "coin"],
    [2000, 240, "hidden", "oneup"],
    [2460, 230, "question", "mushroom"],
    [2730, 170, "question", "star"],
    [3060, 240, "brick", null],
    [3530, 230, "question", "coin"],
    [3790, 170, "question", "mushroom"],
    [3900, 290, "brick", null],
    [3940, 290, "question", "coin"],
    [4560, 230, "question", "coin"],
    [4810, 165, "question", "star"],
    [5120, 240, "question", "coin"],
    [5710, 220, "question", "mushroom"]
];

/** [x, min, max, kind] —— kind: goomba / koopa；巡逻区间避开管道、深坑与阶梯 */
const ENEMY_DEFS = [
    [520, 430, 660, "goomba"],
    [920, 900, 1000, "koopa"],
    [1400, 1360, 1560, "goomba"],
    [2000, 1930, 2080, "goomba"],
    [2500, 2420, 2620, "koopa"],
    [2900, 2820, 2995, "goomba"],
    [3500, 3430, 3620, "goomba"],
    [3950, 3900, 4015, "koopa"],
    [4130, 4130, 4195, "koopa"],
    [4560, 4480, 4660, "goomba"],
    [4900, 4830, 5020, "goomba"],
    [5200, 5140, 5250, "goomba"],
    [5680, 5620, 5760, "goomba"]
];

// 终点前的四级台阶，原作 1-1 的经典收尾
const STAIRS = [
    [5820, 410], [5860, 370], [5900, 330], [5940, 290]
];

const LASER_PATHS = [
    [280, 150, 650, 430], [600, 120, 980, 430], [940, 160, 1320, 430],
    [1280, 110, 1660, 430], [1640, 150, 2020, 430], [2000, 120, 2380, 430],
    [2380, 160, 2760, 430], [2760, 110, 3140, 430], [3140, 150, 3520, 430],
    [3520, 120, 3900, 430], [3900, 160, 4280, 430], [4300, 110, 4680, 430],
    [4680, 150, 5060, 430], [5060, 120, 5440, 430], [5440, 160, 5820, 430],
    [5800, 110, 6160, 430]
];

/** 管道另一头的密室：只有金币 / 砖墙 / 无敌星三种奖励房，没有敌人 */
const ROOMS = {
    coin: {
        label: "金币密室",
        width: 1120,
        tip: "按住 ↓ 下蹲，从矮洞里钻过去",
        gate: { x: 600, w: 220 },
        exitX: 980,
        coinRows: [[180, 300, 6], [180, 252, 6], [640, 412, 4], [860, 320, 4]],
        blocks: []
    },
    vault: {
        label: "砖块密室",
        width: 1120,
        tip: "顶开砖块，里面藏着 1UP",
        gate: { x: 620, w: 200 },
        exitX: 960,
        coinRows: [[200, 300, 5], [660, 412, 4]],
        blocks: [
            [240, 250, "brick", null],
            [280, 250, "hidden", "oneup"],
            [320, 250, "brick", null],
            [880, 250, "question", "mushroom"]
        ]
    },
    star: {
        label: "星星密室",
        width: 1040,
        tip: "顶出无敌星，8 秒内横冲直撞",
        gate: { x: 540, w: 200 },
        exitX: 900,
        coinRows: [[180, 300, 4], [760, 412, 3]],
        blocks: [[300, 250, "question", "star"]]
    }
};

export function createSuperMario(canvas, options, callback) {
    const ctx = canvas.getContext("2d", { alpha: false });
    if (!ctx) throw new Error("当前浏览器不支持 Canvas 2D。");

    const difficulty = Object.hasOwn(PRESETS, options.difficulty) ? options.difficulty : "中等";
    const preset = PRESETS[difficulty];
    let reducedMotion = Boolean(options.reducedMotion);
    let disposed = false;
    let animationId = 0;
    let lastFrame = performance.now();
    let lastPush = 0;
    let visualTime = 0;
    let camera = 0;
    let shake = 0;
    let solids = [];
    let coinDefs = [];
    let coins = [];
    let enemies = [];
    let items = [];
    let lasers = [];
    let particles = [];
    let checkpointIndex = 0;
    let inRoom = null;
    let savedMain = null;
    let mainProgressX = 0;
    let warp = null;
    let win = null;
    let flagRise = 0;
    const checkpoints = [
        { x: 80, y: GROUND },
        { x: 2360, y: GROUND },
        { x: 4380, y: GROUND }
    ];
    const input = { left: false, right: false, jump: false, run: false, down: false };
    let player;
    let game;

    const overlap = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
    const worldRight = () => (inRoom ? inRoom.width : WORLD_WIDTH);
    const clampCamera = (x) => Math.max(0, Math.min(worldRight() - WIDTH, x));
    const addCoin = (x, y) => coinDefs.push({ x, y, w: 20, h: 28 });

    function pushBlock(x, y, kind, item) {
        const block = { x, y, w: 40, h: 40, type: kind, used: false, bump: 0, item: item || "coin" };
        solids.push(block);
        return block;
    }

    function pushPipe(x, y, opts) {
        solids.push({
            x, y, w: 66, h: GROUND - y, type: "pipe",
            room: opts.room || null, exitOf: opts.exitOf || null
        });
    }

    function buildLevel() {
        solids = [];
        coinDefs = [];
        enemies = [];
        items = [];
        lasers = [];

        for (const [x, w] of GROUND_SEGMENTS) solids.push({ x, y: GROUND, w, h: 100, type: "ground" });

        for (const [x, y, w] of PLATFORMS) {
            solids.push({ x, y, w, h: 26, type: "platform" });
            for (let cx = x + 28; cx < x + w - 15; cx += 42) addCoin(cx, y - 32);
        }

        for (const pipe of PIPES) pushPipe(pipe.x, pipe.y, pipe);
        for (const [x, y, kind, item] of BLOCKS) pushBlock(x, y, kind, item);
        for (const [x, y] of STAIRS) solids.push({ x, y, w: 40, h: GROUND - y, type: "stone" });

        for (let x = 170; x < FINISH_X - 100; x += 145) {
            const coin = { x: x - 10, y: 397, w: 20, h: 28 };
            if (!solids.some(s => overlap(coin, s))) coinDefs.push(coin);
        }

        for (const [start, end] of [[1100, 1220], [2120, 2240], [3190, 3310], [4210, 4330], [5380, 5500]]) {
            for (let i = 1; i <= 4; i++) {
                coinDefs.push({
                    x: start + (end - start) * i / 5 - 10,
                    y: 385 - Math.sin(i / 5 * Math.PI) * 52,
                    w: 20, h: 28
                });
            }
        }

        for (const [x, min, max, kind] of ENEMY_DEFS) {
            const h = kind === "koopa" ? 44 : 28;
            enemies.push({
                x, y: GROUND - h, w: kind === "koopa" ? 32 : 34, h,
                min, max, dir: x % 2 === 0 ? -1 : 1, rest: 0,
                kind, state: "walk", timer: 0, alive: true
            });
        }

        enemies = enemies.slice(0, preset.enemyCount).map(e => ({ ...e }));
        lasers = LASER_PATHS.map((p, i) => ({ x1: p[0], y1: p[1], x2: p[2], y2: p[3], offset: i * 0.37 }));
    }

    function buildRoom(id) {
        const spec = ROOMS[id];
        inRoom = { id, label: spec.label, width: spec.width, tip: spec.tip };
        solids = [];
        coins = [];
        enemies = [];
        items = [];

        solids.push({ x: -80, y: GROUND, w: spec.width + 160, h: 100, type: "ground" });
        solids.push({ x: 0, y: 110, w: spec.width, h: 80, type: "stone" });
        solids.push({ x: -80, y: 110, w: 80, h: GROUND - 110, type: "stone" });
        solids.push({ x: spec.width, y: 110, w: 80, h: GROUND - 110, type: "stone" });
        // 封顶的石门：只留下 TUNNEL_CLEAR 高的矮洞，大马里奥必须下蹲
        solids.push({
            x: spec.gate.x, y: 190, w: spec.gate.w,
            h: GROUND - TUNNEL_CLEAR - 190, type: "stone"
        });

        solids.push({ x: 60, y: 390, w: 66, h: GROUND - 390, type: "pipe", room: null, exitOf: null, arrival: true });
        solids.push({ x: spec.exitX, y: 390, w: 66, h: GROUND - 390, type: "pipe", room: "back", exitOf: null });

        for (const [x, y, kind, item] of spec.blocks) pushBlock(x, y, kind, item);
        for (const [startX, y, count] of spec.coinRows) {
            for (let i = 0; i < count; i++) addCoin(startX + i * 45, y);
        }
        coins = coinDefs.map(c => ({ ...c, collected: false }));
        coinDefs = [];
    }

    function respawn() {
        const point = checkpoints[checkpointIndex];
        player = {
            x: point.x, y: point.y - H_SMALL, w: PLAYER_W, h: H_SMALL,
            vx: 0, vy: 0, grounded: true, facing: 1,
            coyote: 0.1, jumpBuffer: 0, invincible: 0,
            big: false, ducking: false, star: 0, groundSolid: null, pipeHold: 0, hidden: false
        };
        camera = clampCamera(player.x - 280);
    }

    function reset(startNow) {
        inRoom = null;
        savedMain = null;
        warp = null;
        win = null;
        flagRise = 0;
        mainProgressX = 0;
        checkpointIndex = 0;
        buildLevel();
        coins = coinDefs.map(c => ({ ...c, collected: false }));
        coinDefs = [];
        particles = [];
        shake = 0;
        visualTime = 0;
        camera = 0;
        clearInput();
        respawn();
        game = {
            status: startNow ? "playing" : "ready",
            score: 0,
            coins: 0,
            lives: preset.lives,
            time: preset.time,
            elapsed: 0,
            defeated: 0,
            combo: 0,
            message: "",
            messageTime: 0
        };
        pushState(true);
    }

    function clearInput() {
        input.left = false;
        input.right = false;
        input.jump = false;
        input.run = false;
        input.down = false;
    }

    function showMessage(text, seconds = 2) {
        game.message = text;
        game.messageTime = seconds;
    }

    function start() {
        if (game.status !== "ready") return;
        game.status = "playing";
        lastFrame = performance.now();
        pushState(true);
    }

    function restart(startNow = true) {
        reset(startNow);
        lastFrame = performance.now();
    }

    function togglePause() {
        if (game.status === "playing") {
            game.status = "paused";
            clearInput();
        } else if (game.status === "paused") {
            game.status = "playing";
            lastFrame = performance.now();
        } else {
            return;
        }
        pushState(true);
    }

    function setInput(action, pressed) {
        if (!Object.hasOwn(input, action)) return;
        if (pressed && game.status === "ready" && action !== "run") start();
        if (action === "jump" && pressed && !input.jump && game.status === "playing") player.jumpBuffer = 0.14;
        if (action === "jump" && !pressed && player.vy < -210) player.vy *= 0.55;
        input[action] = Boolean(pressed);
    }

    function pulse(action) {
        setInput(action, true);
        window.setTimeout(() => setInput(action, false), 140);
    }

    /** 碰撞盒高度切换：以下沿为锚点，头顶被挡住就保持原样（钻洞后站着起不来） */
    function targetHeight() {
        if (player.ducking) return player.big ? H_BIG_DUCK : H_SMALL_DUCK;
        return player.big ? H_BIG : H_SMALL;
    }

    function applyStature() {
        const want = targetHeight();
        if (want === player.h) return true;
        const bottom = player.y + player.h;
        const previousH = player.h;
        player.h = want;
        player.y = bottom - want;
        if (solids.some(s => overlap(player, s))) {
            player.h = previousH;
            player.y = bottom - previousH;
            return false;
        }
        return true;
    }

    function requestDuck(on) {
        if (player.ducking === on) return;
        const previous = player.ducking;
        player.ducking = on;
        if (!applyStature()) player.ducking = previous;
    }

    function becomeBig() {
        const bottom = player.y + player.h;
        player.big = true;
        if (!applyStature()) {
            player.big = false;
            player.y = bottom - player.h;
            game.score += 1000;
            showMessage("头顶被挡住，先拿到 1000 分", 2);
            return;
        }
        game.score += 1000;
        showMessage("超级形态！可以钻矮洞、顶碎砖块", 2.4);
        shake = reducedMotion ? 0 : 0.18;
        addParticles(player.x + 15, player.y + player.h / 2, "#ff8f6b", 16, 200);
    }

    function shrink() {
        if (!player.big) return false;
        player.big = false;
        requestDuck(false);
        applyStature();
        player.invincible = 2.4;
        showMessage("缩小了，小心再来一下", 2);
        addParticles(player.x + 15, player.y + player.h / 2, "#ff6b5f", 14, 210);
        return true;
    }

    function laserPhase(laser) {
        return (game.elapsed + laser.offset) % 4.8;
    }

    function laserState(laser) {
        const phase = laserPhase(laser);
        if (phase < 0.9) return "warning";
        if (phase < 2) return "active";
        return "idle";
    }

    function segmentHitsRect(x1, y1, x2, y2, rect, padding = 7) {
        const minX = rect.x - padding;
        const maxX = rect.x + rect.w + padding;
        const minY = rect.y - padding;
        const maxY = rect.y + rect.h + padding;
        const dx = x2 - x1;
        const dy = y2 - y1;
        let tMin = 0;
        let tMax = 1;
        const p = [-dx, dx, -dy, dy];
        const q = [x1 - minX, maxX - x1, y1 - minY, maxY - y1];
        for (let i = 0; i < 4; i++) {
            if (p[i] === 0) {
                if (q[i] < 0) return false;
                continue;
            }
            const t = q[i] / p[i];
            if (p[i] < 0) tMin = Math.max(tMin, t);
            else tMax = Math.min(tMax, t);
            if (tMin > tMax) return false;
        }
        return true;
    }

    function addParticles(x, y, color, count = 8, force = 150) {
        const amount = reducedMotion ? Math.min(3, count) : count;
        for (let i = 0; i < amount; i++) {
            particles.push({
                x, y,
                vx: (Math.random() - 0.5) * force * 2,
                vy: -Math.random() * force - 30,
                life: 0.45 + Math.random() * 0.4,
                maxLife: 0.85,
                color,
                size: 3 + Math.random() * 4
            });
        }
    }

    function updateParticles(dt) {
        for (const p of particles) {
            p.life -= dt;
            p.x += p.vx * dt;
            p.y += p.vy * dt;
            p.vy += 520 * dt;
        }
        particles = particles.filter(p => p.life > 0);
    }

    function finish(won) {
        if (game.status !== "playing") return;
        game.status = won ? "won" : "lost";
        warp = null;
        win = null;
        clearInput();
        const progress = Math.min(100, Math.round(progressX() / FINISH_X * 100));
        if (won) {
            game.score += 2000 + Math.floor(game.time) * 10 + game.lives * 200;
            addParticles(player.x + 15, player.y, "#ffd83d", 70, 330);
            addParticles(player.x + 15, player.y, "#4cd97b", 45, 280);
        }
        const detail = `金币 ${game.coins} · 击败 ${game.defeated} · 进度 ${progress}%`;
        pushState(true);
        Promise.resolve(callback.invokeMethodAsync("OnGameFinished", {
            Score: game.score,
            Result: won ? "win" : "lose",
            Detail: detail,
            DurationSeconds: Math.floor(game.elapsed)
        })).catch(() => {});
    }

    function progressX() {
        return inRoom ? mainProgressX : player.x;
    }

    function damage() {
        if (player.invincible > 0 || player.star > 0 || game.status !== "playing") return;
        if (shrink()) {
            pushState(true);
            return;
        }
        game.lives--;
        player.invincible = 2.2;
        player.star = 0;
        shake = reducedMotion ? 0 : 0.32;
        addParticles(player.x + 15, player.y + 20, "#ff6b5f", 12, 190);
        if (game.lives <= 0) {
            finish(false);
            return;
        }
        showMessage("损失一条生命，返回最近检查点", 2.4);
        respawn();
        pushState(true);
    }

    /** 连踩加分：100 → 200 → 400 …→ 8000，再多踩一段给 1UP（原作同款） */
    function awardStomp() {
        if (game.combo >= STOMP_SCORES.length) {
            game.combo = 0;
            grantLife("连续踩踏，额外生命！");
            return;
        }
        game.score += STOMP_SCORES[game.combo];
        game.combo++;
    }

    function grantLife(text) {
        game.lives++;
        showMessage(text, 2.4);
        addParticles(player.x + 15, player.y, "#4cd97b", 16, 220);
    }

    function collectCoin(coin) {
        coin.collected = true;
        game.coins++;
        game.score += 100;
        addParticles(coin.x + 10, coin.y + 12, "#ffd83d", 7, 130);
        if (game.coins >= 100) {
            game.coins -= 100;
            grantLife("集满 100 枚金币，额外生命！");
        }
    }

    function hitBlock(block) {
        if (block.bump > 0 || block.used) return;
        block.bump = 0.2;
        block.used = true;
        // 隐藏砖顶开才显形，里面必定是 1UP
        if (block.type === "hidden") {
            block.type = "question";
            block.item = "oneup";
            showMessage("发现了隐藏砖", 2);
        }
        if (block.item === "coin") {
            collectCoin({ x: block.x + 10, y: block.y - 26, w: 20, h: 28, collected: false });
            return;
        }
        spawnItem(block.item, block);
    }

    function breakBrick(block) {
        block.broken = true;
        const at = solids.indexOf(block);
        if (at >= 0) solids.splice(at, 1);
        game.score += 50;
        const color = inRoom ? "#6f7fae" : "#c07a41";
        for (let i = 0; i < 4; i++) {
            particles.push({
                x: block.x + (i % 2) * 22, y: block.y + (i < 2 ? 0 : 18),
                vx: (i % 2 === 0 ? -1 : 1) * (90 + Math.random() * 60),
                vy: -260 - Math.random() * 90,
                life: 0.8, maxLife: 0.85, color, size: 9
            });
        }
    }

    function spawnItem(type, block) {
        items.push({
            type, x: block.x + 5, y: block.y, w: 30, h: 30,
            vx: type === "star" ? 130 : 90,
            vy: 0, emerge: 0.34, gone: false
        });
    }

    function updateItems(dt) {
        for (const it of items) {
            if (it.emerge > 0) {
                it.emerge -= dt;
                it.y -= 90 * dt;
                continue;
            }
            it.x += it.vx * dt;
            for (const s of solids) {
                if (!overlap(it, s)) continue;
                it.x = it.vx > 0 ? s.x - it.w : s.x + s.w;
                it.vx = -it.vx;
            }
            const previousBottom = it.y + it.h;
            it.vy = Math.min(880, it.vy + GRAVITY * dt);
            it.y += it.vy * dt;
            for (const s of solids) {
                if (!overlap(it, s)) continue;
                if (it.vy >= 0 && previousBottom <= s.y + 8) {
                    it.y = s.y - it.h;
                    it.vy = it.type === "star" ? -430 : 0;
                } else if (it.vy < 0) {
                    it.y = s.y + s.h;
                    it.vy = 0;
                }
            }
            if (it.y > HEIGHT + 60) it.gone = true;
            if (overlap(player, it)) takeItem(it);
        }
        items = items.filter(i => !i.gone);
    }

    function takeItem(it) {
        it.gone = true;
        if (it.type === "mushroom") {
            if (player.big) {
                game.score += 1000;
                showMessage("已是超级形态，蘑菇折算 1000 分", 2);
            } else {
                becomeBig();
            }
        } else if (it.type === "star") {
            player.star = 8;
            player.invincible = 0;
            game.score += 1000;
            showMessage("无敌星！横冲直撞 8 秒", 2.4);
        } else if (it.type === "oneup") {
            grantLife("找到 1UP 蘑菇，生命 +1");
        }
    }

    function updateHorizontal(dt) {
        const direction = Number(input.right) - Number(input.left);
        const maxSpeed = preset.speed * (input.run ? 1.24 : 1) * (player.ducking ? 0.34 : 1);
        const targetSpeed = direction * maxSpeed;
        const acceleration = player.grounded ? 1650 : 1150;
        if (direction !== 0) {
            player.vx += Math.sign(targetSpeed - player.vx) * Math.min(Math.abs(targetSpeed - player.vx), acceleration * dt);
            player.facing = direction;
        } else {
            const friction = (player.grounded ? (player.ducking ? 2400 : 1900) : 260) * dt;
            player.vx = Math.abs(player.vx) <= friction ? 0 : player.vx - Math.sign(player.vx) * friction;
        }
    }

    /**
     * 横向推进后按「位移最小」的阻挡面收口；用绝对坐标，已经嵌进墙体时也能被推回来。
     * 判定盒上下各内缩 2px：站在管顶/平台上时重力会让人每帧下沉不到 1px，
     * 直接用实体盒会把人当成撞墙横向推出去，结果就是按住方向键时永远站不住管道。
     */
    function resolveHorizontal(dt) {
        player.x += player.vx * dt;
        const probe = { x: player.x, y: player.y + 2, w: player.w, h: player.h - 4 };
        let blocked = null;
        for (const s of solids) {
            if (!overlap(probe, s)) continue;
            if (player.vx > 0) {
                const nx = s.x - player.w;
                if (blocked === null || nx > blocked) blocked = nx;
            } else if (player.vx < 0) {
                const nx = s.x + s.w;
                if (blocked === null || nx < blocked) blocked = nx;
            }
        }
        if (blocked !== null) {
            player.x = blocked;
            player.vx = 0;
        }
        player.x = Math.max(0, Math.min(worldRight() - player.w, player.x));
    }

    function resolveVertical(dt) {
        const previousBottom = player.y + player.h;
        player.vy = Math.min(900, player.vy + GRAVITY * dt);
        player.y += player.vy * dt;
        player.grounded = false;
        player.groundSolid = null;

        if (player.vy >= 0) {
            let best = null;
            for (const s of solids) {
                if (!overlap(player, s) || previousBottom > s.y + 9) continue;
                if (best === null || s.y < best.y) best = s;
            }
            if (best) {
                player.y = best.y - player.h;
                player.vy = 0;
                player.grounded = true;
                player.groundSolid = best;
            }
            return;
        }

        let best = null;
        for (const s of solids) {
            if (!overlap(player, s)) continue;
            if (best === null || s.y + s.h > best.y + best.h) best = s;
        }
        if (!best) return;
        player.y = best.y + best.h;
        player.vy = 0;
        if (best.type === "question" || best.type === "hidden") hitBlock(best);
        else if (best.type === "brick") {
            if (player.big) breakBrick(best);
            else best.bump = 0.2;
        } else best.bump = 0.16;
    }

    function tryEnterPipe(dt) {
        const pipe = player.groundSolid;
        const centered = pipe && Math.abs(player.x + player.w / 2 - (pipe.x + pipe.w / 2)) <= 18;
        if (!pipe || !pipe.room || !input.down || !player.grounded || !centered) {
            player.pipeHold = 0;
            return false;
        }
        player.pipeHold += dt;
        if (player.pipeHold < 0.42) return false;
        requestDuck(false);
        warp = { phase: "sink", t: 0, pipe, speed: (player.h + 22) / 0.42 };
        clearInput();
        return true;
    }

    function swapWarpWorld() {
        const dest = warp.pipe.room === "back" ? exitRoom() : enterRoom(warp.pipe.room);
        warp.pipe = dest;
        warp.phase = "raise";
        warp.t = 0;
        warp.speed = (player.h + 12) / 0.4;
        player.x = dest.x + dest.w / 2 - player.w / 2;
        player.y = dest.y + 12;
        player.vx = 0;
        player.vy = 0;
        player.grounded = false;
        player.groundSolid = null;
    }

    /** 进密室：把主场景整套实体收起来，出来时原样还回去 */
    function enterRoom(id) {
        savedMain = { solids, coins, enemies, items, checkpointIndex };
        buildRoom(id);
        showMessage(`${inRoom.label} · ${inRoom.tip}`, 3.4);
        return solids.find(s => s.arrival);
    }

    function exitRoom() {
        const main = savedMain;
        const id = inRoom.id;
        solids = main.solids;
        coins = main.coins;
        enemies = main.enemies;
        items = main.items;
        checkpointIndex = main.checkpointIndex;
        inRoom = null;
        savedMain = null;
        const back = solids.find(s => s.exitOf === id);
        mainProgressX = Math.max(mainProgressX, back.x);
        addParticles(back.x + 33, back.y - 10, "#9fe0b0", 12, 160);
        showMessage("从管道钻回地面，继续前进", 2.4);
        return back;
    }

    function updateWarp(dt) {
        warp.t += dt;
        if (warp.phase === "sink") {
            player.y += warp.speed * dt;
            if (warp.t >= 0.42) {
                warp.phase = "wipe";
                warp.t = 0;
            }
            return;
        }
        if (warp.phase === "wipe") {
            if (warp.t >= 0.22) swapWarpWorld();
            return;
        }
        player.y -= warp.speed * dt;
        const top = warp.pipe.y - player.h;
        if (player.y <= top) {
            player.y = top;
            player.grounded = true;
            player.groundSolid = warp.pipe;
            warp = null;
        }
    }

    function updatePlayer(dt) {
        player.invincible = Math.max(0, player.invincible - dt);
        player.star = Math.max(0, player.star - dt);
        player.jumpBuffer = Math.max(0, player.jumpBuffer - dt);
        player.coyote = player.grounded ? 0.1 : Math.max(0, player.coyote - dt);

        requestDuck(input.down && player.grounded);

        if (player.jumpBuffer > 0 && player.coyote > 0 && !player.ducking) {
            player.vy = JUMP_V;
            player.grounded = false;
            player.groundSolid = null;
            player.coyote = 0;
            player.jumpBuffer = 0;
            addParticles(player.x + 15, player.y + player.h, "#e8d7b5", 4, 65);
        }

        updateHorizontal(dt);
        resolveHorizontal(dt);
        resolveVertical(dt);
        if (!inRoom && player.x > mainProgressX) mainProgressX = player.x;

        if (tryEnterPipe(dt)) return;
        if (player.y > HEIGHT + 70) damage();
    }

    function updateEnemies(dt) {
        for (const enemy of enemies) {
            if (!enemy.alive) continue;
            if (enemy.state === "squash") {
                enemy.timer -= dt;
                if (enemy.timer <= 0) enemy.alive = false;
                continue;
            }
            const speed = enemy.state === "slide" ? 430 : preset.enemySpeed;
            enemy.x += enemy.dir * speed * dt;
            if (enemy.state === "slide") {
                for (const s of solids) {
                    if (!overlap(enemy, s)) continue;
                    enemy.x = enemy.dir > 0 ? s.x - enemy.w : s.x + s.w;
                    enemy.dir = -enemy.dir;
                    shake = reducedMotion ? 0 : Math.max(shake, 0.1);
                }
                for (const other of enemies) {
                    if (other === enemy || !other.alive || other.state === "squash") continue;
                    if (!overlap(enemy, other)) continue;
                    killEnemy(other);
                }
            } else {
                if (enemy.x <= enemy.min) {
                    enemy.x = enemy.min;
                    enemy.dir = 1;
                } else if (enemy.x >= enemy.max) {
                    enemy.x = enemy.max;
                    enemy.dir = -1;
                }
            }
            if (enemy.rest > 0) enemy.rest -= dt;
            if (enemy.state === "shell") {
                enemy.timer += dt;
                if (enemy.timer > 5) reviveKoopa(enemy);
            }
            if (!overlap(player, enemy)) continue;
            handleEnemyTouch(enemy, dt);
        }
    }

    function reviveKoopa(enemy) {
        enemy.state = "walk";
        enemy.h = 44;
        enemy.y = GROUND - enemy.h;
        enemy.timer = 0;
    }

    function shellify(enemy) {
        enemy.state = "shell";
        enemy.timer = 0;
        enemy.rest = 0.6;
        enemy.h = 24;
        enemy.y = GROUND - enemy.h;
    }

    function handleEnemyTouch(enemy, dt) {
        if (player.star > 0) {
            killEnemy(enemy);
            return;
        }
        const falling = player.vy > 60;
        const cameFromAbove = falling && player.y + player.h - player.vy * dt <= enemy.y + 14;
        if (!cameFromAbove) {
            if (enemy.state === "shell" && enemy.rest <= 0) kickShell(enemy);
            else if (enemy.state !== "shell") damage();
            return;
        }
        player.y = enemy.y - player.h;
        if (enemy.kind === "goomba") {
            enemy.state = "squash";
            enemy.timer = 0.36;
            player.vy = -390;
            game.defeated++;
            awardStomp();
            addParticles(enemy.x + 17, enemy.y + 12, "#9a5b35", 10, 150);
            return;
        }
        if (enemy.state === "walk") {
            shellify(enemy);
            player.vy = -390;
            game.defeated++;
            awardStomp();
            addParticles(enemy.x + 16, enemy.y + 10, "#4cd97b", 9, 150);
            showMessage("踩出龟壳，再碰一下就踢飞", 2.2);
        } else {
            shellify(enemy);
            player.vy = -240;
        }
    }

    function kickShell(enemy) {
        enemy.state = "slide";
        enemy.timer = 0;
        enemy.dir = player.x + player.w / 2 < enemy.x + enemy.w / 2 ? 1 : -1;
        player.invincible = Math.max(player.invincible, 0.3);
        game.score += 400;
        addParticles(enemy.x + 12, enemy.y + 10, "#8ce0a0", 8, 200);
        showMessage("龟壳发射！", 1.4);
    }

    function killEnemy(enemy) {
        if (enemy.state === "squash") return;
        enemy.state = "squash";
        enemy.timer = 0.3;
        game.defeated++;
        awardStomp();
        addParticles(enemy.x + enemy.w / 2, enemy.y + 10, "#ffd83d", 12, 220);
    }

    function updateCoins() {
        for (const coin of coins) {
            if (!coin.collected && overlap(player, coin)) collectCoin(coin);
        }
    }

    function updateLasers() {
        if (!preset.lasers || inRoom || player.invincible > 0 || player.star > 0) return;
        for (const laser of lasers) {
            if (laserState(laser) !== "active") continue;
            if (segmentHitsRect(laser.x1, laser.y1, laser.x2, laser.y2, player)) {
                damage();
                break;
            }
        }
    }

    function startWin() {
        const top = GROUND - 210;
        const bottom = GROUND - player.h;
        const ratio = 1 - Math.min(1, Math.max(0, (player.y - top) / Math.max(1, bottom - top)));
        game.score += 500 + Math.round(ratio * 4500);
        win = { phase: "pole", t: 0, bottom, slideFrom: Math.max(top, player.y) };
        player.x = FINISH_X - player.w + 10;
        player.vx = 0;
        player.vy = 0;
        player.ducking = false;
        applyStature();
        flagRise = 0;
        clearInput();
        showMessage("抓住旗杆！", 1.6);
    }

    function updateWin(dt) {
        if (win.phase === "pole") {
            player.y = Math.min(win.bottom, player.y + 250 * dt);
            flagRise = Math.min(1, (player.y - win.slideFrom) / Math.max(1, win.bottom - win.slideFrom));
            if (player.y >= win.bottom) {
                win.phase = "hop";
                win.t = 0;
                addParticles(player.x + 15, GROUND, "#e8d7b5", 8, 120);
            }
            return;
        }
        if (win.phase === "hop") {
            win.t += dt;
            if (win.t >= 0.26) {
                win.phase = "walk";
                player.facing = 1;
            }
            return;
        }
        if (win.phase === "walk") {
            player.y = GROUND - player.h;
            player.grounded = true;
            player.vx = 150;
            player.x += player.vx * dt;
            if (player.x >= CASTLE_X + 46) {
                win.phase = "door";
                win.t = 0;
                player.hidden = true;
                addParticles(CASTLE_X + 60, GROUND - 40, "#ffd83d", 20, 240);
            }
            return;
        }
        win.t += dt;
        if (win.t >= 0.9) finish(true);
    }

    function update(dt) {
        game.elapsed += dt;
        if (!win) {
            game.time = Math.max(0, game.time - dt);
            if (game.time <= 0) {
                finish(false);
                return;
            }
        }
        if (game.messageTime > 0) {
            game.messageTime -= dt;
            if (game.messageTime <= 0) game.message = "";
        }
        for (const solid of solids) if (solid.bump > 0) solid.bump = Math.max(0, solid.bump - dt);

        if (warp) {
            updateWarp(dt);
            followCamera(dt);
            return;
        }

        if (win) {
            updateWin(dt);
            followCamera(dt);
            return;
        }

        updatePlayer(dt);
        if (game.status !== "playing") return;
        updateEnemies(dt);
        if (game.status !== "playing") return;
        updateCoins();
        updateItems(dt);
        updateLasers();
        if (game.status !== "playing") return;

        if (player.grounded) game.combo = 0;
        if (inRoom) {
            followCamera(dt);
            return;
        }

        for (let i = checkpointIndex + 1; i < checkpoints.length; i++) {
            if (player.x < checkpoints[i].x) continue;
            checkpointIndex = i;
            game.score += 300;
            showMessage("检查点已激活", 2);
            addParticles(checkpoints[i].x + 10, checkpoints[i].y - 70, "#4cd97b", 14, 170);
            break;
        }
        if (player.x + player.w >= FINISH_X) startWin();

        followCamera(dt);
    }

    function followCamera(dt) {
        const targetCamera = clampCamera(player.x - 285);
        camera += (targetCamera - camera) * Math.min(1, dt * 8);
        shake = Math.max(0, shake - dt);
    }

    function drawBackground() {
        if (inRoom) {
            ctx.fillStyle = "#10203c";
            ctx.fillRect(0, 0, WIDTH, HEIGHT);
            ctx.fillStyle = "rgba(255, 255, 255, .04)";
            for (let y = 0; y < HEIGHT; y += 40) ctx.fillRect(0, y, WIDTH, 2);
            return;
        }
        ctx.fillStyle = "#68b8ff";
        ctx.fillRect(0, 0, WIDTH, HEIGHT);
        ctx.fillStyle = "#91d0ff";
        ctx.fillRect(0, 250, WIDTH, 200);

        const cloudOffset = (camera * 0.22) % 360;
        ctx.fillStyle = "#ffffff";
        for (let i = -1; i < 5; i++) {
            const x = i * 360 - cloudOffset + 55;
            const y = 92 + (i % 2) * 42;
            ctx.fillRect(x, y + 14, 108, 28);
            ctx.fillRect(x + 20, y, 68, 42);
            ctx.fillRect(x + 30, y - 10, 40, 18);
            ctx.fillStyle = "#d8f1ff";
            ctx.fillRect(x + 8, y + 34, 94, 8);
            ctx.fillStyle = "#ffffff";
        }

        const hillOffset = (camera * 0.38) % 430;
        for (let i = -1; i < 4; i++) {
            const x = i * 430 - hillOffset;
            ctx.fillStyle = "#49a85b";
            ctx.beginPath();
            ctx.moveTo(x, GROUND);
            ctx.lineTo(x + 110, 300);
            ctx.lineTo(x + 220, GROUND);
            ctx.fill();
            ctx.fillStyle = "#75c96b";
            ctx.fillRect(x + 82, 338, 18, 26);
            ctx.fillRect(x + 128, 354, 18, 20);
        }

        ctx.fillStyle = "#3b8f4d";
        ctx.fillRect(0, GROUND - 18, WIDTH, 18);
    }

    function drawGround(solid) {
        if (inRoom) {
            ctx.fillStyle = "#2b4a86";
            ctx.fillRect(solid.x, solid.y, solid.w, solid.h);
            ctx.fillStyle = "#4a6fbd";
            ctx.fillRect(solid.x, solid.y, solid.w, 8);
            ctx.fillStyle = "#1d3566";
            for (let y = solid.y + 8; y < solid.y + solid.h; y += 32) {
                ctx.fillRect(solid.x, y, solid.w, 3);
                const offset = ((y - solid.y) / 32) % 2 === 0 ? 0 : 20;
                for (let x = solid.x - offset; x < solid.x + solid.w; x += 40) ctx.fillRect(x, y, 3, 32);
            }
            return;
        }
        ctx.fillStyle = "#a85e32";
        ctx.fillRect(solid.x, solid.y, solid.w, solid.h);
        ctx.fillStyle = "#e5a05a";
        ctx.fillRect(solid.x, solid.y, solid.w, 8);
        ctx.fillStyle = "#774028";
        for (let y = solid.y + 8; y < solid.y + solid.h; y += 32) {
            ctx.fillRect(solid.x, y, solid.w, 3);
            const offset = ((y - solid.y) / 32) % 2 === 0 ? 0 : 20;
            for (let x = solid.x - offset; x < solid.x + solid.w; x += 40) ctx.fillRect(x, y, 3, 32);
        }
        ctx.fillStyle = "#c77b43";
        for (let x = solid.x + 8; x < solid.x + solid.w; x += 40) ctx.fillRect(x, solid.y + 13, 22, 5);
    }

    function drawStone(solid) {
        ctx.fillStyle = inRoom ? "#26406f" : "#8b7f9c";
        ctx.fillRect(solid.x, solid.y, solid.w, solid.h);
        ctx.fillStyle = inRoom ? "#3d5f9c" : "#b0a4c2";
        ctx.fillRect(solid.x, solid.y, solid.w, 6);
        ctx.fillStyle = inRoom ? "#16294c" : "#6a5f79";
        for (let y = solid.y + 14; y < solid.y + solid.h; y += 28) ctx.fillRect(solid.x, y, solid.w, 3);
        for (let x = solid.x + 20; x < solid.x + solid.w; x += 40) ctx.fillRect(x, solid.y, 3, solid.h);
    }

    function drawPlatform(solid) {
        ctx.fillStyle = "#8f492b";
        ctx.fillRect(solid.x, solid.y, solid.w, solid.h);
        ctx.fillStyle = "#dc9050";
        ctx.fillRect(solid.x, solid.y, solid.w, 7);
        ctx.fillStyle = "#6f3524";
        for (let x = solid.x; x < solid.x + solid.w; x += 32) ctx.fillRect(x, solid.y + 7, 3, solid.h - 7);
        ctx.fillRect(solid.x, solid.y + solid.h - 4, solid.w, 4);
    }

    function drawPipe(solid) {
        const open = Boolean(solid.room);
        ctx.fillStyle = "#237a38";
        ctx.fillRect(solid.x + 6, solid.y + 20, solid.w - 12, solid.h - 20);
        ctx.fillStyle = "#43b74e";
        ctx.fillRect(solid.x + 11, solid.y + 20, 15, solid.h - 20);
        ctx.fillStyle = "#75da63";
        ctx.fillRect(solid.x + 15, solid.y + 20, 7, solid.h - 20);
        ctx.fillStyle = "#1c6630";
        ctx.fillRect(solid.x, solid.y, solid.w, 24);
        ctx.fillStyle = "#4fc653";
        ctx.fillRect(solid.x + 4, solid.y + 4, solid.w - 8, 16);
        ctx.fillStyle = "#91e77b";
        ctx.fillRect(solid.x + 9, solid.y + 5, 10, 14);
        if (open) {
            ctx.fillStyle = "#0d2b18";
            ctx.fillRect(solid.x + 12, solid.y + 5, solid.w - 24, 13);
            ctx.fillStyle = "#1f4f2c";
            ctx.fillRect(solid.x + 12, solid.y + 14, solid.w - 24, 4);
        }
    }

    /** 站在传送管上时给一句浮标提示，不然没人知道管道能进 */
    function drawPipeHint(solid) {
        const standing = player.groundSolid === solid && !warp && !win;
        const bob = reducedMotion ? 0 : Math.sin(visualTime * 5) * 4;
        const x = solid.x + solid.w / 2;
        const y = solid.y - 34 + bob;
        ctx.fillStyle = standing ? "#ffd83d" : "rgba(255, 255, 255, .72)";
        ctx.beginPath();
        ctx.moveTo(x - 9, y - 10);
        ctx.lineTo(x + 9, y - 10);
        ctx.lineTo(x, y + 2);
        ctx.fill();
        if (!standing) return;
        const text = solid.room === "back" ? "按住 ↓ 钻回地面" : "按住 ↓ 进入管道";
        ctx.font = "bold 13px ui-monospace, monospace";
        ctx.textAlign = "center";
        ctx.fillStyle = "rgba(20, 42, 72, .82)";
        ctx.fillRect(x - 74, y - 34, 148, 20);
        ctx.fillStyle = "#ffd83d";
        ctx.fillText(text, x, y - 19);
        if (player.pipeHold > 0) {
            ctx.fillStyle = "#ffffff";
            ctx.fillRect(x - 40, y + 8, 80 * Math.min(1, player.pipeHold / 0.42), 4);
        }
    }

    function drawBrick(block) {
        const bounce = block.bump > 0 ? -Math.sin(block.bump / 0.2 * Math.PI) * 7 : 0;
        const y = block.y + bounce;
        ctx.fillStyle = inRoom ? "#3a5b96" : "#9c5a2f";
        ctx.fillRect(block.x, y, block.w, block.h);
        ctx.fillStyle = inRoom ? "#5b83c4" : "#c7813f";
        ctx.fillRect(block.x + 2, y + 2, block.w - 4, 5);
        ctx.fillStyle = inRoom ? "#1f3766" : "#6f3c1c";
        ctx.fillRect(block.x, y + 19, block.w, 3);
        ctx.fillRect(block.x + 18, y + 6, 3, 13);
        ctx.fillRect(block.x + 9, y + 22, 3, 18);
        ctx.fillRect(block.x + 28, y + 22, 3, 18);
    }

    function drawQuestion(block) {
        if (block.type === "hidden" && !block.used) {
            const twinkle = Math.floor(visualTime * 3) % 7 === 0;
            if (!twinkle || reducedMotion) return;
            ctx.fillStyle = "rgba(255, 255, 255, .45)";
            ctx.fillRect(block.x + 18, block.y + 18, 4, 4);
            return;
        }
        const bounce = block.bump > 0 ? -Math.sin(block.bump / 0.2 * Math.PI) * 9 : 0;
        const y = block.y + bounce;
        ctx.fillStyle = block.used ? "#8b6545" : "#9b5c20";
        ctx.fillRect(block.x, y, block.w, block.h);
        ctx.fillStyle = block.used ? "#a47a54" : "#ffc13d";
        ctx.fillRect(block.x + 3, y + 3, block.w - 6, block.h - 6);
        ctx.fillStyle = block.used ? "#795139" : "#fff0a0";
        ctx.fillRect(block.x + 6, y + 6, block.w - 12, 5);
        ctx.fillStyle = "#6b3d20";
        for (const [x, yy] of [[6, 6], [31, 6], [6, 31], [31, 31]]) ctx.fillRect(block.x + x, y + yy, 3, 3);
        if (!block.used) {
            ctx.fillStyle = "#714018";
            ctx.font = "bold 25px monospace";
            ctx.textAlign = "center";
            ctx.fillText("?", block.x + 20, y + 31);
        }
    }

    function drawCoin(coin) {
        if (coin.collected) return;
        const phase = reducedMotion ? 0 : Math.sin(visualTime * 6 + coin.x * 0.02);
        const w = 7 + Math.abs(phase) * 10;
        const x = coin.x + (coin.w || 20) / 2;
        ctx.fillStyle = "#b87508";
        ctx.fillRect(x - w / 2 - 2, coin.y + 3, w + 4, 22);
        ctx.fillStyle = "#ffd83d";
        ctx.fillRect(x - w / 2, coin.y, w, 28);
        ctx.fillStyle = "#fff3a6";
        ctx.fillRect(x - w / 2 + 2, coin.y + 4, Math.max(2, w * 0.22), 17);
    }

    function drawItem(it) {
        const x = Math.round(it.x);
        const y = Math.round(it.y);
        if (it.type === "star") {
            const spin = reducedMotion ? 0 : Math.sin(visualTime * 8) * 3;
            ctx.fillStyle = "#ffd83d";
            for (let i = 0; i < 5; i++) {
                const a = (i / 5) * Math.PI * 2 - Math.PI / 2 + spin * 0.02;
                ctx.fillRect(x + 15 + Math.cos(a) * 13 - 4, y + 15 + Math.sin(a) * 13 - 4, 9, 9);
            }
            ctx.fillRect(x + 8, y + 8, 15, 15);
            ctx.fillStyle = "#241a16";
            ctx.fillRect(x + 12, y + 13, 3, 5);
            ctx.fillRect(x + 18, y + 13, 3, 5);
            return;
        }
        const green = it.type === "oneup";
        ctx.fillStyle = green ? "#2f9e57" : "#d43b2f";
        ctx.fillRect(x + 2, y + 4, 26, 14);
        ctx.fillRect(x + 6, y, 18, 10);
        ctx.fillStyle = green ? "#8ff0aa" : "#ffd0c6";
        ctx.fillRect(x + 8, y + 2, 6, 6);
        ctx.fillRect(x + 18, y + 6, 6, 5);
        ctx.fillStyle = "#f4e3c8";
        ctx.fillRect(x + 4, y + 18, 22, 10);
        ctx.fillStyle = "#241a16";
        ctx.fillRect(x + 9, y + 21, 3, 4);
        ctx.fillRect(x + 18, y + 21, 3, 4);
    }

    function drawFlag(x, active, isFinish) {
        const poleH = isFinish ? 210 : 105;
        ctx.fillStyle = "#f4f4f4";
        ctx.fillRect(x, GROUND - poleH, 5, poleH);
        const rise = isFinish ? flagRise : (active ? 1 : 0);
        const flagY = GROUND - 26 - rise * (poleH - 46);
        ctx.fillStyle = isFinish ? "#e53935" : active ? "#42c65c" : "#aab4c2";
        ctx.beginPath();
        ctx.moveTo(x + 5, flagY - 20);
        ctx.lineTo(x + 48, flagY);
        ctx.lineTo(x + 5, flagY + 20);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = "#ffd83d";
        ctx.fillRect(x - 5, GROUND - 8, 15, 8);
    }

    function drawCastle() {
        const x = CASTLE_X;
        const y = 342;
        ctx.fillStyle = "#b9653c";
        ctx.fillRect(x, y, 120, 108);
        ctx.fillRect(x - 10, y - 28, 32, 40);
        ctx.fillRect(x + 44, y - 45, 32, 57);
        ctx.fillRect(x + 98, y - 28, 32, 40);
        ctx.fillStyle = "#e49b67";
        for (const bx of [x - 10, x + 44, x + 98]) {
            ctx.fillRect(bx, y - 28, 32, 8);
            ctx.fillRect(bx + 5, y - 38, 8, 10);
            ctx.fillRect(bx + 20, y - 38, 8, 10);
        }
        ctx.fillStyle = "#4c2c24";
        ctx.fillRect(x + 46, GROUND - 48, 30, 48);
        ctx.fillRect(x + 16, y + 25, 18, 25);
        ctx.fillRect(x + 86, y + 25, 18, 25);
    }

    function drawEnemy(enemy) {
        if (!enemy.alive) return;
        const x = Math.round(enemy.x);
        const y = Math.round(enemy.y);
        if (enemy.kind === "koopa") {
            if (enemy.state === "walk") {
                ctx.fillStyle = "#2f9e57";
                ctx.fillRect(x + 4, y + 12, 24, 26);
                ctx.fillStyle = "#8ce0a0";
                ctx.fillRect(x + 8, y + 16, 14, 12);
                ctx.fillStyle = "#f0d9a8";
                ctx.fillRect(x + 14, y, 16, 14);
                ctx.fillStyle = "#241a16";
                ctx.fillRect(x + 24, y + 4, 3, 4);
                ctx.fillStyle = "#e8b84b";
                ctx.fillRect(x + 12, y + 38, 8, 6);
                ctx.fillRect(x + 24, y + 38, 7, 6);
                return;
            }
            ctx.fillStyle = enemy.state === "slide" ? "#1f7a41" : "#2f9e57";
            ctx.fillRect(x + 1, y + 2, 30, 20);
            ctx.fillStyle = "#8ce0a0";
            ctx.fillRect(x + 6, y + 6, 18, 10);
            ctx.fillStyle = "#155c30";
            ctx.fillRect(x, y + 18, 32, 5);
            return;
        }
        const squash = enemy.state === "squash";
        const step = reducedMotion || squash ? 0 : Math.sin(visualTime * 11 + enemy.x) * 2;
        const top = squash ? y + 16 : y;
        const bodyH = squash ? 12 : 16;
        ctx.fillStyle = "#603721";
        ctx.fillRect(x + 3, top + (squash ? 2 : 7), 28, bodyH);
        if (!squash) ctx.fillRect(x, y + 12, 34, 10);
        ctx.fillStyle = "#a9683d";
        ctx.fillRect(x + 6, top, 22, bodyH + 2);
        if (!squash) ctx.fillRect(x + 2, y + 10, 30, 10);
        ctx.fillStyle = "#f6e4c8";
        if (!squash) {
            ctx.fillRect(x + 7, y + 11, 6, 8);
            ctx.fillRect(x + 21, y + 11, 6, 8);
        }
        ctx.fillStyle = "#241a16";
        if (!squash) {
            ctx.fillRect(x + 9, y + 13, 3, 5);
            ctx.fillRect(x + 22, y + 13, 3, 5);
            ctx.fillRect(x + 1, y + 23 + step, 13, 5);
            ctx.fillRect(x + 20, y + 23 - step, 13, 5);
        } else {
            ctx.fillRect(x + 8, top + 4, 18, 3);
        }
    }

    const PALETTE_NORMAL = { hat: "#d43b2f", skin: "#ffc38d", hair: "#6e3d25", suit: "#2464b8", shoe: "#613b27", gold: "#ffd83d" };
    const PALETTE_STAR = [
        { hat: "#ff5a5f", skin: "#ffe1b8", hair: "#6e3d25", suit: "#ffd83d", shoe: "#8a4bd6", gold: "#ffffff" },
        { hat: "#4cd97b", skin: "#ffe1b8", hair: "#6e3d25", suit: "#4a7dff", shoe: "#613b27", gold: "#ffd83d" },
        { hat: "#ffd83d", skin: "#ffe1b8", hair: "#6e3d25", suit: "#ff5a5f", shoe: "#2464b8", gold: "#ffffff" },
        { hat: "#b14cff", skin: "#ffe1b8", hair: "#6e3d25", suit: "#4cd97b", shoe: "#ffd83d", gold: "#ffffff" }
    ];

    function drawPlayer() {
        if (player.hidden) return;
        const blinking = player.invincible > 0 && player.star <= 0 && !reducedMotion && Math.floor(player.invincible * 12) % 2 === 0;
        if (blinking) return;

        const h = player.h;
        const w = player.w;
        const duck = player.ducking;
        const pal = player.star > 0 && !reducedMotion
            ? PALETTE_STAR[Math.floor(player.star * 9) % PALETTE_STAR.length]
            : PALETTE_NORMAL;
        const running = player.grounded && Math.abs(player.vx) > 25;
        const step = running && !reducedMotion ? (Math.sin(visualTime * 18) > 0 ? 3 : -3) : 0;
        const headH = duck ? Math.round(h * 0.46) : (player.big ? 22 : 17);
        const legsH = duck ? Math.round(h * 0.22) : (player.big ? 20 : 12);
        const bodyH = Math.max(8, h - headH - legsH);

        ctx.save();
        if (warp) {
            ctx.beginPath();
            ctx.rect(warp.pipe.x - 6, warp.pipe.y - 300, warp.pipe.w + 12, 300);
            ctx.clip();
        }
        ctx.translate(Math.round(player.x + w / 2), Math.round(player.y));
        ctx.scale(player.facing, 1);

        const R = (x, y, ww, hh, color) => {
            ctx.fillStyle = color;
            ctx.fillRect(x, y, ww, hh);
        };
        const hatTop = duck ? 2 : 0;
        R(-12, hatTop, 22, duck ? 7 : 8, pal.hat);
        R(2, hatTop + (duck ? 5 : 6), 14, 5, pal.hat);
        R(-13, hatTop + 8, 6, Math.round(headH * 0.5), pal.hair);
        R(-8, hatTop + 8, 17, headH - 6, pal.skin);
        R(3, hatTop + 11, 3, 4, "#33251e");
        R(-1, hatTop + headH - 1, 12, 4, "#33251e");

        const bodyTop = hatTop + headH + 2;
        R(-12, bodyTop, 24, 8, pal.hat);
        if (!duck) {
            R(-15, bodyTop + 6, 6, 8, pal.skin);
            R(9, bodyTop + 6, 6, 8, pal.skin);
        }
        R(-9, bodyTop + 5, 18, bodyH - 3, pal.suit);
        R(-6, bodyTop + 1, 3, 6, pal.suit);
        R(3, bodyTop + 1, 3, 6, pal.suit);
        R(-6, bodyTop + 7, 3, 3, pal.gold);
        R(4, bodyTop + 7, 3, 3, pal.gold);

        const legTop = hatTop + h - legsH;
        R(-11, legTop, 9, Math.max(4, legsH - 4), pal.suit);
        R(2, legTop, 9, Math.max(4, legsH - 4), pal.suit);
        R(-15, h - 5, 13, 5, pal.shoe);
        R(2, h - 5, 14, 5, pal.shoe);
        if (!duck && player.grounded && running) {
            ctx.fillStyle = pal.shoe;
            ctx.fillRect(-15 - step, h - 5, 13, 5);
            ctx.fillRect(2 + step, h - 5, 14, 5);
        }
        ctx.restore();
    }

    function drawLaser(laser) {
        const state = laserState(laser);
        if (state === "idle") return;
        ctx.save();
        ctx.strokeStyle = state === "active" ? "#ff3b30" : "#ff9d45";
        ctx.lineWidth = state === "active" ? 4 : 2;
        ctx.globalAlpha = state === "active" ? 0.95 : 0.62;
        ctx.setLineDash(state === "active" ? [9, 8] : [3, 10]);
        ctx.lineDashOffset = reducedMotion ? 0 : -visualTime * (state === "active" ? 34 : 12);
        ctx.beginPath();
        ctx.moveTo(laser.x1, laser.y1);
        ctx.lineTo(laser.x2, laser.y2);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.globalAlpha = 1;
        for (const [x, y] of [[laser.x1, laser.y1], [laser.x2, laser.y2]]) {
            ctx.fillStyle = "#ffffff";
            ctx.fillRect(x - 10, y - 10, 20, 20);
            ctx.fillStyle = state === "active" ? "#ff3b30" : "#ff9d45";
            ctx.fillRect(x - 6, y - 6, 12, 12);
            ctx.fillStyle = "#7c201c";
            ctx.fillRect(x - 2, y - 2, 4, 4);
        }
        ctx.restore();
    }

    function drawParticles() {
        for (const p of particles) {
            ctx.globalAlpha = Math.max(0, Math.min(1, p.life / p.maxLife));
            ctx.fillStyle = p.color;
            ctx.fillRect(p.x, p.y, p.size, p.size);
        }
        ctx.globalAlpha = 1;
    }

    function drawHeart(x, y, filled) {
        ctx.fillStyle = filled ? "#ff5a5f" : "rgba(255, 255, 255, .26)";
        for (let ry = 0; ry < HEART.length; ry++) {
            for (let rx = 0; rx < 7; rx++) {
                if (HEART[ry][rx] === "1") ctx.fillRect(x + rx * 2, y + ry * 2, 2, 2);
            }
        }
    }

    /** 计时按「分:秒」显示，凑整到秒后倒计时不会跳回上一秒 */
    function formatClock() {
        const total = Math.max(0, Math.ceil(game.time));
        return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
    }

    function drawHud() {
        ctx.fillStyle = "rgba(20, 42, 72, .78)";
        ctx.fillRect(0, 0, WIDTH, 44);
        ctx.fillStyle = "#ffffff";
        ctx.font = "bold 17px monospace";
        ctx.textAlign = "left";
        ctx.fillText("SUPER MARIO", 20, 28);

        ctx.font = "bold 14px monospace";
        ctx.fillText("生命", 152, 28);
        for (let i = 0; i < Math.max(preset.lives, game.lives); i++) drawHeart(192 + i * 20, 16, i < game.lives);

        let formX = 192 + Math.max(preset.lives, game.lives) * 20 + 10;
        if (player.big || player.star > 0) {
            ctx.fillStyle = player.star > 0 ? "#ffd83d" : "#ff8f6b";
            ctx.fillText(player.star > 0 ? `无敌 ${player.star.toFixed(1)}` : "超级", formX, 28);
            formX += 78;
        }
        if (player.ducking) {
            ctx.fillStyle = "#9fd8ff";
            ctx.fillText("下蹲", formX, 28);
        }

        ctx.fillStyle = "#ffffff";
        ctx.font = "bold 17px monospace";
        ctx.textAlign = "center";
        ctx.fillText(inRoom ? inRoom.label : "WORLD 1-1", WIDTH / 2, 28);
        ctx.textAlign = "right";
        ctx.fillText(`得分 ${String(game.score).padStart(6, "0")}  金币 ${String(game.coins).padStart(2, "0")}  计时 ${formatClock()}`, WIDTH - 20, 28);
        if (game.time <= 30 && game.status === "playing" && !win) {
            ctx.fillStyle = "#ffcf66";
            ctx.textAlign = "center";
            ctx.fillText("时间不足", WIDTH / 2, 70);
        }
        drawProgress();
    }

    /** 关卡进度收成右下角的一小段条，压在泥地上也看得清 */
    function drawProgress() {
        const w = 180, h = 6, x = WIDTH - 20 - w, y = HEIGHT - 42;
        const ratio = Math.max(0, Math.min(1, progressX() / FINISH_X));
        ctx.fillStyle = "rgba(20, 42, 72, .55)";
        ctx.fillRect(x - 6, y - 6, w + 12, h + 12);
        ctx.fillStyle = "rgba(255, 255, 255, .3)";
        ctx.fillRect(x, y, w, h);
        ctx.fillStyle = "#ffd83d";
        ctx.fillRect(x, y, w * ratio, h);
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(x + w * ratio - 1, y - 3, 3, h + 6);
    }

    function draw() {
        ctx.imageSmoothingEnabled = false;
        drawBackground();
        const shakeX = shake > 0 && !reducedMotion ? (Math.random() - 0.5) * 9 : 0;
        const shakeY = shake > 0 && !reducedMotion ? (Math.random() - 0.5) * 7 : 0;
        ctx.save();
        ctx.translate(-Math.round(camera) + shakeX, shakeY);

        for (const solid of solids) {
            if (solid.x + solid.w < camera - 30 || solid.x > camera + WIDTH + 30) continue;
            if (solid.type === "ground") drawGround(solid);
            else if (solid.type === "platform") drawPlatform(solid);
            else if (solid.type === "pipe") drawPipe(solid);
            else if (solid.type === "stone") drawStone(solid);
            else if (solid.type === "brick") drawBrick(solid);
            else if (solid.type === "question" || solid.type === "hidden") drawQuestion(solid);
        }
        for (const coin of coins) {
            if (coin.x + coin.w >= camera && coin.x <= camera + WIDTH) drawCoin(coin);
        }
        if (!inRoom) {
            drawFlag(checkpoints[1].x, checkpointIndex >= 1, false);
            drawFlag(checkpoints[2].x, checkpointIndex >= 2, false);
            drawFlag(FINISH_X, true, true);
            drawCastle();
        }
        for (const item of items) drawItem(item);
        for (const solid of solids) {
            if (solid.room && solid.x + solid.w >= camera && solid.x <= camera + WIDTH) drawPipeHint(solid);
        }
        for (const enemy of enemies) {
            if (enemy.x + enemy.w >= camera && enemy.x <= camera + WIDTH) drawEnemy(enemy);
        }
        if (preset.lasers && !inRoom) {
            for (const laser of lasers) {
                if (laser.x2 >= camera && laser.x1 <= camera + WIDTH) drawLaser(laser);
            }
        }
        drawPlayer();
        drawParticles();
        ctx.restore();
        if (warp) {
            const ramp = warp.phase === "wipe" ? 1 : (warp.phase === "sink" ? warp.t / 0.42 : 1 - warp.t / 0.4);
            ctx.fillStyle = `rgba(8, 14, 26, ${Math.max(0, Math.min(1, ramp))})`;
            ctx.fillRect(0, 0, WIDTH, HEIGHT);
        }
        drawHud();
    }

    function snapshot() {
        return {
            Status: game.status,
            Score: game.score,
            Coins: game.coins,
            Progress: Math.max(0, Math.min(100, Math.round(progressX() / FINISH_X * 1000) / 10)),
            Message: game.message,
            LaserWarning: preset.lasers && !inRoom && lasers.some(l => laserState(l) === "warning"),
            LaserActive: preset.lasers && !inRoom && lasers.some(l => laserState(l) === "active")
        };
    }

    function pushState(force = false) {
        if (disposed || (!force && visualTime - lastPush < 0.1)) return;
        lastPush = visualTime;
        Promise.resolve(callback.invokeMethodAsync("OnStateChanged", snapshot())).catch(() => {});
    }

    function frame(now) {
        if (disposed) return;
        const dt = Math.min(0.034, Math.max(0, (now - lastFrame) / 1000));
        lastFrame = now;
        visualTime += dt;
        if (game.status === "playing") update(dt);
        if (game.status === "playing" || game.status === "won") updateParticles(dt);
        draw();
        pushState();
        animationId = requestAnimationFrame(frame);
    }

    const keyActions = {
        ArrowLeft: "left", a: "left", A: "left",
        ArrowRight: "right", d: "right", D: "right",
        ArrowUp: "jump", w: "jump", W: "jump", " ": "jump",
        ArrowDown: "down", s: "down", S: "down",
        ShiftLeft: "run", ShiftRight: "run"
    };

    function onKeyDown(event) {
        const target = event.target;
        if (target instanceof HTMLElement && (target.matches("input, textarea, select, [contenteditable='true']") || (target.closest("button") && (event.key === " " || event.key === "Enter")))) return;
        if (event.key === "p" || event.key === "P" || event.key === "Escape") {
            event.preventDefault();
            if (!event.repeat) togglePause();
            return;
        }
        if (event.key === "r" || event.key === "R") {
            event.preventDefault();
            if (!event.repeat) restart(true);
            return;
        }
        const action = keyActions[event.code] || keyActions[event.key];
        if (!action) return;
        event.preventDefault();
        setInput(action, true);
    }

    function onKeyUp(event) {
        const action = keyActions[event.code] || keyActions[event.key];
        if (action) setInput(action, false);
    }

    function onCanvasBlur() {
        clearInput();
    }

    function onWindowBlur() {
        clearInput();
        if (game.status === "playing") togglePause();
    }

    function onVisibilityChange() {
        if (document.hidden) onWindowBlur();
    }

    function focusCanvas() {
        canvas.focus({ preventScroll: true });
    }

    buildLevel();
    reset(false);
    draw();
    canvas.addEventListener("keydown", onKeyDown);
    canvas.addEventListener("keyup", onKeyUp);
    canvas.addEventListener("pointerdown", focusCanvas);
    canvas.addEventListener("blur", onCanvasBlur);
    window.addEventListener("blur", onWindowBlur);
    document.addEventListener("visibilitychange", onVisibilityChange);
    animationId = requestAnimationFrame(frame);

    return {
        start,
        restart,
        togglePause,
        setInput,
        pulse,
        setReducedMotion(value) { reducedMotion = Boolean(value); },
        destroy() {
            disposed = true;
            cancelAnimationFrame(animationId);
            canvas.removeEventListener("keydown", onKeyDown);
            canvas.removeEventListener("keyup", onKeyUp);
            canvas.removeEventListener("pointerdown", focusCanvas);
            canvas.removeEventListener("blur", onCanvasBlur);
            window.removeEventListener("blur", onWindowBlur);
            document.removeEventListener("visibilitychange", onVisibilityChange);
            clearInput();
        }
    };
}
