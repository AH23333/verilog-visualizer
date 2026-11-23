/**
 * R516（zcode-found 16 号档 U1/U3）：键盘/输入面两颗共用判官——IME 组合态短路＋
 * Monaco 小部件输入面判定。两颗都是「判官唯一」形状（⛔ 各接线点各写一遍＝迟早漂）。
 *
 * R531（16 号档 U13/U7）：Esc 消费者在场台账——答「此刻有没有 Esc 消费者开着、
 * 最顶层是谁」的存在性账（最后报到者＝最顶层）。与 overlayStack 的 escRouteFor 语义
 * 不同：那是「焦点在册浮层内才出手」的路由账；本账答的是「消费者在不在场」——zen 的
 * window capture 先于一切消费者执行，defaultPrevented 此刻恒假，「已被消费」判不到，
 * 只能判先验事实（谁报到过）。
 * 报到点：CommandPalette（cmdk 内建 Esc ⛔ 挂自己监听——只报到）/SettingsWorkbench/
 * StatusBell/QuickInputLayer/ContextMenu/approvalClient（审批卡）/CheckpointDialog/
 * TitleBar 下拉（R561・开＝报到关＝销账：此前缺席＝开着设置面按一颗 Esc，下拉与设置页一起没了）；
 * 守卫点：各消费者自己的 Esc 监听——escBelongsTo(self)（最顶报到者是我自己）才动手，
 * 更上层后开者＝让路。台账按报到序维护模态序：palette（Radix modal 挡外点）→
 * bell/settings 不可能后开于 palette ⇒ 报到顺序＝视觉堆叠顺序。
 */

/** 在场台账（报到序＝堆叠序；id 重复报到幂等——重挂/同 id 双报到不记账）。 */
const escClaimants: string[] = [];

/** 消费者报到（挂载/开浮层时调；重复 id 幂等）。 */
export function claimEsc(id: string): void {
  if (!id || escClaimants.includes(id)) return;
  escClaimants.push(id);
}

/** 消费者退场（卸载/关浮层时调；不在账＝no-op——release 先于 claim 的重挂序安全）。 */
export function releaseEsc(id: string): void {
  const i = escClaimants.indexOf(id);
  if (i >= 0) escClaimants.splice(i, 1);
}

/** 守卫判官：这颗 Esc 归 self 吗（最顶报到者＝self 才动手；账空＝false——没人报到
 *  过≠归我，各消费者 ⛔ 拿它当「账空所以归我」的旁路）。 */
export function escBelongsTo(self: string): boolean {
  return escClaimants.length > 0 && escClaimants[escClaimants.length - 1] === self;
}

/** 台账空吗（zen window capture 的让路判据：有任一消费者在场＝壳不吃这颗 Esc）。 */
export function escUnclaimed(): boolean {
  return escClaimants.length === 0;
}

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
