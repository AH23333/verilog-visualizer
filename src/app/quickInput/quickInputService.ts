/**
 * R4xx／批次B：QuickInput / 对话框服务层——VS Code `quickInputService` + `dialogService` 的本地化。
 *
 * 为什么有这颗文件：项目里 10+ 颗对话框各自手写（PromptDialog/ConfirmDialog 被 ExplorerOps、
 * SandboxCanvas 各抄一遍 state 机 + close 回调 + key 重挂），没有「一键调用、任意位置可用、
 * 键盘全流程」的统一服务。这里落三颗一等 API：
 *   · showInput   单行输入（校验 / 占位符 / 默认值 / 主干预选）→ Promise<string | undefined>
 *   · showConfirm 确认框（danger / detail）→ Promise<boolean>
 *   · showPick    列表选择（模糊过滤 / 上下 / 回车 / ESC）→ Promise<T | undefined>
 * 取消（ESC / 遮罩点击）一律 resolve 一个「空值」（input/pick＝undefined、confirm＝false），
 * 调用方 `if (v === undefined) return;` 即「用户没选」——与 VS Code 语义一致。
 *
 * 接线纪律（⛔ 撞车）：服务是**模块级单例**，UI 由 <QuickInputLayer>（portal 到 body）订阅渲染；
 * 调用方只管 `await showXxx(...)`，⛔ 各自持对话框 state。挂载点＝src/app/main.tsx 一行渲染入口
 * （⛔ 动 IdeShell.tsx——它正被主题 token 那一路改写）。
 */

// ── 选项契约 ──────────────────────────────────────────────────────────────

export interface InputBoxOptions {
  /** 标题（可省——VS Code 的 quick input 常无标题）。 */
  title?: string;
  /** 输入框上方的说明文字（label）。 */
  prompt?: string;
  /** 默认值（进框即选中主干，见 selectBasename）。 */
  value?: string;
  placeHolder?: string;
  /** 确认钮文案（缺省走 t('确定')）。 */
  confirmLabel?: string;
  /** 取消钮文案（缺省走 t('取消')）。 */
  cancelLabel?: string;
  /** 返回错误信息＝保持打开并红字提示；返回 null＝接受。入参已 trim 非空。 */
  validate?: (value: string) => string | null;
  /** 重命名式预选：聚焦后只选中主干（扩展名留外面）。缺省 true（有扩展名时）。 */
  selectBasename?: boolean;
  /** 可选稳定锚（渲染成 data-fs-dialog=<值>）——沙盒 Playwright 闸门按它定位弹窗。 */
  anchor?: string;
}

export interface ConfirmBoxOptions {
  title: string;
  message: string;
  detail?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  /** 危险操作＝红色确认钮 + 警示图标。 */
  danger?: boolean;
  anchor?: string;
}

/** showPick 的候选项：id 唯一（作 React key / 命中判定），label 主文案。 */
export interface QuickPickItem {
  id: string;
  label: string;
  description?: string;
  detail?: string;
}

export interface PickBoxOptions<T extends QuickPickItem> {
  title?: string;
  placeHolder?: string;
  items: T[];
  /** 过滤匹配范围：只 label（缺省）／label+description。 */
  matchOn?: 'label' | 'labelDescription';
  /** R667l：当前值那颗的 id——开框即高亮它（VS Code 同款：回车选回当前＝no-op，⛔ 默认第一项）。 */
  activeId?: string;
  anchor?: string;
  /** 批次⑭：列表脚下一颗「记住我的选择」复选框（文案＝这一行）。设了它＝结算交回的是
   *  `PickRememberResult`（勾没勾随结果走）；⛔ 设了它而拿 `showPick` 收（那颗只认裸项）。 */
  rememberLabel?: string;
}

/** R667l：选择清单的初始高亮行——activeId 命中项优先，缺席/未设＝第一项。 */
export function initialPickIndex(items: readonly { id: string }[], activeId?: string): number {
  if (!activeId) return 0;
  const at = items.findIndex((it) => it.id === activeId);
  return at < 0 ? 0 : at;
}

/** R667o：过滤串变化后的高亮行——清空＝回 activeId 当前项；有查询＝第一颗命中。 */
export function pickIndexAfterQuery(query: string, items: readonly { id: string }[], activeId?: string): number {
  return query === '' ? initialPickIndex(items, activeId) : 0;
}

/** 带复选框那一族的结算形状：`item`＝选中的那颗，`remember`＝「记住我的选择」勾没勾。 */
export interface PickRememberResult<T> { item: T; remember: boolean }

// ── 纯函数：VS Code 风模糊过滤（可单测，无 DOM） ──────────────────────────

/**
 * 子序列模糊匹配扫描核：query 的每个字符按序在 text 里找；命中首字符 / 连续命中 / 词首命中加权。
 * 不命中返回 null；命中交分数＋逐字符命中下标（B64 设置页高亮吃 indices——⛔ 第二份匹配实现）。
 * 大小写不敏感。空 query 不归这里管（两个出口各自兜底——score 给 0、ranges 给空数组）。
 */
function fuzzyScan(text: string, query: string): { score: number; indices: number[] } | null {
  const hay = text.toLowerCase();
  const needle = query.toLowerCase();
  let score = 0;
  let prev = -2;
  let h = 0;
  const indices: number[] = [];
  for (let n = 0; n < needle.length; n++) {
    const c = needle[n];
    const at = hay.indexOf(c, h);
    if (at < 0) return null;
    score += 1;
    if (at === prev + 1) score += 3;                 // 连续命中
    if (at === 0 || /[\s_\-.(/]/.test(hay[at - 1])) score += 2; // 词首
    if (text[at] === query[n]) score += 1;           // 大小写完全一致
    indices.push(at);
    prev = at;
    h = at + 1;
  }
  return { score, indices };
}

/** 打分面：不命中返回 -1（越大越靠前）。空 query＝0。 */
export function fuzzyScore(text: string, query: string): number {
  if (!query) return 0;
  const r = fuzzyScan(text, query);
  return r === null ? -1 : r.score;
}

/** B64：命中下标面（高亮料）——不命中 null；空 query＝空数组（全串不亮）。 */
export function fuzzyRanges(text: string, query: string): number[] | null {
  if (!query) return [];
  const r = fuzzyScan(text, query);
  return r === null ? null : r.indices;
}

/** 过滤 + 按分排序（同分保原序）。query 空＝原样全返。 */
export function fuzzyFilter<T extends QuickPickItem>(items: T[], query: string, matchOn: 'label' | 'labelDescription' = 'label'): T[] {
  if (!query.trim()) return items;
  const scored = items.map((it, i) => {
    const s = Math.max(fuzzyScore(it.label, query), matchOn === 'labelDescription' ? fuzzyScore(it.description ?? '', query) : -1);
    return { it, i, s };
  }).filter((x) => x.s >= 0);
  scored.sort((a, b) => (b.s - a.s) || (a.i - b.i));
  return scored.map((x) => x.it);
}

// ── 模块级单例存储 + 请求队列 ─────────────────────────────────────────────

type Req =
  | { id: number; kind: 'input'; o: InputBoxOptions; resolve: (v: string | undefined) => void }
  | { id: number; kind: 'confirm'; o: ConfirmBoxOptions; resolve: (v: boolean) => void }
  | { id: number; kind: 'pick'; o: PickBoxOptions<QuickPickItem>; resolve: (v: QuickPickItem | PickRememberResult<QuickPickItem> | undefined) => void };

type Value = string | boolean | QuickPickItem | PickRememberResult<QuickPickItem> | undefined;

const queue: Req[] = [];
const listeners = new Set<() => void>();
let head: Req | null = null;
let seq = 0;

function notify(): void {
  head = queue[0] ?? null;
  for (const l of listeners) l();
}

/** 订阅（useSyncExternalStore 的出向那半）；交回退订闭包。 */
export function subscribeQuickInput(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/** 当前队首请求（无＝null）。快照稳定引用——同一 head 多次读回同一对象。 */
export function getActiveRequest(): Req | null {
  return head;
}

/** 结算队首：出队 → 通知（露出下一颗）→ resolve。layer 键盘/按钮回调走这颗。 */
export function finishRequest(req: Req, value: Value): void {
  const i = queue.indexOf(req);
  if (i >= 0) queue.splice(i, 1);
  notify();
  switch (req.kind) {
    case 'input': req.resolve(typeof value === 'string' ? value : undefined); break;
    case 'confirm': req.resolve(value === true); break;
    // 裸项（showPick）与 `{item, remember}`（showPickWithRemember）都从这一臂过：调用方的 resolve
    // 各自窄化（泛型实参在 API 边界钉），这里只认"对象＝有结算、undefined/布尔/串＝没选"。
    case 'pick': req.resolve(value && typeof value === 'object' ? (value as QuickPickItem | PickRememberResult<QuickPickItem>) : undefined); break;
  }
}

// Promise 执行器同步跑＝resolve 当场塞进 req，finishRequest 结算时触发（⛔ 第二层包装）。

// ── 三颗一等 API ─────────────────────────────────────────────────────────

/** 弹单行输入；确认回字符串，取消回 undefined。 */
export function showInput(o: InputBoxOptions): Promise<string | undefined> {
  return new Promise<string | undefined>((resolve) => {
    queue.push({ id: ++seq, kind: 'input', o, resolve });
    notify();
  });
}

/** showConfirm 的句柄：await 即结果；update 原地换文案——两段式删除确认（先摆「数不清」，
 *  直读回来换真话）靠它，⛔ 关旧弹新（焦点/选区不闪）。请求已结算（用户已答/已取消）＝
 *  no-op（⛔ 复活一张已关的框——旧 React-state 形态「取消后计数回来又重弹」的隐性 bug 随迁收掉）。 */
export interface ConfirmRequestHandle extends Promise<boolean> {
  update(patch: Partial<ConfirmBoxOptions>): void;
}

/** 弹确认框；确认回 true，取消回 false。 */
export function showConfirm(o: ConfirmBoxOptions): ConfirmRequestHandle {
  let reqId = 0;
  const promise = new Promise<boolean>((resolve) => {
    reqId = ++seq;
    queue.push({ id: reqId, kind: 'confirm', o, resolve });
    notify();
  });
  return Object.assign(promise, {
    update(patch: Partial<ConfirmBoxOptions>): void {
      const i = queue.findIndex((r) => r.id === reqId);
      if (i < 0) return;
      const r = queue[i];
      if (r.kind !== 'confirm') return;
      queue[i] = { ...r, o: { ...r.o, ...patch } };
      notify();
    },
  });
}

/** 弹列表选择；选中回该项，取消回 undefined。 */
export function showPick<T extends QuickPickItem>(o: PickBoxOptions<T>): Promise<T | undefined> {
  return new Promise<T | undefined>((resolve) => {
    queue.push({ id: ++seq, kind: 'pick', o: o as PickBoxOptions<QuickPickItem>, resolve: (v) => resolve(v && 'item' in v ? (v.item as T) : (v as T | undefined)) });
    notify();
  });
}

/**
 * 批次⑭：带「记住我的选择」复选框的列表选择。选中回 `{item, remember}`，取消（Esc/遮罩）回 undefined
 * ——⛔ 把取消折成任何一颗默认项（询问框的取消＝这件事没发生，同 VS Code）。
 */
export function showPickWithRemember<T extends QuickPickItem>(o: PickBoxOptions<T> & { rememberLabel: string }): Promise<PickRememberResult<T> | undefined> {
  return new Promise<PickRememberResult<T> | undefined>((resolve) => {
    queue.push({ id: ++seq, kind: 'pick', o: o as PickBoxOptions<QuickPickItem>, resolve: (v) => resolve(v && 'item' in v ? (v as PickRememberResult<T>) : undefined) });
    notify();
  });
}
