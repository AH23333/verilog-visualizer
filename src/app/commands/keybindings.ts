/**
 * 批次 A1：键位解析纯函数（命令注册表的按键侧地基——⛔ React/DOM 依赖，node 单测直跑）。
 *
 * 为什么有这颗文件：R422 之前 `keybinding` 字段只是展示文本（命令面板写着 Ctrl+B 但拦截散在
 * IdeShell 手写 if 链里），展示与真绑两套真相迟早漂。这里把「加速器串 → 键事件判定」收成
 * 唯一一把尺：注册表存串、全局处理器解析串、palette/菜单展示格式化串——三头同一颗主人。
 *
 * 加速器语法（VS Code 同款子集，够本壳用）：`Mod+Shift+P`、`Ctrl+F5`、`F7`、`Mod+,`——
 * '+' 分段，末段是键，前面是修饰键；`Mod` 按平台展开（win/linux＝Ctrl、mac＝Cmd）。
 * 判定＝四修饰键全等＋键全等（多按一个 Alt 不触发——与旧手写链 `e.ctrlKey && !e.altKey` 同语义）。
 */

/** 平台档（与 parse/format 的显式参数同一颗——测试注入⛔ 摸 navigator）。 */
export type Platform = 'win32' | 'darwin' | 'linux';

/** 一条键位声明：base＝win/linux 缺省；mac＝可选整串覆盖（修饰键组合 mac 语义不同才用它，如 Ctrl 系绑定）；
 *  R666k（c8）also＝**次键**（VS Code 一键多形——命令面板 F1⇔Ctrl+Shift+P 同命，主键展示、次键同拦）。 */
export interface KeyBindingSpec { base: string; mac?: string; also?: string }

/** 解析结果：四修饰键布尔＋归一小写键。 */
export interface ParsedBinding { ctrl: boolean; meta: boolean; alt: boolean; shift: boolean; key: string }

/** 键事件的最小投影（window KeyboardEvent 与测试假事件共用一把尺；⛔ 整颗 Event 类型拖 DOM 进纯函数）。 */
export interface KeyEventLike {
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
}

/** 当前平台（壳内用；node/SSR 无 navigator＝'win32' 缺省——解析缺省档与展示缺省档同一颗，⛔ 两处各猜）。 */
export function currentPlatform(): Platform {
  if (typeof navigator === 'undefined') return 'win32';
  const ua = `${navigator.userAgent ?? ''} ${navigator.platform ?? ''}`;
  if (/Mac|iPhone|iPad|iPod/.test(ua)) return 'darwin';
  if (/Linux|X11/.test(ua)) return 'linux';
  return 'win32';
}

/** 加速器串按平台展开（'Mod+, ' 两侧空格容忍——手抄 VS Code 文档时的毛边不炸解析）。 */
export function parseAccelerator(acc: string, platform: Platform): ParsedBinding {
  const parts = acc.split('+').map((p) => p.trim());
  const rawKey = parts[parts.length - 1] ?? '';
  // R1018：`+` 本身不能裸进加速器串（split 会切出空节），捕获侧编码成 `Plus`；
  // 这里还原成 KeyboardEvent.key 的 '+'，让 matchesKeyEvent 与展示都走同一颗。
  const key = rawKey.toLowerCase() === 'plus' ? '+' : rawKey;
  const mods = parts.slice(0, -1).map((m) => m.toLowerCase());
  const b: ParsedBinding = { ctrl: false, meta: false, alt: false, shift: false, key: key.toLowerCase() };
  for (const m of mods) {
    if (m === 'ctrl') b.ctrl = true;
    else if (m === 'alt') b.alt = true;
    else if (m === 'shift') b.shift = true;
    else if (m === 'meta' || m === 'cmd' || m === 'command') b.meta = true;
    else if (m === 'mod') { if (platform === 'darwin') b.meta = true; else b.ctrl = true; }
    else throw new Error(`未知修饰键「${m}」（加速器 ${acc}）`);
  }
  if (!b.key) throw new Error(`加速器缺键（${acc}）`);
  return b;
}

/** 取本平台的生效串（mac 覆盖优先）。 */
export function effectiveAccelerator(spec: KeyBindingSpec, platform: Platform): string {
  return platform === 'darwin' && spec.mac ? spec.mac : spec.base;
}

/** R666k（c8）：生效串全集（主键＋次键）——匹配与冲突账的主人（⛔ 各消费面自己拼 also，迟早漂）。
 *  mac 档暂不区分次键覆盖（also 走 base 语义展开；mac 真需要时另加 alsoMac 不迟）。 */
export function effectiveAccelerators(spec: KeyBindingSpec, platform: Platform): string[] {
  const out = [effectiveAccelerator(spec, platform)];
  if (spec.also && !out.includes(spec.also)) out.push(spec.also);
  return out;
}

/** 键事件是否命中一条解析后的绑定（四修饰键全等＋键归一小写全等；F 键与字母同路——e.key 'F7'/'b' 都归小写）。 */
export function matchesKeyEvent(b: ParsedBinding, e: KeyEventLike): boolean {
  // R1018：Space 在加速器里是长名（裸空格会被 join/trim 吃掉），事件侧 e.key 是 ' '；同一颗归一。
  const eventKey = e.key === ' ' ? 'space' : e.key.toLowerCase();
  return e.ctrlKey === b.ctrl && e.metaKey === b.meta && e.altKey === b.alt
    && e.shiftKey === b.shift && eventKey === b.key;
}

/** 展示格式化（palette 右栏/菜单尾注用）：mac 走符号无 '+'（VS Code mac 口径 ⌃⌥⇧⌘），其余走 Ctrl+Shift+X。 */
export function formatAccelerator(spec: KeyBindingSpec, platform: Platform): string {
  const acc = effectiveAccelerator(spec, platform);
  const b = parseAccelerator(acc, platform);
  if (platform === 'darwin') {
    return `${b.ctrl ? '⌃' : ''}${b.alt ? '⌥' : ''}${b.shift ? '⇧' : ''}${b.meta ? '⌘' : ''}${displayKey(b.key)}`;
  }
  const mods = [b.ctrl && 'Ctrl', b.alt && 'Alt', b.shift && 'Shift'].filter(Boolean) as string[];
  return [...mods, displayKey(b.key)].join('+');
}

/** 键名展示归一（'f7'→'F7'、'backquote'→'`'、单字母大写——VS Code 同款观感）。
 *  R666r（c15）定罪转批：长名键原样小写上屏——键位列上线后菜单面渗
 *  「Ctrl+Shift+backquote」丑串（VS Code＝Ctrl+Shift+`）。⛔ 各展示面自己 map
 * （palette/键帽/菜单键位窗同吃这颗主人，一处全修）。 */
const KEY_LABELS: Record<string, string> = {
  backquote: '`', space: 'Space', escape: 'Esc', enter: 'Enter', tab: 'Tab',
  backspace: 'Backspace', delete: 'Delete', insert: 'Insert',
  home: 'Home', end: 'End', pageup: 'PageUp', pagedown: 'PageDown',
  arrowup: '↑', arrowdown: '↓', arrowleft: '←', arrowright: '→',
  // R1018：内部键是 '+'，展示写 Plus——直接上 '+' 会得到 Ctrl++，键帽 split('+') 还多空节。
  '+': 'Plus',
};
const displayKey = (k: string): string =>
  KEY_LABELS[k.toLowerCase()]
  ?? (/^f\d{1,2}$/.test(k) ? k.toUpperCase() : k.length === 1 ? k.toUpperCase() : k.charAt(0).toUpperCase() + k.slice(1));

/** R826：展示串 → ARIA `aria-keyshortcuts` 规范串。
 *  展示面用「Ctrl/⌘」与无加号的 mac 符号，ARIA 只认 `Control/Alt/Shift/Meta+键`；
 *  非键盘提示（如「Ctrl+滚轮」）返回 undefined——⛔ 把鼠标手势冒充快捷键。 */
const ARIA_MODS: Record<string, string> = {
  ctrl: 'Control', control: 'Control', cmd: 'Meta', command: 'Meta', meta: 'Meta',
  alt: 'Alt', option: 'Alt', shift: 'Shift',
};
const ARIA_KEYS: Record<string, string> = {
  esc: 'Escape', escape: 'Escape', space: 'Space', enter: 'Enter', return: 'Enter', tab: 'Tab',
  plus: 'Plus',
  backspace: 'Backspace', delete: 'Delete', del: 'Delete', insert: 'Insert',
  home: 'Home', end: 'End', pageup: 'PageUp', pagedown: 'PageDown',
  up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight',
  arrowup: 'ArrowUp', arrowdown: 'ArrowDown', arrowleft: 'ArrowLeft', arrowright: 'ArrowRight',
};
const ariaKey = (raw: string): string | undefined => {
  const k = raw.trim();
  if (!k) return undefined;
  const alias = ARIA_KEYS[k.toLowerCase()];
  if (alias) return alias;
  if (/^f\d{1,2}$/i.test(k)) return k.toUpperCase();
  // 单字符必须是可上键盘的键（字母/数字/常见标点）；「▶」这类子菜单箭头⛔ 冒充快捷键。
  if (k.length === 1 && /^[A-Za-z0-9`~!@#$%^&*()_+={}[\]|\\:;"'<>,.?/-]$/.test(k)) return k;
  return undefined;
};
export function toAriaShortcut(display: string | null | undefined): string | undefined {
  if (!display) return undefined;
  const text = display.trim();
  if (!text) return undefined;
  // mac 展示形：⌃⌥⇧⌘ + 单键，无 '+'
  if (/[⌃⌥⇧⌘]/.test(text)) {
    const mods: string[] = [];
    let rest = text;
    for (const [sym, mod] of [['⌃', 'Control'], ['⌥', 'Alt'], ['⇧', 'Shift'], ['⌘', 'Meta']] as const) {
      if (rest.includes(sym)) { mods.push(mod); rest = rest.replace(sym, ''); }
    }
    const key = ariaKey(rest);
    return key ? [...mods, key].join('+') : undefined;
  }
  const parts = text.split('+').map((s) => s.trim()).filter(Boolean);
  if (parts.length === 0) return undefined;
  const out: string[] = [];
  for (let i = 0; i < parts.length; i++) {
    const mod = ARIA_MODS[parts[i].toLowerCase()];
    if (mod) { out.push(mod); continue; }
    if (i !== parts.length - 1) return undefined;   // 键必须是最后一节
    const key = ariaKey(parts[i]);
    if (!key) return undefined;
    out.push(key);
  }
  return out.join('+');
}
