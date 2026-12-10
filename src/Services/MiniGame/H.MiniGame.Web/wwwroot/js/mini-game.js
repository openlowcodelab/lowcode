export function focus(element) {
    element?.focus({ preventScroll: true });
}

/**
 * 切换游戏区元素的浏览器全屏，返回切换后的状态。
 * 退出交给 Esc / 浏览器原生控件，页面上的退出按钮由 :fullscreen 样式显隐，不需要回传状态。
 */
export async function toggleFullscreen(element) {
    if (document.fullscreenElement) {
        await document.exitFullscreen();
        return false;
    }

    await element.requestFullscreen({ navigationUI: "hide" });
    // 此刻焦点还停在工具栏按钮上，方向键会被它吞掉，交还给游戏区自己的焦点根
    (element.querySelector(".mg-focus, canvas, [tabindex]") ?? element).focus({ preventScroll: true });
    return true;
}
