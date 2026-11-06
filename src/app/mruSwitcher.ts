/**
 * UI 拉齐批 B10：Ctrl+Tab MRU 编辑器切换器——**激活序台账＋循环会话算子**（纯壳状态，⛔ React/DOM，node 单测直跑）。
 *
 * 为什么独立一颗：dockview 无内建 MRU 切换（8.8 API 面只有激活事件，没有「最近使用序」），
 * VS Code 的 Ctrl+Tab 是**有状态手势**（按住 Ctrl 连击 Tab 循环、松开 Ctrl 落定）——
 * 不是单发命令，⛔ 塞命令注册表（那里是 keydown 单发模型）。所以手势状态住这颗：
 * 台账（MRU 序）与循环会话（按住期间的快照＋光标位）都是模块级事实，React 只摆弹层皮。
 *
 * 语义（照 VS Code quick navigate，⛔ 自发明）：
 *   · 台账＝**去重的最近使用栈**：激活即挪栈顶（⛔ 只追加——重复激活会堆成假历史）；
 *   · 循环走**会话快照**：beginCycle 冻结当前 MRU 序——循环中途⛔ 动台账（选中的格在松开前
 *     不是「使用了」，先挪顶＝顺序被手势本身污染）；松开 Ctrl＝commitCycle 交选中 id，
 *     壳 focus 它⇒激活事件⇒mruRecord 自然把它挪栈顶（台账归位走既有事件链，⛔ commit 里手写第二份排序）；
 *   · AI 面板（工具面）⛔ 入账（与 navHistory 同纪律——编辑器切换念编辑器）；
 *   · 已关格＝onDidRemovePanel 同钩 mruRemove 收走（⛔ 快照查询——循环中格被关是极端边角，
 *     壳侧 commit 时 getPanel 现查兜底）；
 *   · 栈不足两颗＝beginCycle null（VS Code 同款：单格 Ctrl+Tab 无事发生）；
 *   · 换根＝mruClear（旧根格全是死链，与 clearNav 同点）。
 */

/** MRU 栈（栈顶＝最近激活；只存面板 id——标题渲染时壳侧现读，⛔ 快照漂移）。 */
let mru: string[] = [];

/** 循环会话：beginCycle 的冻结快照＋光标位（-1＝无会话）。 */
let sessionBase: string[] = [];
let sessionIndex = -1;

/** 激活事件收端（挪顶去重——⛔ 只追加：同一颗反复激活会把栈堆成假长）。 */
export function mruRecord(panelId: string): void {
  if (!panelId || panelId === 'ai') return;
  mru = [panelId, ...mru.filter((id) => id !== panelId)];
}

/** 关格收端（onDidRemovePanel 同钩——死链⛔ 留栈）。 */
export function mruRemove(panelId: string): void {
  mru = mru.filter((id) => id !== panelId);
}

/** 清空（换根清场／测试复位）。 */
export function mruClear(): void {
  mru = [];
  cancelCycle();
}

/** 现读 MRU 序（弹层组装／测试——只读投影，⛔ 给可变引用）。 */
export function mruList(): readonly string[] {
  return mru;
}

/** 开一轮循环（栈 <2 ＝ null 静默——VS Code 同款）；交冻结快照（循环期只读它）。 */
export function beginCycle(): readonly string[] | null {
  if (mru.length < 2) return null;
  sessionBase = [...mru];
  sessionIndex = 0;   // 光标落在「当前活动格」（栈顶）——第一次 step 才挪走
  return sessionBase;
}

/** 步进（dir 1＝往旧，-1＝往新；环绕——VS Code 同款），交新光标位；无会话＝-1。 */
export function cycleStep(dir: 1 | -1): number {
  if (sessionIndex < 0 || sessionBase.length === 0) return -1;
  const n = sessionBase.length;
  sessionIndex = (sessionIndex + dir + n) % n;
  return sessionIndex;
}

/** 现读光标位（-1＝无会话）。 */
export function cycleIndex(): number {
  return sessionIndex;
}

/** 现读会话快照（无会话＝空表——弹层⛔ 自己摸 mru 活账）。 */
export function cycleList(): readonly string[] {
  return sessionBase;
}

/** 松开 Ctrl 落定：交选中 id（壳 focus⇒激活事件⇒mruRecord 归位）＋清场；无会话＝null。 */
export function commitCycle(): string | null {
  if (sessionIndex < 0) return null;
  const id = sessionBase[sessionIndex] ?? null;
  sessionBase = [];
  sessionIndex = -1;
  return id;
}

/** 取消（Esc／窗口失焦 blur 的兜底——⛔ 悬挂会话）；不交 id。 */
export function cancelCycle(): void {
  sessionBase = [];
  sessionIndex = -1;
}
