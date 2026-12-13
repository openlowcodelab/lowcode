// 听力与对话练习的朗读。
// 首选服务端用 Edge 在线朗读（微软神经音色）合成的人声音频（playAudio）；
// 服务端不可用（微软改了接口、断网）或被自动播放策略拦下时，才退回浏览器本地合成（speak）。
let voices = [];
let audio = null;
let pending = null;

// 本地合成只有挑到神经网络音色才接近真人，Windows 的老式桌面音色要往后排
const NEURAL_HINTS = ['natural', 'neural', 'online', 'google', 'enhanced', 'premium'];
const ROBOT_HINTS = ['desktop', 'mobile', 'compact'];
const KNOWN_GOOD = ['aria', 'jenny', 'sonia', 'clara', 'iaen', 'andrew', 'ava', 'lisbeth',
    'xiaoxiao', 'yunxi', 'yunyang', 'xiaoqiu', 'guijuan', 'tingting', 'tracy'];

function normalizeLang(value) {
    return (value || '').replace('_', '-').toLowerCase();
}

function refreshVoices() {
    if (typeof speechSynthesis === 'undefined') return;
    voices = speechSynthesis.getVoices() || [];
}

// Chromium 首次调用 getVoices() 返回空表，要等 voiceschanged 才有内容
async function ensureVoices() {
    if (typeof speechSynthesis === 'undefined') return [];
    for (let i = 0; i < 10 && voices.length === 0; i++) {
        refreshVoices();
        if (voices.length > 0) break;
        await new Promise(resolve => setTimeout(resolve, 100));
    }
    return voices;
}

function isEnglish(text) {
    return !/[\u4e00-\u9fa5]/.test(text);
}

function voiceScore(voice) {
    const name = (voice.name || '').toLowerCase();
    let score = 0;
    if (NEURAL_HINTS.some(hint => name.includes(hint))) score += 4;
    if (KNOWN_GOOD.some(good => name.includes(good))) score += 3;
    if (ROBOT_HINTS.some(hint => name.includes(hint))) score -= 4;
    if (voice.default) score += 1;
    return score;
}

// 先收窄语种（英式/美式口音差很多），同语种里再按音色名挑最像真人的那个
function pickVoice(lang) {
    const sameLanguage = voices.filter(v => normalizeLang(v.lang).startsWith(lang.slice(0, 2)));
    if (sameLanguage.length === 0) return null;

    const exact = sameLanguage.filter(v => normalizeLang(v.lang) === lang);
    const pool = exact.length > 0 ? exact : sameLanguage;
    return pool.reduce((best, v) => (voiceScore(v) > voiceScore(best) ? v : best));
}

export function isSupported() {
    return typeof speechSynthesis !== 'undefined';
}

export async function speak(text, rate) {
    if (typeof speechSynthesis === 'undefined' || !text) return false;

    stop();

    const lang = isEnglish(text) ? 'en-US' : 'zh-CN';
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = lang;
    utterance.rate = rate > 0 ? rate : 0.9;

    await ensureVoices();
    const voice = pickVoice(lang);
    if (voice) utterance.voice = voice;

    speechSynthesis.speak(utterance);
    return true;
}

/// 播放服务端合成好的音频。返回 ok / blocked / error / stopped，
/// 只有 error（服务端没配模型或调用失败）才值得退回浏览器本地合成。
export async function playAudio(url, rate) {
    if (!url) return 'error';

    stop();

    // 每次新建元素：上一次拿到的是失败响应时，复用同一个元素会卡在错误态放不出声
    const el = new Audio();
    el.preservesPitch = true;
    el.webkitPreservesPitch = true;
    el.src = url;
    el.playbackRate = rate > 0 ? rate : 1;
    audio = el;

    return await new Promise(resolve => {
        let watchdog = 0;
        const finish = status => {
            clearTimeout(watchdog);
            if (pending === resolve) pending = null;
            el.onplaying = el.onended = el.onerror = null;
            resolve(status);
        };

        pending = resolve;
        el.onplaying = () => finish('ok');
        el.onended = () => finish('ok');
        el.onerror = () => finish('error');
        // 远端偶发挂住时不能让播放按钮一直灰着：22 秒没开声就掐掉这条请求，退回本地合成
        // （服务端合成超时是 20 秒，留一点余量让服务端的错误先回来）
        watchdog = setTimeout(() => {
            el.pause();
            el.removeAttribute('src');
            el.load();
            finish('error');
        }, 22000);
        el.play().catch(err => finish(err && err.name === 'NotAllowedError' ? 'blocked' : 'error'));
    });
}

export function stop() {
    if (pending) {
        const resolve = pending;
        pending = null;
        resolve('stopped');
    }
    if (audio) {
        audio.pause();
        audio.removeAttribute('src');
        audio.load();
        audio = null;
    }
    if (typeof speechSynthesis !== 'undefined') speechSynthesis.cancel();
}

// ---- 讲解朗读 ----
// 动画演示要按"这一句念完没有"决定下一步什么时候走，所以这两个入口是到整句结束才 resolve；
// 上面的 playAudio 是一开播就返回，只用来判断"能不能放响"，不能拿来卡时间。

export function narrate(url, rate) {
    if (!url) return Promise.resolve('error');

    stop();

    const el = new Audio();
    el.preload = 'auto';
    el.preservesPitch = true;
    el.webkitPreservesPitch = true;
    el.src = url;
    el.playbackRate = rate > 0 ? rate : 1;
    audio = el;

    return new Promise(resolve => {
        let watchdog = 0;
        const finish = status => {
            clearTimeout(watchdog);
            if (pending === resolve) pending = null;
            el.onplaying = el.onended = el.onerror = null;
            resolve(status);
        };

        pending = resolve;
        // 开声之前 22 秒不响应就当服务端挂了；开声之后按句长给足余量，别把长句掐在半截
        el.onplaying = () => {
            clearTimeout(watchdog);
            watchdog = setTimeout(() => { el.pause(); finish('timeout'); }, 60000);
        };
        el.onended = () => finish('ok');
        el.onerror = () => finish('error');
        watchdog = setTimeout(() => {
            el.pause();
            el.removeAttribute('src');
            el.load();
            finish('timeout');
        }, 22000);
        el.play().catch(err => finish(err && err.name === 'NotAllowedError' ? 'blocked' : 'error'));
    });
}

export async function narrateLocal(text, rate) {
    if (typeof speechSynthesis === 'undefined' || !text) return 'error';

    stop();

    const lang = isEnglish(text) ? 'en-US' : 'zh-CN';
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = lang;
    utterance.rate = rate > 0 ? rate : 1;

    await ensureVoices();
    const voice = pickVoice(lang);
    if (voice) utterance.voice = voice;

    return await new Promise(resolve => {
        let settled = false;
        let watchdog = 0;
        const finish = status => {
            if (settled) return;
            settled = true;
            clearTimeout(watchdog);
            if (pending === resolve) pending = null;
            utterance.onend = utterance.onerror = null;
            resolve(status);
        };

        pending = resolve;
        utterance.onend = () => finish('ok');
        utterance.onerror = () => finish('error');
        watchdog = setTimeout(() => { speechSynthesis.cancel(); finish('timeout'); }, 20000);
        speechSynthesis.speak(utterance);
    });
}

if (typeof speechSynthesis !== 'undefined') {
    refreshVoices();
    speechSynthesis.onvoiceschanged = refreshVoices;
}
