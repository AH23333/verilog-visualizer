/**
 * R516（zcode-found 16 号档 U1/U3）：键盘/输入面两颗共用判官——IME 组合态短路＋
 * Monaco 小部件输入面判定。两颗都是「判官唯一」形状（⛔ 各接线点各写一遍＝迟早漂）。
 */

/** U1：IME 组合态短路。Chromium 下组合态敲 Enter/Esc 照常派发 keydown 且 isComposing=true；
 *  各 handler 只判 e.key 会把「确认候选/取消候选」当「提交/取消整个框」——此刻受控 input 的
 *  value 还是拼音串（compositionend 晚于 keydown），拼音串会当文件名落盘/以拼音发枪/误选
 *  第 0 项。VS Code quick input/搜索框同款双判：isComposing＋keyCode 229（老 Chromium
 *  组合键码——新引擎只报 isComposing 的兜底）。
 *  ⚠ React 19 类型不透传 isComposing——React 键盘事件接线须传 e.nativeEvent（原生
 *  window/document 监听直接传 e）。 */
export function imeComposing(e: { isComposing?: boolean; keyCode?: number }): boolean {
  return e.isComposing === true || e.keyCode === 229;
}

/** U3：Monaco 小部件输入面判定——B79 粘贴接管的让路面。接管键监听 capture 住整个编辑器
 *  host，Monaco find/替换框（0.57 实类名 find-widget）与 F2 改名框（rename-box）都在段内：
 *  查找框里 Ctrl+V 会被 executeEdits 落进代码正文（压 undo stop，下次 Ctrl+S 落盘带脏）。
 *  编辑器主输入面是 textarea.inputarea（要粘的那颗）；widget 的 <input> 与其余 TEXTAREA
 *  全让路——原生命令归它们（VS Code 的 widget 输入框是独立 focus scope，同款）。 */
export function monacoWidgetInput(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el || typeof el.tagName !== 'string') return false;
  if (el.tagName === 'INPUT') return true;
  return el.tagName === 'TEXTAREA' && !(el.classList?.contains('inputarea') ?? false);
}
