/**
 * UI 拉齐批 B77：编辑器/文件族设置扩容——**名册、读写、消费广播**的唯一主人。
 *
 * 为什么是独立一颗：这 11 颗键（editor.*／files.*）是 VS Code 自家命名空间的顶层键——不归
 * 宿主的 verilogViz 折叠名册（WindowOpenRows 同款先例：读写走 readAnyText/writeTextFile 直改
 * `.vscode/settings.json` 顶层，保形编辑〔⛔ JSON.parse 重灌＝吃用户注释，#147 那族〕）。
 * 三块分工：
 *  ① 名册 EDITOR_SETTING_SPECS（键/型/域/缺省——设置页行由它派生，⛔ 手列〔R236 的教训〕）；
 *  ② 读写（parseJsonc 读→按名册取型；setTopLevelJsonValue 保形写——windowOpenMode 同款主人的推广）；
 *  ③ 运行档（内存 current＋订阅——消费侧「改完立刻生效」的广播源；真源永远还是那份 JSON，
 *    读不出＝空档照实缺省〔⛔ 编默认值冒充用户挑过〕）。
 * 生效口径（⛔ 只存值不生效）：视觉族（fontSize/lineHeight/fontFamily/minimap/wordWrap/renderWhitespace）
 *  →updateAllEditorOptions 全格广播＋建格铺档；模型族（tabSize/insertSpaces）→updateAllModelOptions
 *  ＋建格铺档；detectIndentation→建格探测；autoSave/trimTrailingWhitespace→保存链（SourcePanel）。
 */
import { parseJsonc } from '../../shared/jsonc';

/* ── 名册 ─────────────────────────────────────────────────────────────────── */

export interface EditorSettingSpec {
  key: string;
  type: 'number' | 'boolean' | 'enum' | 'string';
  /** 缺省（VS Code 对表值——读不出时的生效档；⛔ 谎称「用户挑的」）。 */
  def: number | boolean | string;
  min?: number;
  max?: number;
  enumOf?: readonly string[];
}

export const EDITOR_SETTING_SPECS: readonly EditorSettingSpec[] = [
  { key: 'editor.fontSize', type: 'number', def: 14, min: 6, max: 100 },
  { key: 'editor.lineHeight', type: 'number', def: 19, min: 0, max: 150 },
  { key: 'editor.fontFamily', type: 'string', def: '' },   // 空＝壳缺省字族（⛔ 拿字符串写死第二份字族单）
  { key: 'editor.tabSize', type: 'number', def: 4, min: 1, max: 16 },
  { key: 'editor.insertSpaces', type: 'boolean', def: true },
  { key: 'editor.detectIndentation', type: 'boolean', def: true },
  { key: 'files.autoSave', type: 'enum', def: 'off', enumOf: ['off', 'onFocusChange', 'afterDelay'] },
  { key: 'files.trimTrailingWhitespace', type: 'boolean', def: false },
  { key: 'editor.renderWhitespace', type: 'boolean', def: false },
  { key: 'editor.wordWrap', type: 'enum', def: 'off', enumOf: ['off', 'on'] },
  { key: 'editor.minimap', type: 'boolean', def: true },
];

/** 名册化后的设置形状（缺席键＝undefined——「没写」与「写了缺省值」是两件事）。 */
export interface EditorSettingsShape {
  fontSize?: number;
  lineHeight?: number;
  fontFamily?: string;
  tabSize?: number;
  insertSpaces?: boolean;
  detectIndentation?: boolean;
  autoSave?: 'off' | 'onFocusChange' | 'afterDelay';
  trimTrailingWhitespace?: boolean;
  renderWhitespace?: boolean;
  wordWrap?: 'off' | 'on';
  minimap?: boolean;
}

/** key → 形状字段名（editor./files. 前缀后的 camel 段）。 */
const FIELD_OF: Readonly<Record<string, keyof EditorSettingsShape>> = {
  'editor.fontSize': 'fontSize',
  'editor.lineHeight': 'lineHeight',
  'editor.fontFamily': 'fontFamily',
  'editor.tabSize': 'tabSize',
  'editor.insertSpaces': 'insertSpaces',
  'editor.detectIndentation': 'detectIndentation',
  'files.autoSave': 'autoSave',
  'files.trimTrailingWhitespace': 'trimTrailingWhitespace',
  'editor.renderWhitespace': 'renderWhitespace',
  'editor.wordWrap': 'wordWrap',
  'editor.minimap': 'minimap',
};

/* ── 读 ───────────────────────────────────────────────────────────────────── */

/** 一颗键的型检取值（型不合/出界/名单外＝undefined 照实缺省——⛔ 硬折）。 */
function pickValue(spec: EditorSettingSpec, raw: unknown): number | boolean | string | undefined {
  if (spec.type === 'number') {
    if (typeof raw !== 'number' || !Number.isFinite(raw)) return undefined;
    if (spec.min !== undefined && raw < spec.min) return undefined;
    if (spec.max !== undefined && raw > spec.max) return undefined;
    return raw;
  }
  if (spec.type === 'boolean') return typeof raw === 'boolean' ? raw : undefined;
  if (spec.type === 'enum') return typeof raw === 'string' && spec.enumOf?.includes(raw) ? raw : undefined;
  return typeof raw === 'string' ? raw : undefined;
}

/** settings.json 原文 → 名册形状（顶层平名；解析坏＝空档，⛔ 炸消费侧）。 */
export function readEditorSettings(text: string): EditorSettingsShape {
  const r = parseJsonc(text);
  const table = r.ok && r.value && typeof r.value === 'object' && !Array.isArray(r.value)
    ? r.value as Record<string, unknown>
    : {};
  const out: EditorSettingsShape = {};
  for (const spec of EDITOR_SETTING_SPECS) {
    const v = pickValue(spec, table[spec.key]);
    if (v === undefined) continue;
    (out as Record<string, unknown>)[FIELD_OF[spec.key]] = v;
  }
  return out;
}

/* ── 写（保形——只动那颗键，注释/尾逗号/换行风格 ⛔ 动） ─────────────────────── */

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** 把顶层键写成 JSON 值（windowOpenMode.setTopLevelJsonString 的任意值推广——字符串/数字/布尔/null）。
 *  已在（顶层平名＋合法 JSON 值）＝只替换值那颗；不在＝插到第一个 `{` 之后（空档⛔ 带尾逗号）。 */
export function setTopLevelJsonValue(text: string, key: string, value: unknown): string {
  const hit = new RegExp('("' + esc(key) + '"\\s*:\\s*)("(?:[^"\\\\]|\\\\.)*"|-?\\d+(?:\\.\\d+)?|true|false|null)').exec(text);
  if (hit) return text.slice(0, hit.index) + hit[1] + JSON.stringify(value) + text.slice(hit.index + hit[0].length);
  const open = text.indexOf('{');
  const json = JSON.stringify(key) + ': ' + JSON.stringify(value);
  if (open < 0) return '{\n  ' + json + '\n}\n';
  const rest = text.slice(open + 1);
  if (/^\s*\}/.test(rest)) return text.slice(0, open + 1) + '\n  ' + json + '\n' + rest;
  return text.slice(0, open + 1) + '\n  ' + json + ',' + rest;
}

/* ── 运行档（内存 current＋订阅——「改完立刻生效」的广播源） ───────────────────── */

let current: EditorSettingsShape = {};
const listeners = new Set<(s: EditorSettingsShape) => void>();

/** 现读（消费侧建格铺档/保存链判据）。 */
export function editorSettingsCurrent(): EditorSettingsShape { return current; }

/** 写档＋广播（boot 装载/设置页写回/外部改动重读三路同一颗——⛔ 各处自灌）。
 *  幂等闸：形状没变＝不广播（自家写盘触发的 fsTick 回读/轮拍重读不搅扰消费侧）。 */
export function setEditorSettingsCurrent(s: EditorSettingsShape): void {
  if (JSON.stringify(current) === JSON.stringify(s)) return;
  current = s;
  for (const fn of [...listeners]) fn(current);
}

/** 订阅（返退订——IdeShell 的生效广播挂点）。 */
export function subscribeEditorSettings(fn: (s: EditorSettingsShape) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/* ── detectIndentation 与 trimTrailingWhitespace 的纯算子 ───────────────────── */

/** 从正文猜缩进（采样前 200 非空行）：制表符行居多＝制表符；空格行居多＝缩进宽度的最大公约数
 *  （只在 {2,4,8} 里挑——⛔ 编 3/5/7 的怪档）；两派相当/样本太少＝null（不猜⛔ 乱动）。 */
export function guessIndentation(text: string): { tabSize: number; insertSpaces: boolean } | null {
  const lines = text.split('\n').slice(0, 200);
  let tabs = 0;
  const spaceCounts: number[] = [];
  for (const ln of lines) {
    if (ln.trim() === '') continue;
    const m = /^(\s+)/.exec(ln);
    if (!m) continue;
    if (m[1].includes('\t')) { tabs += 1; continue; }
    if (m[1].length > 0) spaceCounts.push(m[1].length);
  }
  if (tabs === 0 && spaceCounts.length === 0) return null;
  if (tabs >= spaceCounts.length) return { tabSize: 4, insertSpaces: false };
  let g = 0;
  for (const n of spaceCounts) { g = gcd(g, n); }
  const width = [2, 4, 8].includes(g) ? g : null;
  return width === null ? null : { tabSize: width, insertSpaces: true };
}
const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));

/** 修剪行尾空白（保留每行行尾序列原样——⛔ 顺手改 EOL）。 */
export function trimTrailingWhitespace(text: string): string {
  return text.split('\n').map((ln) => {
    const body = ln.endsWith('\r') ? ln.slice(0, -1) : ln;
    const tail = ln.endsWith('\r') ? '\r' : '';
    return body.replace(/[ \t]+$/, '') + tail;
  }).join('\n');
}

/** 修剪要动的行（1 基行号——保存链据此发 model 编辑，⛔ setValue 整灌〔光标/undo 栈全丢〕）。 */
export function trailingWhitespaceLines(text: string): number[] {
  const out: number[] = [];
  const lines = text.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const body = lines[i].endsWith('\r') ? lines[i].slice(0, -1) : lines[i];
    if (/[ \t]+$/.test(body)) out.push(i + 1);
  }
  return out;
}
