/**
 * R367／#202：壳内打开事件总线（IdeShell 壳主 ↔ Home 卡片/HomeLink/AI 栏/源码格工具条）。
 *
 * 为什么有这颗文件：画布/文档格进壳后（dockview 单实例面板），「打开某份源码／某份文档／
 * 回欢迎格」只能是**换格**而⛔再是整页跳转——`location.href` 把 IdeShell 拆了重开＝拆壳回潮
 * （R367 反钉：src/app 可执行码 ⛔ location.href）。发端（欢迎页卡片、AI 栏、源码格）与收端
 * （IdeShell 壳主）互不 import——总线居中解耦：发端喊一声 requestIdeOpen，收端 onIdeOpen
 * 订阅分流开格。收端只有 IdeShell 一颗（单 current 主人在它那里），发端只管喊。
 *
 * 为什么走 window CustomEvent 而⛔自造 handler 表：window 级单例随页面走，退订回执
 * （onIdeOpen 返回的卸载函数）交还 useEffect cleanup 就一颗监听都不剩；自造 Set 得自己操心
 * 重复订阅／僵尸监听两桩事。同步直派（dispatchEvent 同步走完监听器）＝发完即换格，无排队时序。
 */

/** 事件名（window CustomEvent 总线唯一频道；收发两头共用这一颗常量，⛔ 两处各写串）。 */
export const IDE_OPEN_EVENT = 'vvh-ide-open';

/** 打开请求五档：canvas（编译画布，src=null＝空白画布）／doc（电路文档）／
 *  src（源码格——R377／#202 第四档：AI 面板 file_edit 工具卡的「在源码格打开」从这过，
 *  与侧栏激活共用 IdeShell 同一颗 openSource〔H 刀的格 id/去重逻辑〕）／
 *  help（应用内置帮助文档——正文随包走，⛔ 读当前工程）／welcome（回欢迎格）。
 *  canvas/doc 的 `focus:false`＝后台换内容／开格，⛔ 抢当前焦点（AI 编译工具专用：
 *  用户正在别的格打字时，每编一次就被 canvas.focus() 拽回来＝真机「无法点击其他区域」）。
 *  doc 的 `fromHostInit`＝这颗 open 来自宿主 `{vvh:'doc',op:'init'}` 回包，不是人点的打开；
 *  IdeShell 据此对**同一路径**只做幂等去重，⛔ 每次 init 都拨 nonce 重申开档（那会形成
 *  bridgeOpenDoc → init → openDoc → bridgeOpenDoc 的刷屏环，X 也关不掉）。
 *  缺省＝true，保持欢迎页卡片、工具条等**人主动点**的旧语义。 */
export type IdeOpenDetail =
  | { kind: 'canvas'; src: string | null; name?: string; focus?: boolean }
  | { kind: 'doc'; path: string; name?: string; focus?: boolean; fromHostInit?: boolean }
  | { kind: 'src'; path: string; name?: string; line?: number; column?: number; preview?: boolean }
  | { kind: 'help'; doc: 'getting-started' | 'readme' }
  | { kind: 'welcome' };

/** 发一发「应用内打开」：同步直派给当前所有订阅者。壳主没订阅＝来件丢——发端都住在壳内的
 *  格／欢迎页里，壳主订阅（dockview ready 后）早于一切可点面，实践上没有丢失窗口。 */
export function requestIdeOpen(detail: IdeOpenDetail): void {
  window.dispatchEvent(new CustomEvent<IdeOpenDetail>(IDE_OPEN_EVENT, { detail }));
}

/** 订阅打开事件；回执＝退订函数（useEffect cleanup 原样交还——⛔ 泄漏监听）。 */
export function onIdeOpen(handler: (d: IdeOpenDetail) => void): () => void {
  const h = (e: Event): void => handler((e as CustomEvent<IdeOpenDetail>).detail);
  window.addEventListener(IDE_OPEN_EVENT, h);
  return () => window.removeEventListener(IDE_OPEN_EVENT, h);
}

// R401／I4：全局命令→画布格的广播缝（面板/快捷键都走这颗，⛔ 第二套路由）。
export const VV_CANVAS_CMD = 'vv-canvas-cmd';
export type CanvasCmd = 'compile' | 'exportSvg' | 'exportJson' | 'exportNetlist' | 'simToggle' | 'simStep' | 'auditBindings';
/**
 * 发画布命令（R401）。R422 起返回**有没有人接**：CustomEvent 派发是同步的——onCanvasCmd
 * 收货时当场调 detail.ack()；画布格没开＝没有监听者，ack 永不触发，返回 false。
 * 调用方（命令面板/全局键）拿到 false 要给出明确反馈（⛔ 无声失败），⛔ 自动开画布的黑魔法。
 */
export function requestCanvasCmd(cmd: CanvasCmd): boolean {
  let acked = false;
  window.dispatchEvent(new CustomEvent(VV_CANVAS_CMD, { detail: { cmd, ack: () => { acked = true; } } }));
  return acked;
}
export function onCanvasCmd(h: (cmd: CanvasCmd) => void): () => void {
  const fn = (ev: Event): void => {
    const d = (ev as CustomEvent).detail as { cmd: CanvasCmd; ack?: () => void } | undefined;
    if (!d) return;
    d.ack?.();
    h(d.cmd);
  };
  window.addEventListener(VV_CANVAS_CMD, fn);
  return () => window.removeEventListener(VV_CANVAS_CMD, fn);
}
