const WIDTH = 960;
const HEIGHT = 540;
const GROUND = 450;
const WORLD_WIDTH = 6200;
const FINISH_X = 5980;
const GRAVITY = 1750;

// 像素心（7×6 个「1」格），画布 HUD 用它表示剩余生命
const HEART = ["0110110", "1111111", "1111111", "0111110", "0011100", "0001000"];

const PRESETS = {
    "简单": { lives: 5, time: 240, speed: 215, enemySpeed: 34, enemyCount: 7, lasers: false },
    "中等": { lives: 3, time: 180, speed: 250, enemySpeed: 50, enemyCount: 10, lasers: false },
    "挑战": { lives: 3, time: 150, speed: 285, enemySpeed: 76, enemyCount: 13, lasers: true }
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
    let questionBlocks = [];
    let coinDefs = [];
    let enemyDefs = [];
    let coins = [];
    let enemies = [];
    let lasers = [];
    let particles = [];
    let checkpointIndex = 0;
    const checkpoints = [
        { x: 80, y: GROUND },
        { x: 2360, y: GROUND },
        { x: 4380, y: GROUND }
    ];
    const input = { left: false, right: false, jump: false, run: false };
    let player;
    let game;

    const overlap = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

    function buildLevel() {
        solids = [];
        questionBlocks = [];
        coinDefs = [];
        enemyDefs = [];
        lasers = [];

        const groundSegments = [
            [0, 1100], [1220, 900], [2240, 950], [3310, 900], [4330, 1050], [5500, 700]
        ];
        for (const [x, w] of groundSegments) solids.push({ x, y: GROUND, w, h: 100, type: "ground" });

        const platforms = [
            [360, 350, 160], [620, 285, 120], [900, 340, 160],
            [1350, 350, 200], [1630, 290, 120], [1930, 355, 160],
            [2400, 340, 200], [2690, 280, 160], [2980, 350, 120],
            [3470, 345, 200], [3760, 285, 120], [4020, 350, 160],
            [4490, 340, 160], [4750, 275, 160], [5060, 350, 200],
            [5650, 340, 160]
        ];
        for (const [x, y, w] of platforms) {
            solids.push({ x, y, w, h: 26, type: "platform" });
            for (let cx = x + 28; cx < x + w - 15; cx += 42) coinDefs.push({ x: cx, y: y - 32 });
        }

        for (const [x, y] of [[760, 390], [1810, 370], [2860, 390], [4210, 370], [5330, 390]]) {
            solids.push({ x, y, w: 66, h: GROUND - y, type: "pipe" });
        }

        for (const [x, y] of [[420, 290], [640, 180], [940, 240], [1420, 290], [1660, 200], [2460, 240], [2730, 190], [3530, 245], [3790, 185], [4560, 240], [4810, 175], [5120, 250], [5710, 240]]) {
            const block = { x, y, w: 40, h: 40, type: "question", used: false, bump: 0 };
            solids.push(block);
            questionBlocks.push(block);
        }

        for (let x = 170; x < FINISH_X - 100; x += 145) {
            const coin = { x: x - 10, y: 397, w: 20, h: 28 };
            if (!solids.some(s => overlap(coin, s))) coinDefs.push(coin);
        }

        for (const [start, end] of [[1100, 1220], [2120, 2240], [3190, 3310], [4210, 4330], [5380, 5500]]) {
            for (let i = 1; i <= 4; i++) {
                coinDefs.push({ x: start + (end - start) * i / 5 - 10, y: 385 - Math.sin(i / 5 * Math.PI) * 52, w: 20, h: 28 });
            }
        }

        const enemyPositions = [
            [520, 430, 710], [990, 930, 1060], [1480, 1370, 1600], [2050, 1960, 2080],
            [2530, 2430, 2680], [3130, 3030, 3150], [3650, 3540, 3760], [4070, 3970, 4170],
            [4610, 4510, 4730], [5160, 5050, 5270], [5720, 5600, 5830], [5900, 5840, 5970],
            [880, 840, 900]
        ];
        for (const [x, min, max] of enemyPositions) {
            enemyDefs.push({ x, y: GROUND - 28, w: 34, h: 28, min, max, dir: x % 2 === 0 ? -1 : 1 });
        }

        const laserPaths = [
            [280, 150, 650, 430], [600, 120, 980, 430], [940, 160, 1320, 430],
            [1280, 110, 1660, 430], [1640, 150, 2020, 430], [2000, 120, 2380, 430],
            [2380, 160, 2760, 430], [2760, 110, 3140, 430], [3140, 150, 3520, 430],
            [3520, 120, 3900, 430], [3900, 160, 4280, 430], [4300, 110, 4680, 430],
            [4680, 150, 5060, 430], [5060, 120, 5440, 430], [5440, 160, 5820, 430],
            [5800, 110, 6160, 430]
        ];
        lasers = laserPaths.map((p, i) => ({ x1: p[0], y1: p[1], x2: p[2], y2: p[3], offset: i * 0.37 }));
    }

    function respawn() {
        const point = checkpoints[checkpointIndex];
        player = {
            x: point.x, y: point.y - 42, w: 30, h: 42,
            vx: 0, vy: 0, grounded: true, facing: 1,
            coyote: 0.1, jumpBuffer: 0, invincible: 0
        };
        camera = Math.max(0, Math.min(WORLD_WIDTH - WIDTH, player.x - 280));
    }

    function reset(startNow) {
        buildLevel();
        coins = coinDefs.map(c => ({ ...c, collected: false }));
        enemies = enemyDefs.slice(0, preset.enemyCount).map(e => ({ ...e, alive: true }));
        checkpointIndex = 0;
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
        clearInput();
        if (won) {
            game.score += 2000 + Math.floor(game.time) * 10 + game.lives * 200;
            addParticles(player.x + 15, player.y, "#ffd83d", 70, 330);
            addParticles(player.x + 15, player.y, "#4cd97b", 45, 280);
        }
        const detail = `金币 ${game.coins} · 击败 ${game.defeated} · 进度 ${Math.min(100, Math.round(player.x / FINISH_X * 100))}%`;
        pushState(true);
        Promise.resolve(callback.invokeMethodAsync("OnGameFinished", {
            Score: game.score,
            Result: won ? "win" : "lose",
            Detail: detail,
            DurationSeconds: Math.floor(game.elapsed)
        })).catch(() => {});
    }

    function damage() {
        if (player.invincible > 0 || game.status !== "playing") return;
        game.lives--;
        player.invincible = 2.2;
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

    function collectCoin(coin) {
        coin.collected = true;
        game.coins++;
        game.score += 100;
        addParticles(coin.x + 10, coin.y + 12, "#ffd83d", 7, 130);
    }

    function hitQuestion(block) {
        if (block.used) return;
        block.used = true;
        block.bump = 0.2;
        game.coins++;
        game.score += 100;
        addParticles(block.x + 20, block.y, "#ffd83d", 9, 160);
    }

    function updatePlayer(dt) {
        player.invincible = Math.max(0, player.invincible - dt);
        player.jumpBuffer = Math.max(0, player.jumpBuffer - dt);
        player.coyote = player.grounded ? 0.1 : Math.max(0, player.coyote - dt);

        if (player.jumpBuffer > 0 && player.coyote > 0) {
            player.vy = -610;
            player.grounded = false;
            player.coyote = 0;
            player.jumpBuffer = 0;
            addParticles(player.x + 15, player.y + 42, "#e8d7b5", 4, 65);
        }

        const direction = Number(input.right) - Number(input.left);
        const maxSpeed = preset.speed * (input.run ? 1.24 : 1);
        const targetSpeed = direction * maxSpeed;
        const acceleration = player.grounded ? 1650 : 1150;
        if (direction !== 0) {
            player.vx += Math.sign(targetSpeed - player.vx) * Math.min(Math.abs(targetSpeed - player.vx), acceleration * dt);
            player.facing = direction;
        } else {
            const friction = (player.grounded ? 1900 : 260) * dt;
            player.vx = Math.abs(player.vx) <= friction ? 0 : player.vx - Math.sign(player.vx) * friction;
        }

        player.x += player.vx * dt;
        for (const solid of solids) {
            if (!overlap(player, solid)) continue;
            if (player.vx > 0) player.x = solid.x - player.w;
            else if (player.vx < 0) player.x = solid.x + solid.w;
            player.vx = 0;
        }
        player.x = Math.max(0, Math.min(WORLD_WIDTH - player.w, player.x));

        const previousY = player.y;
        const previousBottom = player.y + player.h;
        player.vy = Math.min(900, player.vy + GRAVITY * dt);
        player.y += player.vy * dt;
        player.grounded = false;
        for (const solid of solids) {
            if (!overlap(player, solid)) continue;
            if (player.vy >= 0 && previousBottom <= solid.y + 9) {
                player.y = solid.y - player.h;
                player.vy = 0;
                player.grounded = true;
            } else if (player.vy < 0 && previousY >= solid.y + solid.h - 9) {
                player.y = solid.y + solid.h;
                player.vy = 0;
                if (solid.type === "question") hitQuestion(solid);
            }
        }

        if (player.y > HEIGHT + 70) damage();
    }

    function updateEnemies(dt) {
        for (const enemy of enemies) {
            if (!enemy.alive) continue;
            enemy.x += enemy.dir * preset.enemySpeed * dt;
            if (enemy.x <= enemy.min) {
                enemy.x = enemy.min;
                enemy.dir = 1;
            } else if (enemy.x >= enemy.max) {
                enemy.x = enemy.max;
                enemy.dir = -1;
            }
            if (!overlap(player, enemy)) continue;
            if (player.vy > 60 && player.y + player.h - player.vy * dt <= enemy.y + 13) {
                enemy.alive = false;
                player.y = enemy.y - player.h;
                player.vy = -390;
                game.defeated++;
                game.score += 250;
                addParticles(enemy.x + 17, enemy.y + 12, "#9a5b35", 10, 150);
            } else {
                damage();
            }
        }
    }

    function updateCoins() {
        for (const coin of coins) {
            if (!coin.collected && overlap(player, coin)) collectCoin(coin);
        }
    }

    function updateLasers() {
        if (!preset.lasers || player.invincible > 0) return;
        for (const laser of lasers) {
            if (laserState(laser) !== "active") continue;
            if (segmentHitsRect(laser.x1, laser.y1, laser.x2, laser.y2, player)) {
                damage();
                break;
            }
        }
    }

    function update(dt) {
        game.elapsed += dt;
        game.time = Math.max(0, game.time - dt);
        if (game.time <= 0) {
            finish(false);
            return;
        }
        if (game.messageTime > 0) {
            game.messageTime -= dt;
            if (game.messageTime <= 0) game.message = "";
        }
        for (const block of questionBlocks) block.bump = Math.max(0, block.bump - dt);

        updatePlayer(dt);
        if (game.status !== "playing") return;
        updateEnemies(dt);
        if (game.status !== "playing") return;
        updateCoins();
        updateLasers();
        if (game.status !== "playing") return;

        for (let i = checkpointIndex + 1; i < checkpoints.length; i++) {
            if (player.x < checkpoints[i].x) continue;
            checkpointIndex = i;
            game.score += 300;
            showMessage("检查点已激活", 2);
            addParticles(checkpoints[i].x + 10, checkpoints[i].y - 70, "#4cd97b", 14, 170);
            break;
        }

        if (player.x >= FINISH_X) finish(true);
        const targetCamera = Math.max(0, Math.min(WORLD_WIDTH - WIDTH, player.x - 285));
        camera += (targetCamera - camera) * Math.min(1, dt * 8);
        shake = Math.max(0, shake - dt);
    }

    function drawBackground() {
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
    }

    function drawQuestion(block) {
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
        const x = coin.x + coin.w / 2;
        ctx.fillStyle = "#b87508";
        ctx.fillRect(x - w / 2 - 2, coin.y + 3, w + 4, 22);
        ctx.fillStyle = "#ffd83d";
        ctx.fillRect(x - w / 2, coin.y, w, 28);
        ctx.fillStyle = "#fff3a6";
        ctx.fillRect(x - w / 2 + 2, coin.y + 4, Math.max(2, w * 0.22), 17);
    }

    function drawFlag(x, active, finish = false) {
        ctx.fillStyle = "#f4f4f4";
        ctx.fillRect(x, GROUND - (finish ? 210 : 105), 5, finish ? 210 : 105);
        ctx.fillStyle = finish ? "#e53935" : active ? "#42c65c" : "#aab4c2";
        ctx.beginPath();
        ctx.moveTo(x + 5, GROUND - (finish ? 205 : 100));
        ctx.lineTo(x + 48, GROUND - (finish ? 185 : 82));
        ctx.lineTo(x + 5, GROUND - (finish ? 165 : 64));
        ctx.fill();
        ctx.fillStyle = "#ffd83d";
        ctx.fillRect(x - 5, GROUND - 8, 15, 8);
    }

    function drawCastle() {
        const x = 6050;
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
        const step = reducedMotion ? 0 : Math.sin(visualTime * 11 + enemy.x) * 2;
        ctx.fillStyle = "#603721";
        ctx.fillRect(x + 3, y + 7, 28, 16);
        ctx.fillRect(x, y + 12, 34, 10);
        ctx.fillStyle = "#a9683d";
        ctx.fillRect(x + 6, y + 3, 22, 18);
        ctx.fillRect(x + 2, y + 10, 30, 10);
        ctx.fillStyle = "#f6e4c8";
        ctx.fillRect(x + 7, y + 11, 6, 8);
        ctx.fillRect(x + 21, y + 11, 6, 8);
        ctx.fillStyle = "#241a16";
        ctx.fillRect(x + 9, y + 13, 3, 5);
        ctx.fillRect(x + 22, y + 13, 3, 5);
        ctx.fillRect(x + 1, y + 23 + step, 13, 5);
        ctx.fillRect(x + 20, y + 23 - step, 13, 5);
    }

    function drawPlayer() {
        if (player.invincible > 0 && !reducedMotion && Math.floor(player.invincible * 12) % 2 === 0) return;
        const running = player.grounded && Math.abs(player.vx) > 25;
        const step = running && !reducedMotion ? (Math.sin(visualTime * 18) > 0 ? 3 : -3) : 0;
        ctx.save();
        ctx.translate(Math.round(player.x + player.w / 2), Math.round(player.y));
        ctx.scale(player.facing, 1);

        ctx.fillStyle = "#d43b2f";
        ctx.fillRect(-13, 0, 24, 8);
        ctx.fillRect(2, 6, 15, 5);
        ctx.fillStyle = "#f07a65";
        ctx.fillRect(-10, 1, 17, 3);
        ctx.fillStyle = "#6e3d25";
        ctx.fillRect(-13, 8, 7, 12);
        ctx.fillStyle = "#ffc38d";
        ctx.fillRect(-8, 8, 18, 14);
        ctx.fillRect(2, 21, 12, 4);
        ctx.fillStyle = "#33251e";
        ctx.fillRect(3, 11, 3, 4);
        ctx.fillRect(-1, 20, 13, 4);
        ctx.fillStyle = "#d43b2f";
        ctx.fillRect(-12, 22, 24, 8);
        ctx.fillRect(-16, 24, 7, 11);
        ctx.fillRect(9, 24, 7, 11);
        ctx.fillStyle = "#2464b8";
        ctx.fillRect(-9, 27, 20, 10);
        ctx.fillRect(-12, 29 + (player.grounded ? step : -2), 9, 9);
        ctx.fillRect(3, 29 - (player.grounded ? step : -2), 9, 9);
        ctx.fillStyle = "#ffd83d";
        ctx.fillRect(-6, 29, 3, 3);
        ctx.fillRect(4, 29, 3, 3);
        ctx.fillStyle = "#613b27";
        ctx.fillRect(-15, 37, 13, 5);
        ctx.fillRect(2, 37, 14, 5);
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
        for (let i = 0; i < preset.lives; i++) drawHeart(192 + i * 20, 16, i < game.lives);

        ctx.fillStyle = "#ffffff";
        ctx.font = "bold 17px monospace";
        ctx.textAlign = "center";
        ctx.fillText("WORLD 1-1", WIDTH / 2, 28);
        ctx.textAlign = "right";
        ctx.fillText(`得分 ${String(game.score).padStart(6, "0")}  金币 ${String(game.coins).padStart(2, "0")}  计时 ${formatClock()}`, WIDTH - 20, 28);
        if (game.time <= 30 && game.status === "playing") {
            ctx.fillStyle = "#ffcf66";
            ctx.textAlign = "center";
            ctx.fillText("时间不足", WIDTH / 2, 70);
        }
        drawProgress();
    }

    /** 关卡进度收成右下角的一小段条，压在泥地上也看得清 */
    function drawProgress() {
        const w = 180, h = 6, x = WIDTH - 20 - w, y = HEIGHT - 42;
        const ratio = Math.max(0, Math.min(1, player.x / FINISH_X));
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
        }
        for (const coin of coins) {
            if (coin.x + coin.w >= camera && coin.x <= camera + WIDTH) drawCoin(coin);
        }
        drawFlag(checkpoints[1].x, checkpointIndex >= 1);
        drawFlag(checkpoints[2].x, checkpointIndex >= 2);
        drawFlag(FINISH_X, game.status === "won", true);
        drawCastle();
        for (const block of questionBlocks) {
            if (block.x + block.w >= camera && block.x <= camera + WIDTH) drawQuestion(block);
        }
        for (const enemy of enemies) {
            if (enemy.x + enemy.w >= camera && enemy.x <= camera + WIDTH) drawEnemy(enemy);
        }
        if (preset.lasers) {
            for (const laser of lasers) {
                if (laser.x2 >= camera && laser.x1 <= camera + WIDTH) drawLaser(laser);
            }
        }
        drawPlayer();
        drawParticles();
        ctx.restore();
        drawHud();
    }

    function snapshot() {
        return {
            Status: game.status,
            Score: game.score,
            Coins: game.coins,
            Progress: Math.max(0, Math.min(100, Math.round(player.x / FINISH_X * 1000) / 10)),
            Message: game.message,
            LaserWarning: preset.lasers && lasers.some(l => laserState(l) === "warning"),
            LaserActive: preset.lasers && lasers.some(l => laserState(l) === "active")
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
        const action = keyActions[event.key];
        if (!action) return;
        event.preventDefault();
        setInput(action, true);
    }

    function onKeyUp(event) {
        const action = keyActions[event.key];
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
