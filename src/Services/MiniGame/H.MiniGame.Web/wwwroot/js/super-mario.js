import { LEVELS, LEVEL_COUNT, STAGE_COUNT, PALETTES } from "./super-mario-levels.js";

const WIDTH = 960;
const HEIGHT = 540;
const GROUND = 450;
const GRAVITY = 1750;
const JUMP_V = -610;
const PLAYER_W = 30;

// 站立 / 下蹲两套碰撞高度：大马里奥下蹲后刚好能钻进密室的 52px 矮洞
const H_SMALL = 42;
const H_SMALL_DUCK = 30;
const H_BIG = 62;
const H_BIG_DUCK = 40;
const TUNNEL_CLEAR = 52;

// 官方手感：跑得越快跳得越高；高速反向要先刹停（打滑）才能掉头
const JUMP_SPEED_BONUS = 0.16;
const SKID_SPEED = 110;
const SKID_DECEL = 2500;

const FIREBALL_SPEED = 430;
const FIREBALL_BOUNCE = -330;
const MAX_FIREBALLS = 2;

// 水底：划水上浮的初速、水平拖拽与最大速度
const SWIM_KICK = -250;
const SWIM_DRAG = 0.62;

// 旗杆抓得越高分越多（官方五档）
const FLAG_SCORES = [100, 400, 800, 2000, 5000];

// 食人花的出没节奏
const PLANT_RISE = 0.9;
const PLANT_STAY = 1.4;
const PLANT_SINK = 0.9;
const PLANT_WAIT = 1.8;
const PLANT_H = 44;
const PLANT_W = 36;

// 像素心（7×6 个「1」格），画布 HUD 用它表示剩余生命
const HEART = ["0110110", "1111111", "1111111", "0111110", "0011100", "0001000"];

// 连续踩踏 / 无敌冲撞的分数阶梯，超过 8 段给 1UP（原作同款）
const STOMP_SCORES = [100, 200, 400, 800, 1000, 2000, 4000, 8000];

// 无敌星期间循环播放的音符
const STAR_NOTES = [784, 784, 784, 659, 784, 880, 784, 659, 523, 659, 587, 494];

// enemyKeep 决定同一关保留多少比例的小怪（按序号取样，前后分布均匀）
const PRESETS = {
    "简单": { lives: 5, time: 240, speed: 215, enemySpeed: 34, enemyKeep: 0.55, lasers: false },
    "中等": { lives: 3, time: 180, speed: 250, enemySpeed: 50, enemyKeep: 0.8, lasers: false },
    "挑战": { lives: 3, time: 150, speed: 285, enemySpeed: 76, enemyKeep: 1, lasers: true }
};

const THEME_NAMES = {
    overworld: "草地平原",
    underground: "地下迷宫",
    water: "水底世界",
    sky: "高空树顶",
    castle: "城堡机关"
};

export function createSuperMario(canvas, options, callback) {
    const ctx = canvas.getContext("2d", { alpha: false });
    if (!ctx) throw new Error("当前浏览器不支持 Canvas 2D。");

    const difficulty = Object.hasOwn(PRESETS, options.difficulty) ? options.difficulty : "中等";
    const preset = PRESETS[difficulty];
    let reducedMotion = Boolean(options.reducedMotion);
    let muted = Boolean(options.muted);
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
    let lifts = [];
    let plants = [];
    let fireballs = [];
    let lasers = [];
    let particles = [];
    let popups = [];
    let coinPops = [];
    let bars = [];
    let bosses = [];
    let checkpointIndex = 0;
    let inRoom = null;
    let savedMain = null;
    let mainProgressX = 0;
    let warp = null;
    let win = null;
    let dying = null;
    let flagRise = 0;
    let starBeat = 0;
    let starNote = 0;
    const toPoints = (xs) => xs.map(x => ({ x, y: GROUND }));
    // 跨会话续玩只记「打到第几关」：同难度各存一条，通关或主动重开会抹回 1-1
    const resumeKey = "miniGameMarioResume:" + difficulty;
    const readResume = () => {
        try {
            const saved = parseInt(localStorage.getItem(resumeKey), 10);
            return Number.isFinite(saved) && saved > 0 ? Math.min(LEVEL_COUNT - 1, saved) : 0;
        } catch (error) {
            return 0;
        }
    };
    const writeResume = (index) => {
        try { localStorage.setItem(resumeKey, String(index)); } catch (error) { /* 隐私模式下只对当局生效 */ }
    };
    let levelIndex = 0;
    let level = LEVELS[0];
    let checkpoints = toPoints(LEVELS[0].checkpoints);
    const input = { left: false, right: false, jump: false, run: false, down: false, fire: false };
    let player;
    let game;
    let audio = null;

    const overlap = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
    const worldRight = () => (inRoom ? inRoom.width : level.width);
    const clampCamera = (x) => Math.max(0, Math.min(worldRight() - WIDTH, x));
    const addCoin = (x, y) => coinDefs.push({ x, y, w: 20, h: 28 });
    // 移动平台只跟玩家互动，敌人和道具直接穿过去，避免被平台卡住或挤飞
    const isLift = (s) => s.type === "lift";
    // 当前场地配色，draw 系列函数都从这里取色
    let P = level.palette;

    /* ---------- 音效：全部用 WebAudio 现场合成，不依赖音频文件 ---------- */

    function ensureAudio() {
        if (muted) return null;
        if (!audio) {
            const Ctx = window.AudioContext || window.webkitAudioContext;
            if (!Ctx) return null;
            try { audio = new Ctx(); } catch { audio = null; }
        }
        if (audio && audio.state === "suspended") audio.resume().catch(() => {});
        return audio;
    }

    function tone(freq, delay, dur, type = "square", gain = 0.1, slideTo = 0) {
        if (!audio) return;
        const t0 = audio.currentTime + delay;
        const osc = audio.createOscillator();
        const amp = audio.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(freq, t0);
        if (slideTo > 0) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
        amp.gain.setValueAtTime(gain, t0);
        amp.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
        osc.connect(amp);
        amp.connect(audio.destination);
        osc.start(t0);
        osc.stop(t0 + dur + 0.02);
    }

    function noise(delay, dur, gain = 0.1) {
        if (!audio) return;
        const length = Math.max(1, Math.floor(audio.sampleRate * dur));
        const buffer = audio.createBuffer(1, length, audio.sampleRate);
        const data = buffer.getChannelData(0);
        for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
        const source = audio.createBufferSource();
        const amp = audio.createGain();
        const t0 = audio.currentTime + delay;
        source.buffer = buffer;
        amp.gain.setValueAtTime(gain, t0);
        amp.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
        source.connect(amp);
        amp.connect(audio.destination);
        source.start(t0);
    }

    const arpeggio = (notes, step, dur, gain = 0.09, type = "square") =>
        notes.forEach((freq, i) => tone(freq, i * step, dur, type, gain));

    const SFX = {
        jump: () => tone(330, 0, 0.16, "square", 0.09, 660),
        jumpBig: () => tone(260, 0, 0.2, "square", 0.09, 520),
        coin: () => { tone(988, 0, 0.07, "square", 0.09); tone(1319, 0.07, 0.26, "square", 0.09); },
        stomp: () => tone(260, 0, 0.1, "square", 0.11, 90),
        kick: () => tone(320, 0, 0.09, "triangle", 0.16, 110),
        bump: () => tone(150, 0, 0.08, "square", 0.11, 80),
        brick: () => { noise(0, 0.16, 0.16); tone(180, 0, 0.1, "square", 0.08, 60); },
        emerge: () => arpeggio([392, 494, 587, 784], 0.06, 0.07, 0.08),
        powerup: () => arpeggio([523, 659, 784, 1047, 784, 1047], 0.07, 0.08),
        powerdown: () => arpeggio([784, 659, 523, 392], 0.08, 0.09),
        oneup: () => arpeggio([659, 784, 1319, 1047, 1175, 1568], 0.08, 0.09),
        pipe: () => { tone(190, 0, 0.22, "square", 0.09, 90); tone(150, 0.12, 0.22, "square", 0.09, 70); },
        fireball: () => tone(720, 0, 0.1, "square", 0.08, 300),
        skid: () => noise(0, 0.12, 0.07),
        die: () => arpeggio([494, 698, 698, 659, 587, 523], 0.12, 0.12, 0.1),
        flag: () => tone(196, 0, 0.7, "square", 0.08, 784),
        clear: () => arpeggio([392, 523, 659, 784, 1047], 0.12, 0.14),
        firework: () => { noise(0, 0.22, 0.14); tone(880, 0, 0.18, "triangle", 0.08, 220); },
        checkpoint: () => { tone(660, 0, 0.08, "square", 0.08); tone(880, 0.08, 0.14, "square", 0.08); },
        bossRoar: () => { tone(140, 0, 0.34, "sawtooth", 0.12, 70); noise(0.04, 0.2, 0.08); },
        bossBall: () => tone(240, 0, 0.16, "sawtooth", 0.1, 120),
        axe: () => { tone(1047, 0, 0.1, "square", 0.1); tone(1568, 0.1, 0.16, "square", 0.1); noise(0.2, 0.3, 0.12); },
        bridge: () => { tone(180, 0, 0.4, "sawtooth", 0.12, 60); noise(0.1, 0.4, 0.14); },
        plant: () => tone(220, 0, 0.14, "sawtooth", 0.06, 320)
    };

    function sfx(name) {
        if (muted || !audio || disposed) return;
        const play = SFX[name];
        if (!play) return;
        try { play(); } catch { }
    }

    function updateStarMusic(dt) {
        if (player.star <= 0 || game.status !== "playing") {
            starBeat = 0;
            return;
        }
        starBeat -= dt;
        if (starBeat > 0) return;
        starBeat = 0.16;
        tone(STAR_NOTES[starNote % STAR_NOTES.length], 0, 0.14, "square", 0.06);
        starNote++;
    }

    /* ---------- 关卡搭建 ---------- */

    function pushBlock(x, y, kind, item, coinCount) {
        const block = {
            x, y, w: 40, h: 40, type: kind, used: false, bump: 0,
            item: item || "coin", coinsLeft: coinCount || 0, multi: (coinCount || 0) > 0
        };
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
        lifts = [];
        plants = [];
        bars = [];
        fireballs = [];

        for (const [x, w] of level.ground) solids.push({ x, y: GROUND, w, h: 100, type: "ground" });

        // 地下 / 水底 / 城堡有整条天花板，分段推方便按镜头裁剪，也堵住往上跳的出路
        if (level.ceiling) {
            for (let x = 0; x < level.width; x += 480) {
                solids.push({ x, y: 110, w: Math.min(480, level.width - x), h: 80, type: "stone", ceiling: true });
            }
        }

        for (const [x, y, w] of level.platforms) {
            solids.push({ x, y, w, h: 26, type: "platform" });
            for (let cx = x + 28; cx < x + w - 15; cx += 42) addCoin(cx, y - 32);
        }

        for (const [x, y, room, exitOf] of level.pipes) {
            pushPipe(x, y, { room, exitOf });
            // 只有见得到天的场地才长食人花
            if (!room && !exitOf && (level.theme === "overworld" || level.theme === "sky")) {
                plants.push({ pipe: { x, y, w: 66 }, t: Math.random() * PLANT_WAIT, dead: false });
            }
        }

        for (const [x, y, kind, item, coinCount] of level.blocks) pushBlock(x, y, kind, item, coinCount);
        for (const [x, y] of level.stairs) solids.push({ x, y, w: 40, h: GROUND - y, type: "stone" });

        for (const lift of level.lifts) {
            const solid = {
                x: lift.x, y: lift.y, w: lift.w, h: lift.h || 14, type: "lift",
                baseX: lift.x, baseY: lift.y, dx: lift.dx, dy: lift.dy, period: lift.period, phase: 0
            };
            solids.push(solid);
            lifts.push(solid);
            // 纵向电梯顶上摆一列金币，坐上去才有回报
            if (lift.dy < 0) {
                for (let i = 0; i < 3; i++) addCoin(lift.x + lift.w / 2 - 10, lift.y + lift.dy - 40 - i * 36);
            }
        }

        for (const [x, y] of level.coins) addCoin(x, y);

        for (let x = 170; x < level.finishX - 100; x += 145) {
            const coin = { x: x - 10, y: 397, w: 20, h: 28 };
            if (!solids.some(s => overlap(coin, s))) coinDefs.push(coin);
        }

        // 坑上方摆一道金币弧：自动找相邻两块实地之间的缺口
        const gaps = [];
        const sorted = [...level.ground].sort((a, b) => a[0] - b[0]);
        for (let i = 1; i < sorted.length; i++) {
            const from = sorted[i - 1][0] + sorted[i - 1][1];
            const to = sorted[i][0];
            if (to - from >= 60 && to - from <= 260) gaps.push([from, to]);
        }
        for (const [start, end] of gaps) {
            for (let i = 1; i <= 4; i++) {
                coinDefs.push({
                    x: start + (end - start) * i / 5 - 10,
                    y: 385 - Math.sin(i / 5 * Math.PI) * 52,
                    w: 20, h: 28
                });
            }
        }

        level.enemies.forEach(([x, kind], i) => {
            if (i % 10 >= preset.enemyKeep * 10) return;
            const fish = kind === "fish";
            const h = kind === "koopa" ? 44 : 28;
            enemies.push({
                x, y: fish ? 190 + (i % 4) * 52 : GROUND - h,
                w: kind === "koopa" ? 32 : 34, h,
                dir: i % 2 === 0 ? -1 : 1, rest: 0, vy: 0, vx: 0,
                kind, state: fish ? "swim" : "walk", timer: 0, alive: true, active: false
            });
        });

        bars = level.bars.map(b => ({ ...b, angle: 0 }));
        buildBossArenas();

        lasers = [];
        for (let x = 280, i = 0; x < level.finishX; x += 380, i++) {
            lasers.push({ x1: x, y1: 120 + (i % 3) * 40, x2: x + 370, y2: GROUND - 20, offset: i * 0.37 });
        }
    }

    /** 把关卡表里的王座厅都搭出来：8-4 是三座（越往后越凶），其他世界第 4 关只有一座 */
    function buildBossArenas() {
        bosses = [];
        if (!level.bosses) return;
        for (const spec of level.bosses) {
            const plank = { x: spec.bridge.x, y: spec.bridge.y, w: spec.bridge.w, h: 14, type: "bridge" };
            solids.push(plank);
            const gate = { x: spec.gate, y: 190, w: 20, h: GROUND - 190, type: "gate" };
            solids.push(gate);
            bosses.push({
                spec,
                plank,
                gate,
                axe: { x: spec.axe.x, y: spec.axe.y - 56, w: 26, h: 56 },
                balls: [],
                cleared: false,
                done: false,
                dropTimer: 0,
                final: spec.final,
                heat: spec.bowser.heat,
                boss: {
                    x: spec.bowser.x, y: spec.bridge.y - BOSS_H, w: BOSS_W, h: BOSS_H,
                    dir: -1, vy: 0, grounded: true, state: "pace",
                    min: spec.bowser.min, max: spec.bowser.max,
                    timer: 0, attack: 1.1, mouth: 0
                }
            });
        }
    }

    function buildRoom(id) {
        const spec = id === "warp" ? level.warpRoom : level.rooms[id];
        inRoom = { id, label: spec.label, width: spec.width, tip: spec.tip };
        solids = [];
        coins = [];
        enemies = [];
        items = [];
        lifts = [];
        plants = [];
        bars = [];
        fireballs = [];

        solids.push({ x: -80, y: GROUND, w: spec.width + 160, h: 100, type: "ground" });
        solids.push({ x: 0, y: 110, w: spec.width, h: 80, type: "stone", ceiling: true });
        solids.push({ x: -80, y: 110, w: 80, h: GROUND - 110, type: "stone" });
        solids.push({ x: spec.width, y: 110, w: 80, h: GROUND - 110, type: "stone" });
        // 封顶的石门：只留下 TUNNEL_CLEAR 高的矮洞，大马里奥必须下蹲
        solids.push({
            x: spec.gate.x, y: 190, w: spec.gate.w,
            h: GROUND - TUNNEL_CLEAR - 190, type: "stone"
        });

        solids.push({ x: 60, y: 390, w: 66, h: GROUND - 390, type: "pipe", room: null, exitOf: null, arrival: true });
        if (spec.warps) {
            // 传送区：几条管道各通向后面的世界，进去就不回本关了
            spec.warps.forEach((target, i) => solids.push({
                x: 320 + i * 240, y: 390, w: 66, h: GROUND - 390,
                type: "pipe", room: null, exitOf: null, warpTo: target, sign: i + 1
            }));
        } else {
            solids.push({ x: spec.exitX, y: 390, w: 66, h: GROUND - 390, type: "pipe", room: "back", exitOf: null });
        }

        for (const [x, y, kind, item, coinCount] of spec.blocks) pushBlock(x, y, kind, item, coinCount);
        for (const [startX, y, count] of spec.coinRows) {
            for (let i = 0; i < count; i++) addCoin(startX + i * 45, y);
        }
        coins = coinDefs.map(c => ({ ...c, collected: false }));
        coinDefs = [];
    }

    /** 死亡后按原作把整关复位：砖块、金币、敌人、机关全部回到初始状态，只保留分数与生命 */
    function rebuildStage() {
        buildLevel();
        coins = coinDefs.map(c => ({ ...c, collected: false }));
        coinDefs = [];
        particles = [];
        popups = [];
        coinPops = [];
    }

    function respawn() {
        const point = checkpoints[checkpointIndex];
        inRoom = null;
        savedMain = null;
        warp = null;
        flagRise = 0;
        rebuildStage();
        game.time = preset.time;
        player = {
            x: point.x, y: point.y - H_SMALL, w: PLAYER_W, h: H_SMALL,
            vx: 0, vy: 0, grounded: true, facing: 1,
            // 落地给 2.4s 保护：检查点旁刷着小怪时，这点时间够它走过去，不会一复活就被撞成连续掉命
            coyote: 0.1, jumpBuffer: 0, invincible: 2.4,
            big: false, fire: false, ducking: false, star: 0,
            groundSolid: null, pipeHold: 0, hidden: false,
            skidding: false, skidSound: false, morph: null, swimKick: 0
        };
        dying = null;
        camera = clampCamera(player.x - 280);
    }

    /** 载入第 index 关。resetRun 为真才清空分数 / 生命 / 金币，过关与传送都只换关卡 */
    function loadLevel(index, resetRun) {
        levelIndex = Math.max(0, Math.min(LEVEL_COUNT - 1, index));
        level = LEVELS[levelIndex];
        checkpoints = toPoints(level.checkpoints);
        P = level.palette;
        checkpointIndex = 0;
        mainProgressX = 0;
        win = null;
        if (resetRun) {
            game.score = 0;
            game.coins = 0;
            game.lives = preset.lives;
            game.defeated = 0;
            game.combo = 0;
            game.elapsed = 0;
        }
        writeResume(levelIndex);
        respawn();
    }

    function reset(startNow, index = 0) {
        inRoom = null;
        savedMain = null;
        warp = null;
        win = null;
        dying = null;
        flagRise = 0;
        shake = 0;
        visualTime = 0;
        clearInput();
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
        loadLevel(index, false);
        pushState(true);
    }

    /** 过关：直接搭下一关，分数 / 生命 / 已吃到的道具形态按原作归回小个子，计时重置 */
    function nextLevel() {
        loadLevel(levelIndex + 1, false);
        game.status = "playing";
        showMessage(`WORLD ${level.name} · ${THEME_NAMES[level.theme]}`, 3.2);
        sfx("flag");
        pushState(true);
    }

    /** 续关：从当前这一关重来，分数保留，生命补回开局数量 */
    function continueFromStage() {
        ensureAudio();
        loadLevel(levelIndex, false);
        game.lives = preset.lives;
        game.status = "playing";
        showMessage(`从 WORLD ${level.name} 继续`, 3);
        lastFrame = performance.now();
        pushState(true);
    }

    function clearInput() {
        input.left = false;
        input.right = false;
        input.jump = false;
        input.run = false;
        input.down = false;
        input.fire = false;
    }

    function showMessage(text, seconds = 2) {
        game.message = text;
        game.messageTime = seconds;
    }

    function start() {
        if (game.status !== "ready") return;
        ensureAudio();
        game.status = "playing";
        lastFrame = performance.now();
        pushState(true);
    }

    function restart(startNow = true) {
        ensureAudio();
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
        if (pressed) ensureAudio();
        if (pressed && game.status === "ready" && action !== "run") start();
        if (action === "jump" && pressed && !input.jump && game.status === "playing") player.jumpBuffer = 0.14;
        if (action === "jump" && !pressed && !level.swim && player.vy < -210) player.vy *= 0.55;
        if (action === "fire" && pressed && !input.fire) shootFireball();
        input[action] = Boolean(pressed);
    }

    function pulse(action) {
        setInput(action, true);
        window.setTimeout(() => setInput(action, false), 140);
    }

    /* ---------- 表现层：飘字、金币上抛、粒子 ---------- */

    function addPopup(x, y, text, color = "#ffffff") {
        popups.push({ x, y, text, color, life: 0.9 });
    }

    function updatePopups(dt) {
        for (const p of popups) {
            p.life -= dt;
            p.y -= 44 * dt;
        }
        popups = popups.filter(p => p.life > 0);
    }

    function addCoinPop(x, y) {
        coinPops.push({ x, y, vy: -430, t: 0 });
    }

    function updateCoinPops(dt) {
        for (const c of coinPops) {
            c.t += dt;
            c.vy += 1500 * dt;
            c.y += c.vy * dt;
        }
        coinPops = coinPops.filter(c => c.t < 0.55);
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

    /* ---------- 形态变化 ---------- */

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

    function startMorph(fromBig, toBig, fromFire, toFire, seconds) {
        player.morph = { t: seconds, fromBig, toBig, fromFire, toFire };
        player.invincible = Math.max(player.invincible, seconds + 0.2);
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
        startMorph(false, true, false, false, 0.6);
        game.score += 1000;
        showMessage("超级形态！可以钻矮洞、顶碎砖块", 2.4);
        sfx("powerup");
        shake = reducedMotion ? 0 : 0.18;
        addParticles(player.x + 15, player.y + player.h / 2, "#ff8f6b", 16, 200);
    }

    function becomeFire() {
        player.fire = true;
        startMorph(true, true, false, true, 0.5);
        game.score += 1000;
        showMessage("火焰形态！按 X 或 J 发射火球", 2.6);
        sfx("powerup");
        addParticles(player.x + 15, player.y + player.h / 2, "#ffd83d", 18, 220);
    }

    /** 受伤降级：火焰 → 超级 → 小个子 */
    function shrink() {
        if (player.fire) {
            player.fire = false;
            startMorph(true, true, true, false, 0.5);
            player.invincible = Math.max(player.invincible, 2.4);
            showMessage("火焰熄灭，退回超级形态", 2);
            sfx("powerdown");
            addParticles(player.x + 15, player.y + player.h / 2, "#ff6b5f", 14, 210);
            return true;
        }
        if (!player.big) return false;
        player.big = false;
        requestDuck(false);
        applyStature();
        startMorph(true, false, false, false, 0.7);
        player.invincible = Math.max(player.invincible, 2.4);
        showMessage("缩小了，小心再来一下", 2);
        sfx("powerdown");
        addParticles(player.x + 15, player.y + player.h / 2, "#ff6b5f", 14, 210);
        return true;
    }

    /* ---------- 激光（挑战档） ---------- */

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

    /* ---------- 结算 / 生命 ---------- */

    function finish(won) {
        if (game.status !== "playing") return;
        game.status = won ? "won" : "lost";
        warp = null;
        win = null;
        dying = null;
        clearInput();
        if (won) {
            game.score += 5000 + Math.floor(game.time) * 10 + game.lives * 1000;
            addParticles(player.x + 15, player.y, "#ffd83d", 70, 330);
            addParticles(player.x + 15, player.y, "#4cd97b", 45, 280);
            writeResume(0);
        }
        const detail = won
            ? "救出公主 · 通关 8 世界 32 关 · 金币 " + game.coins + " · 击败 " + game.defeated
            : `止步 WORLD ${level.name} · 完成 ${levelIndex} / ${LEVEL_COUNT} 关 · 金币 ${game.coins} · 击败 ${game.defeated}`;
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

    /** 全程进度：把「第几关」和「关内走了多远」合成一个 0-1 */
    function runProgress() {
        const within = Math.max(0, Math.min(1, progressX() / level.finishX));
        return Math.min(1, (levelIndex + within) / LEVEL_COUNT);
    }

    /** 掉坑 / 死亡动画结束后回到检查点 */
    function loseLife() {
        game.lives--;
        if (game.lives <= 0) {
            finish(false);
            return;
        }
        respawn();
        showMessage("损失一条生命，返回最近检查点", 2.4);
        pushState(true);
    }

    function damage() {
        if (player.invincible > 0 || player.star > 0 || player.morph) return;
        if (game.status !== "playing" || dying || warp || win) return;
        if (shrink()) {
            pushState(true);
            return;
        }
        // 小个子挨一下就死：先顿住再跳起坠落（官方同款），期间全场停摆，扣命在动画结束时结算
        dying = { t: 0 };
        player.vx = 0;
        player.vy = 0;
        player.ducking = false;
        player.star = 0;
        clearInput();
        sfx("die");
        pushState(true);
    }

    /** 官方：时间到直接判死，大个子也不掉级 */
    function timeUp() {
        if (game.status !== "playing" || dying || warp || win) return;
        dying = { t: 0 };
        player.vx = 0;
        player.vy = 0;
        player.ducking = false;
        player.star = 0;
        clearInput();
        showMessage("时间到！", 2);
        sfx("die");
        pushState(true);
    }

    function updateDying(dt) {
        dying.t += dt;
        if (dying.t > 0.38) {
            if (player.vy === 0) player.vy = -560;
            player.vy = Math.min(900, player.vy + GRAVITY * dt);
            player.y += player.vy * dt;
        }
        if (dying.t >= 1.5) loseLife();
    }

    /* ---------- 加分 ---------- */

    /** 连踩加分：100 → 200 → 400 …→ 8000，再多踩一段给 1UP（原作同款） */
    function awardStomp(x, y) {
        if (game.combo >= STOMP_SCORES.length) {
            game.combo = 0;
            grantLife("连续踩踏，额外生命！");
            addPopup(x, y, "1UP", "#4cd97b");
            return;
        }
        const points = STOMP_SCORES[game.combo];
        game.score += points;
        game.combo++;
        addPopup(x, y, String(points), "#ffffff");
    }

    function grantLife(text) {
        game.lives++;
        showMessage(text, 2.4);
        sfx("oneup");
        addParticles(player.x + 15, player.y, "#4cd97b", 16, 220);
    }

    function collectCoin(coin) {
        coin.collected = true;
        game.coins++;
        game.score += 100;
        sfx("coin");
        addParticles(coin.x + 10, coin.y + 12, "#ffd83d", 7, 130);
        if (game.coins >= 100) {
            game.coins -= 100;
            grantLife("集满 100 枚金币，额外生命！");
        }
    }

    /* ---------- 砖块与道具 ---------- */

    /** 顶起砖块时，站在砖面上的敌人会被掀翻，道具会被弹起 */
    function bumpAbove(block) {
        const onTop = (body) =>
            Math.abs(body.y + body.h - block.y) <= 8 &&
            body.x + body.w > block.x && body.x < block.x + block.w;
        for (const enemy of enemies) {
            if (!enemy.alive || enemy.state === "squash" || enemy.state === "flip") continue;
            if (onTop(enemy)) flipEnemy(enemy);
        }
        for (const it of items) {
            if (it.emerge > 0 || !onTop(it)) continue;
            it.vy = -330;
            it.y -= 4;
        }
    }

    function hitBlock(block) {
        if (block.bump > 0) return;
        block.bump = 0.2;
        bumpAbove(block);
        // 用过的砖再顶只会响一声，但照样能掀翻站在上面的敌人
        if (block.used) {
            sfx("bump");
            return;
        }

        // 多金币砖：连顶多次才吐完
        if (block.coinsLeft > 0) {
            block.coinsLeft--;
            if (block.coinsLeft === 0) block.used = true;
            collectCoin({ x: block.x + 10, y: block.y - 26, w: 20, h: 28, collected: false });
            addCoinPop(block.x + 10, block.y - 26);
            return;
        }

        block.used = true;
        // 隐藏砖顶开才显形，里面必定是 1UP
        if (block.type === "hidden") {
            block.type = "question";
            block.item = "oneup";
            showMessage("发现了隐藏砖", 2);
        }
        if (block.item === "coin") {
            collectCoin({ x: block.x + 10, y: block.y - 26, w: 20, h: 28, collected: false });
            addCoinPop(block.x + 10, block.y - 26);
            return;
        }
        spawnItem(block);
    }

    function breakBrick(block) {
        block.broken = true;
        const at = solids.indexOf(block);
        if (at >= 0) solids.splice(at, 1);
        game.score += 50;
        sfx("brick");
        bumpAbove(block);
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

    function spawnItem(block) {
        // 小个子顶到火焰花只会掉蘑菇（官方同款）
        const type = block.item === "flower" && !player.big ? "mushroom" : block.item;
        items.push({
            type, x: block.x + 5, y: block.y, w: 30, h: 30,
            vx: type === "star" ? 130 : type === "flower" ? 0 : 90,
            vy: 0, emerge: 0.34, gone: false
        });
        sfx("emerge");
    }

    function updateItems(dt) {
        for (const it of items) {
            if (it.emerge > 0) {
                it.emerge -= dt;
                it.y -= 90 * dt;
                continue;
            }
            it.x += it.vx * dt;
            // 火焰花原地不动，跳过横向碰撞，否则会被自己脚下的砖块弹开
            if (it.vx !== 0) {
                for (const s of solids) {
                    if (isLift(s) || !overlap(it, s)) continue;
                    it.x = it.vx > 0 ? s.x - it.w : s.x + s.w;
                    it.vx = -it.vx;
                }
            }
            const previousBottom = it.y + it.h;
            it.vy = Math.min(880, it.vy + GRAVITY * dt);
            it.y += it.vy * dt;
            for (const s of solids) {
                if (isLift(s) || !overlap(it, s)) continue;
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
                addPopup(it.x + 15, it.y, "1000", "#ffffff");
                showMessage("已是超级形态，蘑菇折算 1000 分", 2);
                sfx("powerup");
            } else {
                becomeBig();
            }
        } else if (it.type === "flower") {
            if (player.fire) {
                game.score += 1000;
                addPopup(it.x + 15, it.y, "1000", "#ffffff");
                sfx("powerup");
            } else {
                becomeFire();
            }
        } else if (it.type === "star") {
            player.star = 8;
            player.invincible = 0;
            game.score += 1000;
            showMessage("无敌星！横冲直撞 8 秒", 2.4);
            sfx("powerup");
        } else if (it.type === "oneup") {
            grantLife("找到 1UP 蘑菇，生命 +1");
            addPopup(it.x + 15, it.y, "1UP", "#4cd97b");
        }
    }

    /* ---------- 火球 ---------- */

    function shootFireball() {
        if (!player.fire || player.morph || dying || warp || win) return;
        if (game.status !== "playing" || fireballs.length >= MAX_FIREBALLS) return;
        fireballs.push({
            x: player.facing > 0 ? player.x + player.w - 2 : player.x - 14,
            y: player.y + player.h * 0.42,
            w: 16, h: 16,
            vx: player.facing * FIREBALL_SPEED, vy: 140,
            life: 3.2, explode: 0, dead: false
        });
        sfx("fireball");
    }

    function updateFireballs(dt) {
        for (const f of fireballs) {
            if (f.explode > 0) {
                f.explode -= dt;
                if (f.explode <= 0) f.dead = true;
                continue;
            }
            f.life -= dt;
            f.x += f.vx * dt;
            const probe = { x: f.x, y: f.y + 2, w: f.w, h: f.h - 4 };
            for (const s of solids) {
                if (isLift(s) || !overlap(probe, s)) continue;
                f.explode = 0.16;
                break;
            }
            const previousBottom = f.y + f.h;
            f.vy = Math.min(700, f.vy + GRAVITY * 0.8 * dt);
            f.y += f.vy * dt;
            for (const s of solids) {
                if (isLift(s) || !overlap(f, s)) continue;
                if (f.vy >= 0 && previousBottom <= s.y + 9) {
                    f.y = s.y - f.h;
                    f.vy = FIREBALL_BOUNCE;
                } else {
                    f.explode = 0.16;
                }
            }
            if (f.explode > 0) continue;
            for (const enemy of enemies) {
                if (!enemy.alive || enemy.state === "squash" || enemy.state === "flip") continue;
                if (!overlap(f, enemy)) continue;
                flipEnemy(enemy);
                f.explode = 0.16;
                break;
            }
            if (f.explode > 0) continue;
            for (const plant of plants) {
                if (plant.dead || !overlap(f, plantRect(plant))) continue;
                killPlant(plant);
                f.explode = 0.16;
                break;
            }
            // 官方：火球对库巴没用，只能去摸斧子
            const target = bosses.find(a => !a.cleared && overlap(f, a.boss));
            if (target) {
                f.explode = 0.16;
                addParticles(f.x + 8, f.y + 8, "#ffffff", 6, 120);
                showMessage("火球对库巴没用，去摸那把斧子！", 2.2);
            }
            if (f.life <= 0 || f.y > HEIGHT + 40 || f.x < camera - 60 || f.x > camera + WIDTH + 60) f.dead = true;
        }
        fireballs = fireballs.filter(f => !f.dead);
    }

    /* ---------- 食人花 ---------- */

    function plantOffset(plant) {
        const t = plant.t;
        if (t < PLANT_WAIT) return 0;
        if (t < PLANT_WAIT + PLANT_RISE) return (t - PLANT_WAIT) / PLANT_RISE;
        if (t < PLANT_WAIT + PLANT_RISE + PLANT_STAY) return 1;
        return Math.max(0, 1 - (t - PLANT_WAIT - PLANT_RISE - PLANT_STAY) / PLANT_SINK);
    }

    function plantRect(plant) {
        const risen = PLANT_H * plantOffset(plant);
        return {
            x: plant.pipe.x + (plant.pipe.w - PLANT_W) / 2,
            y: plant.pipe.y - risen,
            w: PLANT_W,
            h: risen
        };
    }

    function killPlant(plant) {
        plant.dead = true;
        game.score += 200;
        game.defeated++;
        addPopup(plant.pipe.x + plant.pipe.w / 2, plant.pipe.y - 30, "200", "#ffffff");
        addParticles(plant.pipe.x + plant.pipe.w / 2, plant.pipe.y - 20, "#d43b2f", 14, 200);
        sfx("stomp");
    }

    function updatePlants(dt) {
        const cycle = PLANT_WAIT + PLANT_RISE + PLANT_STAY + PLANT_SINK;
        for (const plant of plants) {
            if (plant.dead) continue;
            const wasWaiting = plant.t < PLANT_WAIT;
            plant.t += dt;
            if (plant.t >= cycle) plant.t -= cycle;
            // 玩家就站在管口旁边时不出头（官方同款），否则等于白给
            if (wasWaiting && plant.t >= PLANT_WAIT) {
                const near = Math.abs(player.x + player.w / 2 - (plant.pipe.x + plant.pipe.w / 2)) < 72;
                if (near) plant.t = PLANT_WAIT - 0.45;
                else sfx("plant");
            }
            const rect = plantRect(plant);
            if (rect.h <= 4 || !overlap(player, rect)) continue;
            if (player.star > 0) killPlant(plant);
            else damage();
        }
    }

    /* ---------- 移动平台 ---------- */

    function updateLifts(dt) {
        for (const lift of lifts) {
            lift.phase += dt;
            const k = 0.5 - 0.5 * Math.cos(lift.phase / lift.period * Math.PI * 2);
            const nextX = lift.baseX + lift.dx * k;
            const nextY = lift.baseY + lift.dy * k;
            const movedX = nextX - lift.x;
            lift.x = nextX;
            lift.y = nextY;
            if (player.groundSolid === lift && !warp && !win) {
                player.x += movedX;
                player.y = lift.y - player.h;
            }
        }
    }

    /* ---------- 玩家 ---------- */

    function updateHorizontal(dt) {
        const direction = Number(input.right) - Number(input.left);
        const drag = level.swim ? SWIM_DRAG : 1;
        const maxSpeed = preset.speed * (input.run ? 1.24 : 1) * (player.ducking ? 0.34 : 1) * drag;
        const targetSpeed = direction * maxSpeed;
        player.skidding = false;

        if (direction === 0) {
            const friction = (player.grounded ? (player.ducking ? 2400 : 1900) : level.swim ? 520 : 260) * dt;
            player.vx = Math.abs(player.vx) <= friction ? 0 : player.vx - Math.sign(player.vx) * friction;
            player.skidSound = false;
            return;
        }

        // 高速反向：先刹停再掉头，期间不能加速，脚底冒烟
        if (player.grounded && Math.sign(player.vx) === -direction && Math.abs(player.vx) > SKID_SPEED) {
            player.skidding = true;
            const decel = SKID_DECEL * dt;
            player.vx = Math.abs(player.vx) <= decel ? 0 : player.vx - Math.sign(player.vx) * decel;
            if (!player.skidSound) {
                player.skidSound = true;
                sfx("skid");
            }
            if (!reducedMotion && Math.random() < 0.5) {
                addParticles(player.x + player.w / 2, player.y + player.h, "#e8d7b5", 1, 60);
            }
            return;
        }

        player.skidSound = false;
        const acceleration = player.grounded ? 1650 : 1150;
        player.vx += Math.sign(targetSpeed - player.vx) * Math.min(Math.abs(targetSpeed - player.vx), acceleration * dt);
        player.facing = direction;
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
        // 水底：重力与下落上限都压低，靠划水上浮，掉进坑里也不会瞬间淹死
        const gravity = level.swim ? GRAVITY * 0.2 : GRAVITY;
        const maxFall = level.swim ? 180 : 900;
        player.vy = Math.min(maxFall, player.vy + gravity * dt);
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
        if (best.type === "question" || best.type === "hidden" || best.multi) hitBlock(best);
        else if (best.type === "brick") {
            if (player.big) breakBrick(best);
            else {
                best.bump = 0.2;
                bumpAbove(best);
                sfx("bump");
            }
        } else sfx("bump");
    }

    function tryEnterPipe(dt) {
        const pipe = player.groundSolid;
        const centered = pipe && Math.abs(player.x + player.w / 2 - (pipe.x + pipe.w / 2)) <= 18;
        const enterable = pipe && (pipe.room || pipe.warpTo !== undefined);
        if (!enterable || !input.down || !player.grounded || !centered) {
            player.pipeHold = 0;
            return false;
        }
        player.pipeHold += dt;
        if (player.pipeHold < 0.42) return false;
        requestDuck(false);
        warp = { phase: "sink", t: 0, pipe, speed: (player.h + 22) / 0.42 };
        clearInput();
        sfx("pipe");
        return true;
    }

    function swapWarpWorld() {
        // 传送区的管道：直接跳到后面的世界，不返回本关
        if (warp.pipe.warpTo !== undefined) {
            const target = warp.pipe.warpTo;
            loadLevel(target, false);
            warp = null;
            showMessage(`传送成功 · 直达 WORLD ${level.name}`, 3.2);
            sfx("checkpoint");
            pushState(true);
            return;
        }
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
        savedMain = { solids, coins, enemies, items, lifts, plants, bars, checkpointIndex };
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
        lifts = main.lifts;
        plants = main.plants;
        bars = main.bars;
        checkpointIndex = main.checkpointIndex;
        inRoom = null;
        savedMain = null;
        fireballs = [];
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

        // 变身动画期间原地定住（官方同款），期间不会受伤
        if (player.morph) {
            player.morph.t -= dt;
            if (player.morph.t > 0) return;
            player.morph = null;
        }

        requestDuck(input.down && player.grounded);

        // 水底：按住跳跃会按节奏一下一下划水，而不是只靠一次离地判定
        if (level.swim) {
            player.swimKick = Math.max(0, player.swimKick - dt);
            if (input.jump && player.swimKick <= 0) {
                player.swimKick = 0.3;
                player.jumpBuffer = 0.14;
            }
        }

        if (player.jumpBuffer > 0 && (level.swim ? true : player.coyote > 0) && !player.ducking) {
            // 水底靠划水上浮，不看地面判定；岸上仍是起跳初速随水平速度加成，全速助跑能多跳约三成
            const speedRatio = Math.min(1, Math.abs(player.vx) / (preset.speed * 1.24));
            player.vy = level.swim ? SWIM_KICK : JUMP_V * (1 + JUMP_SPEED_BONUS * speedRatio);
            player.grounded = false;
            player.groundSolid = null;
            player.coyote = 0;
            player.jumpBuffer = 0;
            sfx(player.big ? "jumpBig" : "jump");
            addParticles(player.x + 15, player.y + player.h, "#e8d7b5", 4, 65);
        }

        updateHorizontal(dt);
        resolveHorizontal(dt);
        resolveVertical(dt);
        if (!inRoom && player.x > mainProgressX) mainProgressX = player.x;

        if (tryEnterPipe(dt)) return;
        // 城堡的坑里是熔岩：碰到液面立刻掉命，不用等坠出画面
        if (level.lava && !inRoom && !player.groundSolid && player.y + player.h > GROUND + 26) {
            addParticles(player.x + 15, GROUND + 10, "#ff9a3d", 14, 180);
            loseLife();
            return;
        }
        if (player.y > HEIGHT + 70) loseLife();
    }

    /* ---------- 敌人 ---------- */

    function reviveKoopa(enemy) {
        enemy.state = "walk";
        enemy.y += enemy.h - 44;
        enemy.h = 44;
        enemy.timer = 0;
    }

    function shellify(enemy) {
        enemy.state = "shell";
        enemy.timer = 0;
        enemy.rest = 0.6;
        enemy.y += enemy.h - 24;
        enemy.h = 24;
    }

    /** 被顶砖 / 火球 / 无敌星掀翻：翻个身飞出去 */
    function flipEnemy(enemy) {
        if (!enemy.alive || enemy.state === "squash" || enemy.state === "flip") return;
        enemy.state = "flip";
        enemy.vy = -430;
        enemy.vx = (Math.random() < 0.5 ? -1 : 1) * 70;
        game.defeated++;
        awardStomp(enemy.x + enemy.w / 2, enemy.y);
        addParticles(enemy.x + enemy.w / 2, enemy.y + 10, "#ffd83d", 12, 220);
        sfx("kick");
    }

    function updateEnemies(dt) {
        for (const enemy of enemies) {
            if (!enemy.alive) continue;
            if (enemy.state === "squash") {
                enemy.timer -= dt;
                if (enemy.timer <= 0) enemy.alive = false;
                continue;
            }
            if (enemy.state === "flip") {
                enemy.vy = Math.min(900, enemy.vy + GRAVITY * dt);
                enemy.x += enemy.vx * dt;
                enemy.y += enemy.vy * dt;
                if (enemy.y > HEIGHT + 60) enemy.alive = false;
                continue;
            }
            // 进入画面才开始行动，避免屏幕外的敌人自己走进坑里
            if (!enemy.active) {
                if (enemy.x > camera + WIDTH + 60) continue;
                enemy.active = true;
            }

            // 水底鱼：只在水里横向巡游并轻微上下浮动，不受重力
            if (enemy.state === "swim") {
                enemy.timer += dt;
                enemy.x += enemy.dir * preset.enemySpeed * 1.6 * dt;
                for (const s of solids) {
                    if (isLift(s) || !overlap(enemy, s)) continue;
                    enemy.x = enemy.dir > 0 ? s.x - enemy.w : s.x + s.w;
                    enemy.dir = -enemy.dir;
                }
                enemy.y += Math.sin(enemy.timer * 2.2 + enemy.x * 0.02) * 16 * dt;
                enemy.y = Math.min(GROUND - enemy.h, Math.max(196, enemy.y));
                if (overlap(player, enemy)) handleEnemyTouch(enemy, dt);
                continue;
            }

            const speed = enemy.state === "slide" ? 430 : enemy.state === "shell" ? 0 : preset.enemySpeed;
            enemy.x += enemy.dir * speed * dt;
            const probe = { x: enemy.x, y: enemy.y + 2, w: enemy.w, h: enemy.h - 4 };
            for (const s of solids) {
                if (isLift(s) || !overlap(probe, s)) continue;
                enemy.x = enemy.dir > 0 ? s.x - enemy.w : s.x + s.w;
                enemy.dir = -enemy.dir;
                if (enemy.state === "slide") {
                    shake = reducedMotion ? 0 : Math.max(shake, 0.1);
                    sfx("bump");
                }
            }
            if (enemy.state === "slide") {
                for (const other of enemies) {
                    if (other === enemy || !other.alive || other.state === "squash" || other.state === "flip") continue;
                    if (!overlap(enemy, other)) continue;
                    flipEnemy(other);
                }
            }

            const previousBottom = enemy.y + enemy.h;
            enemy.vy = Math.min(900, enemy.vy + GRAVITY * dt);
            enemy.y += enemy.vy * dt;
            let ground = null;
            for (const s of solids) {
                if (isLift(s) || !overlap(enemy, s) || previousBottom > s.y + 9) continue;
                if (ground === null || s.y < ground.y) ground = s;
            }
            if (ground) {
                enemy.y = ground.y - enemy.h;
                enemy.vy = 0;
            }
            // 走出平台边缘会掉下去，掉进坑就没了
            if (enemy.y > HEIGHT + 60) {
                enemy.alive = false;
                continue;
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

    function handleEnemyTouch(enemy, dt) {
        if (player.star > 0) {
            flipEnemy(enemy);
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
        sfx("stomp");
        if (enemy.kind === "fish") {
            flipEnemy(enemy);
            player.vy = -260;
            return;
        }
        if (enemy.kind === "goomba") {
            enemy.state = "squash";
            enemy.timer = 0.36;
            player.vy = -390;
            game.defeated++;
            awardStomp(enemy.x + 17, enemy.y);
            addParticles(enemy.x + 17, enemy.y + 12, "#9a5b35", 10, 150);
            return;
        }
        if (enemy.state === "walk") {
            shellify(enemy);
            player.vy = -390;
            game.defeated++;
            awardStomp(enemy.x + 16, enemy.y);
            addParticles(enemy.x + 16, enemy.y + 10, "#4cd97b", 9, 150);
            showMessage("踩出龟壳，再碰一下就踢飞", 2.2);
        } else if (enemy.state === "slide") {
            shellify(enemy);
            player.vy = -240;
            showMessage("踩停龟壳，再碰一下就踢飞", 1.6);
        } else {
            // 静止龟壳只把玩家弹开，不能再重置 rest，否则会一直踩着踢不动
            player.vy = -240;
        }
    }

    function kickShell(enemy) {
        enemy.state = "slide";
        enemy.timer = 0;
        enemy.active = true;
        enemy.dir = player.x + player.w / 2 < enemy.x + enemy.w / 2 ? 1 : -1;
        player.invincible = Math.max(player.invincible, 0.3);
        game.score += 400;
        addPopup(enemy.x + enemy.w / 2, enemy.y, "400", "#ffffff");
        addParticles(enemy.x + 12, enemy.y + 10, "#8ce0a0", 8, 200);
        showMessage("龟壳发射！", 1.4);
        sfx("kick");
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

    /* ---------- 城堡火柱 ---------- */

    /** 一根火柱 = 一个轴心 + arms 条火焰，每条 4 颗火球依次排开 */
    function barBalls(bar) {
        const list = [];
        for (let a = 0; a < bar.arms; a++) {
            const ang = bar.angle + a * Math.PI * 2 / bar.arms;
            for (let k = 1; k <= 4; k++) {
                const r = bar.len * k / 4;
                list.push({ x: bar.x + Math.cos(ang) * r, y: bar.y + Math.sin(ang) * r, r: 7 });
            }
        }
        return list;
    }

    function circleHitsRect(c, rect) {
        const nx = Math.max(rect.x, Math.min(c.x, rect.x + rect.w));
        const ny = Math.max(rect.y, Math.min(c.y, rect.y + rect.h));
        const dx = c.x - nx;
        const dy = c.y - ny;
        return dx * dx + dy * dy <= c.r * c.r;
    }

    function updateBars(dt) {
        if (inRoom || !bars.length) return;
        for (const bar of bars) {
            bar.angle += bar.speed * dt;
            if (bar.x < camera - 120 || bar.x > camera + WIDTH + 120) continue;
            if (dying || win || warp || player.invincible > 0 || player.star > 0) continue;
            for (const ball of barBalls(bar)) {
                if (!circleHitsRect(ball, player)) continue;
                damage();
                break;
            }
        }
    }

    /* ---------- 库巴与斧头吊桥 ---------- */

    const BOSS_W = 76;
    const BOSS_H = 76;

    function updateBosses(dt) {
        for (const arena of bosses) {
            updateOneBoss(dt, arena);
            updateArenaBalls(dt, arena);
        }
    }

    function updateOneBoss(dt, arena) {
        const boss = arena.boss;
        if (boss.state === "gone") return;

        // 抽桥之后只管往下掉进熔岩，不再来回喷火
        if (boss.state === "fall") {
            boss.vy = Math.min(900, boss.vy + GRAVITY * dt);
            boss.y += boss.vy * dt;
            if (boss.y > GROUND + 40) {
                boss.state = "gone";
                addParticles(boss.x + BOSS_W / 2, GROUND + 10, "#ff7a2f", 30, 260);
                addParticles(boss.x + BOSS_W / 2, GROUND + 10, "#ffd83d", 18, 200);
                sfx("bridge");
            }
            return;
        }

        if (arena.cleared || inRoom) return;

        // 桥上左右来回，偶尔起身吼一声；heat 越高跑得越快、跳得越勤
        boss.x += boss.dir * (66 + level.world * 7) * arena.heat * dt;
        if (boss.x <= boss.min) { boss.x = boss.min; boss.dir = 1; }
        if (boss.x >= boss.max) { boss.x = boss.max; boss.dir = -1; }

        boss.timer += dt;
        if (boss.grounded && boss.timer > 2.3 / arena.heat) {
            boss.timer = 0;
            boss.vy = -330;
            boss.grounded = false;
            sfx("bossRoar");
        }
        if (!boss.grounded) {
            boss.vy = Math.min(900, boss.vy + GRAVITY * dt);
            boss.y += boss.vy * dt;
            const floor = arena.spec.bridge.y - BOSS_H;
            if (boss.y >= floor) { boss.y = floor; boss.vy = 0; boss.grounded = true; }
        }

        // 朝玩家的方向喷火球，最后一场一次两发
        boss.attack -= dt;
        boss.mouth = Math.max(0, boss.mouth - dt);
        if (boss.attack <= 0 && arena.balls.length < 3 && !dying && !win) {
            boss.attack = Math.max(0.85, (1.9 - level.world * 0.08) / arena.heat);
            boss.mouth = 0.32;
            const fromX = boss.x + (boss.dir > 0 ? boss.w - 6 : -14);
            const shots = arena.heat > 1.6 ? 2 : 1;
            for (let i = 0; i < shots; i++) {
                arena.balls.push({
                    x: fromX, y: boss.y + 16 + i * 26, w: 22, h: 22,
                    vx: boss.dir * (180 + level.world * 9), dead: false
                });
            }
            sfx("bossBall");
        }

        if (overlap(player, boss)) damage();
    }

    function updateArenaBalls(dt, arena) {
        if (!arena.balls.length || inRoom) return;
        for (const ball of arena.balls) {
            ball.x += ball.vx * dt;
            if (ball.x < arena.spec.bridge.x - 260 || ball.x > arena.spec.gate + 120) { ball.dead = true; continue; }
            for (const s of solids) {
                if (isLift(s) || !overlap(ball, s)) continue;
                ball.dead = true;
                addParticles(ball.x + 10, ball.y + 10, "#ff9a3d", 6, 120);
                sfx("bump");
                break;
            }
            if (!ball.dead && overlap(ball, player)) {
                ball.dead = true;
                damage();
            }
        }
        arena.balls = arena.balls.filter(b => !b.dead);
    }

    /** 一场一场来：只有最左边那座还没清的厅里的斧子会被摸到 */
    function checkAxes() {
        for (const arena of bosses) {
            if (arena.cleared) continue;
            if (overlap(player, arena.axe)) triggerAxe(arena);
            return;
        }
    }

    /** 摸到斧子：抽掉这一场的吊桥，库巴掉进熔岩。前两场继续往前打，最后一场才走通关的门 */
    function triggerAxe(arena) {
        arena.cleared = true;
        arena.dropTimer = 0;
        game.score += 5000;
        addPopup(arena.axe.x, arena.axe.y - 24, "5000", "#ffd83d");
        solids = solids.filter(s => s !== arena.plank && s !== arena.gate);
        arena.balls = [];
        if (arena.boss.state === "pace") { arena.boss.state = "fall"; arena.boss.vy = -150; }
        shake = reducedMotion ? 0 : 0.5;
        sfx("axe");
        if (arena.final) {
            clearInput();
            showMessage("斧子落下，最后的库巴掉进了熔岩！", 2.6);
        } else {
            const left = bosses.filter(b => !b.cleared).length;
            showMessage(`吊桥塌了！前面还有 ${left} 个库巴`, 2.6);
        }
        pushState(true);
    }

    /** 塌桥动画结束后：中间场交还操作权，最后一场走门见公主 */
    function updateBossDrops(dt) {
        for (const arena of bosses) {
            if (!arena.cleared || arena.done) continue;
            arena.dropTimer += dt;
            if (arena.dropTimer < 1.5) continue;
            arena.done = true;
            if (!arena.final) continue;
            stageBonus();
            win = { phase: "walk", t: 0, fireworks: 0, princess: levelIndex === LEVEL_COUNT - 1 };
            showMessage(win.princess ? "公主就在最后的门里！" : "通路打开，进下一关", 2.6);
            sfx("clear");
        }
    }

    /* ---------- 过关 ---------- */

    function flagScore(ratio) {
        if (ratio >= 0.9) return FLAG_SCORES[4];
        if (ratio >= 0.7) return FLAG_SCORES[3];
        if (ratio >= 0.45) return FLAG_SCORES[2];
        if (ratio >= 0.2) return FLAG_SCORES[1];
        return FLAG_SCORES[0];
    }

    /** 每关收尾的过关奖励：剩余时间按秒折算，官方同款节奏 */
    function stageBonus() {
        const bonus = 1000 + Math.floor(game.time) * 5;
        game.score += bonus;
        addPopup(player.x + 20, player.y - 26, String(bonus), "#9fe0b0");
    }

    function startWin() {
        // 地下 / 水底 / 城堡没有旗杆，直接走进出口门
        if (level.finish === "door") {
            stageBonus();
            win = { phase: "walk", t: 0, fireworks: 0 };
            player.vy = 0;
            player.ducking = false;
            player.morph = null;
            applyStature();
            clearInput();
            showMessage("抵达出口！", 1.6);
            sfx("flag");
            return;
        }
        const top = GROUND - 210;
        const bottom = GROUND - player.h;
        const ratio = 1 - Math.min(1, Math.max(0, (player.y - top) / Math.max(1, bottom - top)));
        const points = flagScore(ratio);
        game.score += points;
        addPopup(level.finishX - 30, player.y, String(points), "#ffd83d");
        stageBonus();
        win = {
            phase: "pole", t: 0, bottom,
            slideFrom: Math.max(top, player.y),
            // 官方：剩余时间的个位数是 1 / 3 / 6 才会放烟花
            fireworks: [1, 3, 6].includes(Math.floor(game.time) % 10) ? Math.floor(game.time) % 10 : 0
        };
        player.x = level.finishX - player.w + 10;
        player.vx = 0;
        player.vy = 0;
        player.ducking = false;
        player.morph = null;
        applyStature();
        flagRise = 0;
        clearInput();
        showMessage("抓住旗杆！", 1.6);
        sfx("flag");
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
            if (player.x >= level.castleX + 46) {
                win.phase = "door";
                win.t = 0;
                player.hidden = true;
                addParticles(level.castleX + 60, GROUND - 40, "#ffd83d", 20, 240);
                sfx("clear");
            }
            return;
        }
        if (win.phase === "door") {
            win.t += dt;
            if (win.t >= 0.9) {
                win.t = 0;
                if (win.princess) {
                    // 8-4：门开了，公主站在旁边，播结局字幕
                    win.phase = "princess";
                    player.hidden = false;
                    player.x = level.castleX + 86;
                    player.y = GROUND - player.h;
                    player.vx = 0;
                    player.facing = 1;
                    sfx("oneup");
                } else {
                    win.phase = "fireworks";
                    win.t = 0.45;
                }
            }
            return;
        }
        if (win.phase === "princess") {
            win.t += dt;
            if (win.t >= 4.4) stageCleared();
            return;
        }
        win.t += dt;
        if (win.t < 0.45) return;
        win.t = 0;
        if (win.fireworks <= 0) {
            stageCleared();
            return;
        }
        win.fireworks--;
        const fx = level.castleX + 10 + Math.random() * 100;
        const fy = 230 + Math.random() * 70;
        game.score += 500;
        addPopup(fx, fy, "500", "#ffd83d");
        addParticles(fx, fy, "#ffd83d", 26, 260);
        addParticles(fx, fy, "#ff6b5f", 16, 200);
        sfx("firework");
    }

    /** 一关的收尾动画放完：还有下一关就自动接上，打完最后一关才算通关 */
    function stageCleared() {
        if (levelIndex < LEVEL_COUNT - 1) nextLevel();
        else finish(true);
    }

    /* ---------- 主循环 ---------- */

    function update(dt) {
        game.elapsed += dt;
        if (!win && !dying) {
            game.time = Math.max(0, game.time - dt);
            if (game.time <= 0) {
                timeUp();
                return;
            }
        }
        if (game.messageTime > 0) {
            game.messageTime -= dt;
            if (game.messageTime <= 0) game.message = "";
        }
        for (const solid of solids) if (solid.bump > 0) solid.bump = Math.max(0, solid.bump - dt);
        updateStarMusic(dt);

        if (dying) {
            updateDying(dt);
            followCamera(dt);
            return;
        }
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

        updateLifts(dt);
        updatePlayer(dt);
        if (game.status !== "playing") return;
        updateEnemies(dt);
        if (game.status !== "playing") return;
        updateCoins();
        updateItems(dt);
        updateFireballs(dt);
        if (!inRoom) updatePlants(dt);
        updateBars(dt);
        updateBosses(dt);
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
            sfx("checkpoint");
            addParticles(checkpoints[i].x + 10, checkpoints[i].y - 70, "#4cd97b", 14, 170);
            break;
        }

        if (bosses.length) {
            updateBossDrops(dt);
            if (!win) checkAxes();
        } else if (player.x + player.w >= level.finishX) {
            startWin();
        }

        followCamera(dt);
    }

    function followCamera(dt) {
        const targetCamera = clampCamera(player.x - 285);
        camera += (targetCamera - camera) * Math.min(1, dt * 8);
        shake = Math.max(0, shake - dt);
    }

    /* ---------- 绘制 ---------- */

    const pal = () => (inRoom ? PALETTES.room : P);

    function drawClouds(dim) {
        const cloudOffset = (camera * 0.22) % 360;
        ctx.fillStyle = dim ? "rgba(226, 236, 255, .55)" : "#ffffff";
        for (let i = -1; i < 5; i++) {
            const x = i * 360 - cloudOffset + 55;
            const y = 92 + (i % 2) * 42;
            ctx.fillRect(x, y + 14, 108, 28);
            ctx.fillRect(x + 20, y, 68, 42);
            ctx.fillRect(x + 30, y - 10, 40, 18);
        }
    }

    function drawStars() {
        ctx.fillStyle = "#eaf2ff";
        for (let i = 0; i < 40; i++) {
            const x = (i * 233 - camera * 0.12) % WIDTH;
            const y = 24 + (i * 97) % 190;
            const twinkle = reducedMotion || (i + Math.floor(visualTime * 2)) % 7 !== 0;
            if (!twinkle) continue;
            ctx.fillRect((x + WIDTH) % WIDTH, y, 3, 3);
        }
    }

    function drawHills(q) {
        const hillOffset = (camera * 0.38) % 430;
        for (let i = -1; i < 4; i++) {
            const x = i * 430 - hillOffset;
            ctx.fillStyle = level.night ? "#1f5a37" : "#49a85b";
            ctx.beginPath();
            ctx.moveTo(x, GROUND);
            ctx.lineTo(x + 110, 300);
            ctx.lineTo(x + 220, GROUND);
            ctx.fill();
            ctx.fillStyle = level.night ? "#2c7047" : "#75c96b";
            ctx.fillRect(x + 82, 338, 18, 26);
            ctx.fillRect(x + 128, 354, 18, 20);
        }
    }

    /** 水底背景：随镜头缓慢飘动的珊瑚与气泡柱 */
    function drawCoral() {
        const offset = (camera * 0.3) % 380;
        for (let i = -1; i < 4; i++) {
            const x = i * 380 - offset + 60;
            ctx.fillStyle = "#155a6e";
            ctx.fillRect(x, 250, 22, GROUND - 250);
            ctx.fillRect(x - 26, 296, 26, 16);
            ctx.fillRect(x + 22, 330, 30, 16);
            ctx.fillStyle = "#1d7c92";
            ctx.fillRect(x + 4, 250, 8, GROUND - 250);
        }
        ctx.fillStyle = "rgba(255, 255, 255, .16)";
        for (let i = 0; i < 14; i++) {
            const x = (i * 137 - camera * 0.5) % WIDTH;
            const rise = reducedMotion ? 0 : (visualTime * 26 + i * 40) % 320;
            ctx.fillRect((x + WIDTH) % WIDTH, GROUND - rise, 6, 6);
        }
    }

    /** 城堡背景：一排石柱和窗口透出的火光 */
    function drawPillars() {
        const offset = (camera * 0.34) % 320;
        for (let i = -1; i < 5; i++) {
            const x = i * 320 - offset;
            ctx.fillStyle = "#241b28";
            ctx.fillRect(x, 120, 46, GROUND - 120);
            ctx.fillStyle = "#332738";
            ctx.fillRect(x + 8, 120, 30, GROUND - 120);
            ctx.fillStyle = "#5a2f18";
            ctx.fillRect(x + 120, 210, 40, 60);
            ctx.fillStyle = "#ff8a3d";
            ctx.fillRect(x + 126, 220 + (reducedMotion ? 0 : Math.sin(visualTime * 3 + i) * 3), 28, 40);
        }
    }

    function drawBackground() {
        const q = pal();
        if (inRoom) {
            ctx.fillStyle = q.skyTop;
            ctx.fillRect(0, 0, WIDTH, HEIGHT);
            ctx.fillStyle = "rgba(255, 255, 255, .04)";
            for (let y = 0; y < HEIGHT; y += 40) ctx.fillRect(0, y, WIDTH, 2);
            return;
        }
        ctx.fillStyle = q.skyTop;
        ctx.fillRect(0, 0, WIDTH, HEIGHT);
        ctx.fillStyle = q.skyBottom;
        ctx.fillRect(0, 250, WIDTH, 200);

        if (q.decor === "stars") {
            drawStars();
            drawClouds(true);
            drawHills(q);
        } else if (q.decor === "hills") {
            drawClouds(false);
            drawHills(q);
        } else if (q.decor === "clouds") {
            drawClouds(false);
        } else if (q.decor === "coral") {
            drawCoral(q);
        } else if (q.decor === "pillars") {
            drawPillars(q);
        }

        ctx.fillStyle = q.horizon;
        ctx.fillRect(0, GROUND - 18, WIDTH, 18);
    }

    /** 城堡的坑里是熔岩：先整条铺满，再由地面板块盖住实地，露出来的正好是缺口 */
    function drawLava() {
        const q = pal();
        if (!level.lava || !q.lava) return;
        ctx.fillStyle = q.lava[0];
        ctx.fillRect(0, GROUND + 6, WIDTH, 100);
        ctx.fillStyle = q.lava[1];
        const shift = Math.round(camera) % 26;
        for (let x = -26; x < WIDTH + 26; x += 26) {
            const bob = reducedMotion ? 0 : Math.sin(visualTime * 3 + x * 0.05) * 4;
            ctx.fillRect(x - shift, GROUND + bob, 14, 8);
        }
        ctx.fillStyle = q.lava[2];
        const drift = Math.round(camera) % 60;
        for (let x = -60; x < WIDTH + 60; x += 60) ctx.fillRect(x - drift, GROUND + 22, 30, 6);
    }

    /** 熔岩上的吊桥：木板 + 两端吊链，摸到斧子就整块被抽掉 */
    function drawBridge(solid) {
        const x = Math.round(solid.x);
        const y = Math.round(solid.y);
        ctx.fillStyle = "#9a92a8";
        ctx.fillRect(x - 4, y - 46, 5, 46);
        ctx.fillRect(x + solid.w - 1, y - 46, 5, 46);
        ctx.fillStyle = "#6b5a3c";
        ctx.fillRect(x, y, solid.w, 9);
        ctx.fillStyle = "#8a7550";
        for (let i = 0; i < solid.w - 20; i += 24) ctx.fillRect(x + i + 2, y, 20, 9);
        ctx.fillStyle = "#4a3f2a";
        ctx.fillRect(x, y + 9, solid.w, 4);
    }

    /** 还没开闸的栅栏，摸过斧子后由 drawDoor 亮出通路 */
    function drawGate(solid) {
        ctx.fillStyle = "#2b2735";
        ctx.fillRect(solid.x, solid.y, solid.w, solid.h);
        ctx.fillStyle = "#8d8497";
        for (let y = solid.y + 8; y < solid.y + solid.h; y += 18) ctx.fillRect(solid.x + 2, y, solid.w - 4, 5);
        ctx.fillStyle = "#574d63";
        ctx.fillRect(solid.x - 6, solid.y, solid.w + 12, 8);
    }

    function drawAxe(arena) {
        if (arena.cleared) return;
        const bob = reducedMotion ? 0 : Math.sin(visualTime * 4) * 3;
        const x = Math.round(arena.axe.x);
        const y = Math.round(arena.axe.y + bob);
        ctx.fillStyle = "rgba(255, 216, 61, .22)";
        ctx.fillRect(x - 8, y - 10, 42, 70);
        ctx.fillStyle = "#7a4312";
        ctx.fillRect(x + 10, y + 16, 6, 40);
        ctx.fillStyle = "#cfd6e6";
        ctx.fillRect(x, y, 26, 18);
        ctx.fillStyle = "#8f9ab0";
        ctx.fillRect(x + 3, y + 4, 20, 5);
    }

    /** 库巴：默认朝左，靠 flip 转向；mouth>0 的那几帧张嘴喷火 */
    function drawBoss(arena) {
        const boss = arena.boss;
        if (boss.state === "gone") return;
        const x = Math.round(boss.x);
        const y = Math.round(boss.y);
        ctx.save();
        if (boss.dir > 0) {
            ctx.translate(x + boss.w / 2, 0);
            ctx.scale(-1, 1);
            ctx.translate(-(x + boss.w / 2), 0);
        }
        const step = reducedMotion || boss.state === "fall" ? 0 : Math.sin(visualTime * 7) * 3;
        ctx.fillStyle = "#2f7a35";
        ctx.fillRect(x + 8, y + 20, 52, 38);
        ctx.fillStyle = "#49a84f";
        ctx.fillRect(x + 14, y + 26, 40, 26);
        ctx.fillStyle = "#e8f0d8";
        for (let i = 0; i < 4; i++) ctx.fillRect(x + 12 + i * 12, y + 14, 8, 9);
        ctx.fillStyle = "#c9a05a";
        ctx.fillRect(x + 44, y + 2, 30, 26);
        ctx.fillStyle = "#f2e6c8";
        ctx.fillRect(x + 46, y - 7, 7, 11);
        ctx.fillRect(x + 61, y - 7, 7, 11);
        ctx.fillStyle = "#241a16";
        ctx.fillRect(x + 54, y + 9, 8, 6);
        ctx.fillStyle = "#ff5a4a";
        ctx.fillRect(x + 64, y + 17, 12, boss.mouth > 0 ? 11 : 5);
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(x + 66, y + 17, 3, 3);
        ctx.fillRect(x + 71, y + 17, 3, 3);
        ctx.fillStyle = "#c9a05a";
        ctx.fillRect(x + 6, y + 56 + step, 16, 16);
        ctx.fillRect(x + 44, y + 56 - step, 18, 16);
        ctx.fillStyle = "#f2e6c8";
        ctx.fillRect(x + 60, y + 28, 12, 13);
        ctx.restore();
    }

    function drawBossBall(ball) {
        const x = Math.round(ball.x);
        const y = Math.round(ball.y);
        const flick = reducedMotion ? 0 : Math.sin(visualTime * 16 + x) * 2;
        ctx.fillStyle = "#ff6a1e";
        ctx.beginPath();
        ctx.arc(x + 11, y + 11, 11 + flick, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#ffd83d";
        ctx.beginPath();
        ctx.arc(x + 11, y + 11, 6, 0, Math.PI * 2);
        ctx.fill();
    }

    function drawGround(solid) {
        const q = pal().ground;
        ctx.fillStyle = q[0];
        ctx.fillRect(solid.x, solid.y, solid.w, solid.h);
        ctx.fillStyle = q[1];
        ctx.fillRect(solid.x, solid.y, solid.w, 8);
        ctx.fillStyle = q[2];
        for (let y = solid.y + 8; y < solid.y + solid.h; y += 32) {
            ctx.fillRect(solid.x, y, solid.w, 3);
            const offset = ((y - solid.y) / 32) % 2 === 0 ? 0 : 20;
            for (let x = solid.x - offset; x < solid.x + solid.w; x += 40) ctx.fillRect(x, y, 3, 32);
        }
        ctx.fillStyle = q[3];
        for (let x = solid.x + 8; x < solid.x + solid.w; x += 40) ctx.fillRect(x, solid.y + 13, 22, 5);
    }

    function drawStone(solid) {
        const q = pal().stone;
        ctx.fillStyle = q[0];
        ctx.fillRect(solid.x, solid.y, solid.w, solid.h);
        ctx.fillStyle = q[1];
        ctx.fillRect(solid.x, solid.y, solid.w, 6);
        ctx.fillStyle = q[2];
        for (let y = solid.y + 14; y < solid.y + solid.h; y += 28) ctx.fillRect(solid.x, y, solid.w, 3);
        for (let x = solid.x + 20; x < solid.x + solid.w; x += 40) ctx.fillRect(x, solid.y, 3, solid.h);
    }

    function drawPlatform(solid) {
        const q = pal().platform;
        ctx.fillStyle = q[0];
        ctx.fillRect(solid.x, solid.y, solid.w, solid.h);
        ctx.fillStyle = q[1];
        ctx.fillRect(solid.x, solid.y, solid.w, 7);
        ctx.fillStyle = q[2];
        for (let x = solid.x; x < solid.x + solid.w; x += 32) ctx.fillRect(x, solid.y + 7, 3, solid.h - 7);
        ctx.fillRect(solid.x, solid.y + solid.h - 4, solid.w, 4);
    }

    function drawLift(solid) {
        const x = Math.round(solid.x);
        const y = Math.round(solid.y);
        ctx.fillStyle = "#b3651d";
        ctx.fillRect(x, y, solid.w, solid.h);
        ctx.fillStyle = "#f6b23c";
        ctx.fillRect(x, y, solid.w, 5);
        ctx.fillStyle = "#7a4312";
        ctx.fillRect(x, y + solid.h - 3, solid.w, 3);
        // 平台面上的箭头标出运行方向
        ctx.fillStyle = "#fff3c4";
        if (solid.dx !== 0) {
            ctx.fillRect(x + 8, y + 6, solid.w - 16, 3);
            ctx.fillRect(x + solid.w - 14, y + 4, 6, 7);
        } else {
            ctx.fillRect(x + solid.w / 2 - 2, y + 5, 4, 7);
            ctx.fillRect(x + solid.w / 2 - 5, y + 5, 10, 3);
        }
    }

    function drawPipe(solid) {
        const q = pal().pipe;
        const open = Boolean(solid.room) || solid.warpTo !== undefined;
        ctx.fillStyle = q[3];
        ctx.fillRect(solid.x + 6, solid.y + 20, solid.w - 12, solid.h - 20);
        ctx.fillStyle = q[1];
        ctx.fillRect(solid.x + 11, solid.y + 20, 15, solid.h - 20);
        ctx.fillStyle = q[2];
        ctx.fillRect(solid.x + 15, solid.y + 20, 7, solid.h - 20);
        ctx.fillStyle = q[0];
        ctx.fillRect(solid.x, solid.y, solid.w, 24);
        ctx.fillStyle = q[1];
        ctx.fillRect(solid.x + 4, solid.y + 4, solid.w - 8, 16);
        ctx.fillStyle = q[2];
        ctx.fillRect(solid.x + 9, solid.y + 5, 10, 14);
        if (open) {
            ctx.fillStyle = "#0d2b18";
            ctx.fillRect(solid.x + 12, solid.y + 5, solid.w - 24, 13);
            ctx.fillStyle = "#1f4f2c";
            ctx.fillRect(solid.x + 12, solid.y + 14, solid.w - 24, 4);
        }
    }

    /** 传送区里的管道：管口上方立一块写世界编号的牌子 */
    function drawWarpSign(solid) {
        const x = solid.x + solid.w / 2;
        const y = solid.y - 52;
        ctx.fillStyle = "#1d2a44";
        ctx.fillRect(x - 30, y, 60, 34);
        ctx.fillStyle = "#e8d7b5";
        ctx.fillRect(x - 26, y + 4, 52, 26);
        ctx.fillStyle = "#1d2a44";
        ctx.font = "bold 20px ui-monospace, monospace";
        ctx.textAlign = "center";
        ctx.fillText(`${Math.floor(solid.warpTo / STAGE_COUNT) + 1}`, x, y + 26);
    }

    /** 城堡火柱：轴心 + 旋转的火焰链 */
    function drawBar(bar) {
        const q = pal().lava || ["#ff7a2f", "#ffd23f", "#b83a12"];
        ctx.fillStyle = q[2];
        ctx.beginPath();
        ctx.arc(bar.x, bar.y, 9, 0, Math.PI * 2);
        ctx.fill();
        for (const ball of barBalls(bar)) {
            const flick = reducedMotion ? 0 : Math.sin(visualTime * 12 + ball.x) * 1.5;
            ctx.fillStyle = q[0];
            ctx.beginPath();
            ctx.arc(ball.x, ball.y, ball.r + flick, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = q[1];
            ctx.beginPath();
            ctx.arc(ball.x, ball.y, Math.max(2, ball.r - 3), 0, Math.PI * 2);
            ctx.fill();
        }
    }

    /** 地下 / 水底 / 城堡的出口：一扇亮着光的门，代替草地关的旗杆 */
    function drawDoor() {
        const x = level.castleX;
        ctx.fillStyle = pal().stone[2];
        ctx.fillRect(x, GROUND - 120, 120, 120);
        ctx.fillStyle = pal().stone[0];
        ctx.fillRect(x + 8, GROUND - 112, 104, 112);
        ctx.fillStyle = "#0d1120";
        ctx.fillRect(x + 26, GROUND - 92, 68, 92);
        ctx.fillStyle = "rgba(255, 216, 61, .5)";
        ctx.fillRect(x + 34, GROUND - 84, 52, 76);
        ctx.fillStyle = pal().stone[1];
        for (let i = 0; i < 4; i++) ctx.fillRect(x + 8, GROUND - 104 + i * 28, 104, 5);
    }

    /** 食人花：画在管道之前，茎和下半身被管口挡住，看起来就是从管里钻出来 */
    function drawPlant(plant) {
        if (plant.dead) return;
        const risen = PLANT_H * plantOffset(plant);
        if (risen < 2) return;
        const center = Math.round(plant.pipe.x + plant.pipe.w / 2);
        const top = Math.round(plant.pipe.y - risen);
        ctx.fillStyle = "#2f9e57";
        ctx.fillRect(center - 5, top + 18, 10, Math.max(0, risen - 18));
        ctx.fillStyle = "#d43b2f";
        ctx.fillRect(center - 17, top, 34, 22);
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(center - 13, top + 3, 6, 6);
        ctx.fillRect(center + 7, top + 3, 6, 6);
        const mouth = reducedMotion ? 5 : (Math.sin(visualTime * 9) > 0 ? 6 : 3);
        ctx.fillStyle = "#241a16";
        ctx.fillRect(center - 13, top + 12, 26, mouth);
        ctx.fillStyle = "#ffffff";
        for (const tooth of [-11, -3, 5]) ctx.fillRect(center + tooth, top + 12, 4, 3);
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
        const q = pal().brick;
        const bounce = block.bump > 0 ? -Math.sin(block.bump / 0.2 * Math.PI) * 7 : 0;
        const y = block.y + bounce;
        ctx.fillStyle = q[0];
        ctx.fillRect(block.x, y, block.w, block.h);
        ctx.fillStyle = q[1];
        ctx.fillRect(block.x + 2, y + 2, block.w - 4, 5);
        ctx.fillStyle = q[2];
        ctx.fillRect(block.x, y + 19, block.w, 3);
        ctx.fillRect(block.x + 18, y + 6, 3, 13);
        ctx.fillRect(block.x + 9, y + 22, 3, 18);
        ctx.fillRect(block.x + 28, y + 22, 3, 18);
        // 多金币砖还没吐完时，砖面上留一道亮边当记号
        if (block.coinsLeft > 0 && !block.used) {
            ctx.fillStyle = "#ffd83d";
            ctx.fillRect(block.x + 4, y + 34, block.w - 8, 3);
        }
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

    function drawCoinPop(pop) {
        const phase = reducedMotion ? 1 : Math.abs(Math.sin(pop.t * 22));
        const w = 6 + phase * 12;
        const x = pop.x + 10;
        ctx.fillStyle = "#b87508";
        ctx.fillRect(x - w / 2 - 2, pop.y + 3, w + 4, 22);
        ctx.fillStyle = "#ffd83d";
        ctx.fillRect(x - w / 2, pop.y, w, 28);
        ctx.fillStyle = "#fff3a6";
        ctx.fillRect(x - w / 2 + 2, pop.y + 4, Math.max(2, w * 0.22), 17);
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
        if (it.type === "flower") {
            ctx.fillStyle = "#2f9e57";
            ctx.fillRect(x + 13, y + 14, 4, 16);
            ctx.fillRect(x + 6, y + 20, 8, 4);
            ctx.fillRect(x + 16, y + 18, 8, 4);
            ctx.fillStyle = "#ff8a2a";
            ctx.fillRect(x + 5, y + 1, 20, 16);
            ctx.fillStyle = "#ffd83d";
            ctx.fillRect(x + 9, y + 4, 12, 10);
            ctx.fillStyle = "#241a16";
            ctx.fillRect(x + 12, y + 7, 2, 4);
            ctx.fillRect(x + 16, y + 7, 2, 4);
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

    function drawFireball(ball) {
        const x = Math.round(ball.x);
        const y = Math.round(ball.y);
        if (ball.explode > 0) {
            ctx.fillStyle = "#ff8a2a";
            ctx.fillRect(x - 3, y - 3, 22, 22);
            ctx.fillStyle = "#fff3a6";
            ctx.fillRect(x + 2, y + 2, 12, 12);
            return;
        }
        ctx.fillStyle = "#d43b2f";
        ctx.fillRect(x + 2, y, 12, 16);
        ctx.fillRect(x, y + 2, 16, 12);
        ctx.fillStyle = "#ff8a2a";
        ctx.fillRect(x + 4, y + 3, 8, 10);
        ctx.fillStyle = "#fff3a6";
        ctx.fillRect(x + 6, y + 5, 4, 5);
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
        const x = level.castleX;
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
        let x = Math.round(enemy.x);
        const y = Math.round(enemy.y);
        const flipped = enemy.state === "flip";
        ctx.save();
        if (flipped) {
            ctx.translate(x + enemy.w / 2, y + enemy.h / 2);
            ctx.scale(1, -1);
            ctx.translate(-(x + enemy.w / 2), -(y + enemy.h / 2));
        }
        if (enemy.kind === "fish") {
            const fin = reducedMotion ? 0 : Math.sin(visualTime * 9 + enemy.x * 0.05) * 3;
            ctx.fillStyle = "#ff8a3d";
            ctx.fillRect(x + 4, y + 6, 24, 16);
            ctx.fillStyle = "#ffd08a";
            ctx.fillRect(x + 8, y + 10, 14, 8);
            ctx.fillStyle = "#e05a1e";
            ctx.fillRect(x - 4, y + 8 + fin, 10, 12);
            ctx.fillStyle = "#241a16";
            ctx.fillRect(x + (enemy.dir > 0 ? 20 : 8), y + 9, 4, 4);
            ctx.restore();
            return;
        }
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
            } else {
                // 龟壳快醒的时候抖两下，提醒玩家别站在旁边
                if (enemy.state === "shell" && enemy.timer > 4 && !reducedMotion) x += Math.floor(visualTime * 20) % 2 === 0 ? 1 : -1;
                ctx.fillStyle = enemy.state === "slide" ? "#1f7a41" : "#2f9e57";
                ctx.fillRect(x + 1, y + 2, 30, 20);
                ctx.fillStyle = "#8ce0a0";
                ctx.fillRect(x + 6, y + 6, 18, 10);
                ctx.fillStyle = "#155c30";
                ctx.fillRect(x, y + 18, 32, 5);
            }
            ctx.restore();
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
        ctx.restore();
    }

    const PALETTE_NORMAL = { hat: "#d43b2f", skin: "#ffc38d", hair: "#6e3d25", suit: "#2464b8", shoe: "#613b27", gold: "#ffd83d" };
    const PALETTE_FIRE = { hat: "#ffffff", skin: "#ffc38d", hair: "#6e3d25", suit: "#d43b2f", shoe: "#613b27", gold: "#ffd83d" };
    const PALETTE_STAR = [
        { hat: "#ff5a5f", skin: "#ffe1b8", hair: "#6e3d25", suit: "#ffd83d", shoe: "#8a4bd6", gold: "#ffffff" },
        { hat: "#4cd97b", skin: "#ffe1b8", hair: "#6e3d25", suit: "#4a7dff", shoe: "#613b27", gold: "#ffd83d" },
        { hat: "#ffd83d", skin: "#ffe1b8", hair: "#6e3d25", suit: "#ff5a5f", shoe: "#2464b8", gold: "#ffffff" },
        { hat: "#b14cff", skin: "#ffe1b8", hair: "#6e3d25", suit: "#4cd97b", shoe: "#ffd83d", gold: "#ffffff" }
    ];

    function drawPlayer() {
        if (player.hidden) return;
        const blinking = player.invincible > 0 && player.star <= 0 && !player.morph && !reducedMotion && Math.floor(player.invincible * 12) % 2 === 0;
        if (blinking) return;

        const w = player.w;
        const bottom = player.y + player.h;
        let h = player.h;
        let big = player.big;
        let fire = player.fire;
        let duck = player.ducking;
        // 变身动画：在新旧两种形态之间来回闪
        if (player.morph) {
            const first = Math.floor(player.morph.t * 14) % 2 === 0;
            big = first ? player.morph.fromBig : player.morph.toBig;
            fire = first ? player.morph.fromFire : player.morph.toFire;
            h = big ? H_BIG : H_SMALL;
            duck = false;
        }
        const pal = player.star > 0 && !reducedMotion
            ? PALETTE_STAR[Math.floor(player.star * 9) % PALETTE_STAR.length]
            : fire ? PALETTE_FIRE : PALETTE_NORMAL;
        const running = player.grounded && Math.abs(player.vx) > 25;
        const step = running && !reducedMotion ? (Math.sin(visualTime * 18) > 0 ? 3 : -3) : 0;
        const headH = duck ? Math.round(h * 0.46) : (big ? 22 : 17);
        const legsH = duck ? Math.round(h * 0.22) : (big ? 20 : 12);
        const bodyH = Math.max(8, h - headH - legsH);

        ctx.save();
        if (warp) {
            ctx.beginPath();
            ctx.rect(warp.pipe.x - 6, warp.pipe.y - 300, warp.pipe.w + 12, 300);
            ctx.clip();
        }
        ctx.translate(Math.round(player.x + w / 2), Math.round(bottom - h));
        ctx.scale(player.facing, 1);
        // 打滑时身体后仰
        if (player.skidding && !reducedMotion) ctx.rotate(-0.22);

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

    function drawPopups() {
        ctx.font = "bold 15px monospace";
        ctx.textAlign = "center";
        for (const p of popups) {
            ctx.globalAlpha = Math.max(0, Math.min(1, p.life / 0.3));
            ctx.fillStyle = "#1b2b45";
            ctx.fillText(p.text, p.x + 1.5, p.y + 1.5);
            ctx.fillStyle = p.color;
            ctx.fillText(p.text, p.x, p.y);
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

    /** 通关演出：公主站在门右侧等马里奥 */
    function drawPrincess() {
        const x = Math.round(level.castleX + 150);
        const bob = reducedMotion ? 0 : Math.sin(visualTime * 3) * 2;
        const y = GROUND + bob;
        ctx.fillStyle = "#f2c8dc";
        ctx.fillRect(x - 14, y - 46, 28, 46);
        ctx.fillStyle = "#fbe3ee";
        ctx.fillRect(x - 9, y - 46, 10, 30);
        ctx.fillStyle = "#ffd9b0";
        ctx.fillRect(x - 9, y - 66, 18, 18);
        ctx.fillStyle = "#e8b84b";
        ctx.fillRect(x - 11, y - 68, 22, 8);
        ctx.fillRect(x - 11, y - 60, 4, 22);
        ctx.fillRect(x + 7, y - 60, 4, 22);
        ctx.fillStyle = "#ffd83d";
        ctx.fillRect(x - 8, y - 76, 16, 6);
        ctx.fillRect(x - 8, y - 82, 3, 6);
        ctx.fillRect(x - 1, y - 84, 3, 8);
        ctx.fillRect(x + 6, y - 82, 3, 6);
        ctx.fillStyle = "#241a16";
        ctx.fillRect(x - 5, y - 60, 3, 4);
        ctx.fillRect(x + 3, y - 60, 3, 4);
    }

    /** 结局字幕一行行浮出来，官方 8-4 结尾的味道 */
    function drawEnding() {
        const alpha = Math.min(1, win.t / 0.6);
        ctx.fillStyle = `rgba(8, 14, 26, ${0.74 * alpha})`;
        ctx.fillRect(0, 92, WIDTH, 236);
        ctx.textAlign = "center";
        ctx.fillStyle = `rgba(255, 216, 61, ${alpha})`;
        ctx.font = "bold 34px ui-monospace, monospace";
        ctx.fillText("THANK YOU MARIO!", WIDTH / 2, 142);
        const lines = [
            "你的冒险到此结束。",
            "八个世界的库巴都被掀进了熔岩，",
            "蘑菇王国从此交给你守护。",
            "—— 公主 与 奇诺比奥 敬上"
        ];
        ctx.font = "bold 18px ui-monospace, monospace";
        lines.forEach((text, i) => {
            const show = Math.max(0, Math.min(1, (win.t - 0.5 - i * 0.5) / 0.4));
            if (show <= 0) return;
            ctx.fillStyle = `rgba(255, 255, 255, ${show})`;
            ctx.fillText(text, WIDTH / 2, 186 + i * 32);
        });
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
        const form = player.star > 0 ? `无敌 ${player.star.toFixed(1)}` : player.fire ? "火焰" : player.big ? "超级" : "";
        if (form) {
            ctx.fillStyle = player.star > 0 ? "#ffd83d" : player.fire ? "#ffb347" : "#ff8f6b";
            ctx.fillText(form, formX, 28);
            formX += 78;
        }
        if (player.ducking) {
            ctx.fillStyle = "#9fd8ff";
            ctx.fillText("下蹲", formX, 28);
        }

        ctx.fillStyle = "#ffffff";
        ctx.font = "bold 17px monospace";
        ctx.textAlign = "center";
        ctx.fillText(inRoom ? inRoom.label : `WORLD ${level.name}`, WIDTH / 2, 28);
        ctx.textAlign = "right";
        ctx.fillText(`得分 ${String(game.score).padStart(7, "0")}  金币 ${String(game.coins).padStart(2, "0")}  计时 ${formatClock()}`, WIDTH - 20, 28);
        if (game.time <= 30 && game.status === "playing" && !win) {
            ctx.fillStyle = "#ffcf66";
            ctx.textAlign = "center";
            ctx.fillText("时间不足", WIDTH / 2, 70);
        }
        drawProgress();
    }

    /** 右下角一小段条表示全程进度：把 32 关压成一条，旁边标出当前是第几关 */
    function drawProgress() {
        const w = 180, h = 6, x = WIDTH - 20 - w, y = HEIGHT - 42;
        const ratio = runProgress();
        ctx.fillStyle = "rgba(20, 42, 72, .55)";
        ctx.fillRect(x - 6, y - 6, w + 12, h + 22);
        ctx.fillStyle = "rgba(255, 255, 255, .3)";
        ctx.fillRect(x, y, w, h);
        ctx.fillStyle = "#ffd83d";
        ctx.fillRect(x, y, w * ratio, h);
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(x + w * ratio - 1, y - 3, 3, h + 6);
        ctx.font = "bold 12px ui-monospace, monospace";
        ctx.textAlign = "right";
        ctx.fillText(`关卡 ${levelIndex + 1}/${LEVEL_COUNT}`, x + w, y + 15);
    }

    function draw() {
        ctx.imageSmoothingEnabled = false;
        drawBackground();
        const shakeX = shake > 0 && !reducedMotion ? (Math.random() - 0.5) * 9 : 0;
        const shakeY = shake > 0 && !reducedMotion ? (Math.random() - 0.5) * 7 : 0;
        if (!inRoom) drawLava();
        ctx.save();
        ctx.translate(-Math.round(camera) + shakeX, shakeY);

        for (const plant of plants) {
            if (plant.pipe.x + plant.pipe.w >= camera && plant.pipe.x <= camera + WIDTH) drawPlant(plant);
        }
        for (const solid of solids) {
            if (solid.x + solid.w < camera - 30 || solid.x > camera + WIDTH + 30) continue;
            if (solid.type === "ground") drawGround(solid);
            else if (solid.type === "platform") drawPlatform(solid);
            else if (solid.type === "lift") drawLift(solid);
            else if (solid.type === "pipe") drawPipe(solid);
            else if (solid.type === "stone") drawStone(solid);
            else if (solid.type === "brick") drawBrick(solid);
            else if (solid.type === "bridge") drawBridge(solid);
            else if (solid.type === "gate") drawGate(solid);
            else if (solid.type === "question" || solid.type === "hidden") drawQuestion(solid);
        }
        for (const coin of coins) {
            if (coin.x + coin.w >= camera && coin.x <= camera + WIDTH) drawCoin(coin);
        }
        if (inRoom) {
            for (const solid of solids) if (solid.warpTo !== undefined) drawWarpSign(solid);
        } else if (level.finish === "flag") {
            drawFlag(checkpoints[1].x, checkpointIndex >= 1, false);
            drawFlag(checkpoints[2].x, checkpointIndex >= 2, false);
            drawFlag(level.finishX, true, true);
            drawCastle();
        } else {
            drawDoor();
        }
        for (const pop of coinPops) drawCoinPop(pop);
        for (const item of items) drawItem(item);
        for (const solid of solids) {
            if ((solid.room || solid.warpTo !== undefined) && solid.x + solid.w >= camera && solid.x <= camera + WIDTH) drawPipeHint(solid);
        }
        for (const enemy of enemies) {
            if (enemy.x + enemy.w >= camera && enemy.x <= camera + WIDTH) drawEnemy(enemy);
        }
        for (const bar of bars) {
            if (bar.x + bar.len >= camera && bar.x - bar.len <= camera + WIDTH) drawBar(bar);
        }
        for (const arena of bosses) {
            if (arena.spec.bridge.x + 700 < camera || arena.spec.gate > camera + WIDTH) continue;
            if (!inRoom) drawAxe(arena);
            drawBoss(arena);
            for (const ball of arena.balls) drawBossBall(ball);
        }
        if (win && win.phase === "princess") drawPrincess();
        for (const ball of fireballs) drawFireball(ball);
        if (preset.lasers && !inRoom) {
            for (const laser of lasers) {
                if (laser.x2 >= camera && laser.x1 <= camera + WIDTH) drawLaser(laser);
            }
        }
        drawPlayer();
        drawParticles();
        drawPopups();
        ctx.restore();
        // 水底整屏压一层蓝调，玩家一眼看出这一关要游
        if (level.swim && !inRoom) {
            ctx.fillStyle = "rgba(31, 121, 200, .18)";
            ctx.fillRect(0, 0, WIDTH, HEIGHT);
        }
        if (warp) {
            const ramp = warp.phase === "wipe" ? 1 : (warp.phase === "sink" ? warp.t / 0.42 : 1 - warp.t / 0.4);
            ctx.fillStyle = `rgba(8, 14, 26, ${Math.max(0, Math.min(1, ramp))})`;
            ctx.fillRect(0, 0, WIDTH, HEIGHT);
        }
        if (win && win.phase === "princess") drawEnding();
        drawHud();
    }

    function snapshot() {
        return {
            Status: game.status,
            Score: game.score,
            Coins: game.coins,
            Progress: Math.round(runProgress() * 1000) / 10,
            Message: game.message,
            Stage: level.name,
            Theme: THEME_NAMES[level.theme],
            StageIndex: levelIndex + 1,
            StageTotal: LEVEL_COUNT,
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
        if (game.status === "playing" || game.status === "won") {
            updateParticles(dt);
            updatePopups(dt);
            updateCoinPops(dt);
        }
        draw();
        pushState();
        animationId = requestAnimationFrame(frame);
    }

    const keyActions = {
        ArrowLeft: "left", a: "left", A: "left",
        ArrowRight: "right", d: "right", D: "right",
        ArrowUp: "jump", w: "jump", W: "jump", " ": "jump",
        ArrowDown: "down", s: "down", S: "down",
        ShiftLeft: "run", ShiftRight: "run",
        x: "fire", X: "fire", j: "fire", J: "fire"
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
        ensureAudio();
    }

    reset(false, readResume());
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
        continueFromStage,
        togglePause,
        setInput,
        pulse,
        setReducedMotion(value) { reducedMotion = Boolean(value); },
        setMuted(value) {
            muted = Boolean(value);
            if (muted && audio && audio.state === "running") audio.suspend().catch(() => {});
            else if (!muted) ensureAudio();
        },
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
            if (audio && audio.state !== "closed") audio.close().catch(() => {});
            audio = null;
        }
    };
}
