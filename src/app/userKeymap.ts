/**
 * UI 拉齐批 B63：快捷键用户覆盖层（「键盘快捷键」页从只读升可改）——**用户键位台账**
 * （纯逻辑＋localStorage 档，⛔ React/注册表依赖〔keybindings 纯件单向引〕，node 单测直跑）。
 *
 * 模型（照 VS Code keybindings.json 的最小面）：档＝`{ 命令id: 覆盖加速器串 }`——**缺席＝跟默认**；
 * 覆盖串与声明串同语法（'Mod+Shift+X'——parseAccelerator 同一颗判 ⛔ 第二把尺）。
 * 三处消费同一颗台账：
 *   · 运行时＝registry.resolveKeybinding 现读覆盖（覆盖赢默认——⛔ 全局处理器看静态表追认）；
 *   · 展示＝keybindingsPage/toPaletteItems 现读（页上写的就是真拦的——⛔ 两幅面孔）；
 *   · 冲突检测＝本颗 conflictsWith（有效集〔默认∪覆盖〕同一签名挂两颗＝拒绑报名字——
 *     父会话「两个命令绑同一键要提示」的落点；⛔ 静默覆盖/先到先得）。
 * scope:'local' 的命令（Monaco 内建绑定族）⛔ 可改（它们的键真主人在 Monaco——改了显示说谎，
 * 页面上锁照实注）。
 */
import { parseAccelerator } from './commands/keybindings';

/** 档键（UI 临时态——zenMode/大纲档同族纪律：⛔ 进设置持久层）。 */
export const USER_KEYMAP_KEY = 'vvh.wb.keymap';

/** 覆盖表形（id → 加速器串）。 */
export type UserKeymap = Record<string, string>;

/** 档缓存（R500，wb41§H-2）：resolveKeybinding 每键现读＝旧形每键同步 localStorage.getItem＋
 *  JSON.parse（编辑器打字高频键流全走这颗——不匹配任何绑定也已付这笔）。缓存住模块级，只在
 *  写路径失效（set/clear/clearAll 全走 writeKeymap）；旁路直改不被看见＝桌面壳单窗前提
 *  （wb35§0）＋写全走 mutators。 */
let cache: UserKeymap | null = null;

/** 读档（坏档/读不出＝空表——⛔ 抛出炸壳〔R383 同族兜底〕；非字符串值滤掉）。
 *  R1006：单条加速器串也要过 parseAccelerator 闸——手工改档/旧格式留下的「Control+Alt+N」
 *  这类未知修饰键，若原样进缓存，palette/键帽 formatAccelerator 会在渲染期抛出、整壳落错误边界。
 *  坏条目按缺席处理（回落到默认键），⛔ 拖垮其余合规覆盖。 */
export function readUserKeymap(): UserKeymap {
  if (cache === null) cache = loadKeymap();
  return cache;
}
function loadKeymap(): UserKeymap {
  try {
    const v = JSON.parse(localStorage.getItem(USER_KEYMAP_KEY) ?? '{}') as unknown;
    if (!v || typeof v !== 'object') return {};
    const out: UserKeymap = {};
    for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
      if (typeof x !== 'string') continue;
      try { parseAccelerator(x, 'win32'); out[k] = x; } catch { /* R1006：坏串＝当没绑 */ }
    }
    return out;
  } catch { return {}; }
}

/** 写档回执（49-1）：写不进 localStorage＝本次覆盖不提交（⛔ 只改缓存让本会话与重载后两幅面孔）。 */
export type KeymapWriteResult = 'ok' | 'invalid' | 'unpersisted';
export type KeymapClearResult = 'ok' | 'none' | 'unpersisted';

/** 写档：先落 localStorage 再换缓存；setItem 抛出＝false，缓存保持旧值（49-1：⛔ 吞掉写盘失败）。 */
function writeKeymap(map: UserKeymap): boolean {
  try {
    localStorage.setItem(USER_KEYMAP_KEY, JSON.stringify(map));
  } catch {
    return false;
  }
  cache = map;
  return true;
}

/** 测试面：缓存复位（⛔ 生产路径——测试直种 localStorage 后要走真解析那条路）。 */
export function resetUserKeymapCacheForTest(): void { cache = null; }

/** 设/改一颗覆盖。R1007：换新表——原地改缓存对象会让 `overrides` 引用不变，
 *  KeybindingsView 的 rows useMemo 跳过重算：改绑写进档、屏上却还是旧键（单行恢复默认同病）。
 *  R1018：写路径也过 parseAccelerator 闸——读档闸只挡重载后的坏串；同会话捕获若产出
 *  `Mod+Shift++`（`+` 当分隔符）会先落档、再在 rows 投影 formatAccelerator 处炸掉整页。
 *  非法串回执 false 且不落档，调用方原地报错，⛔ 让坏串进缓存。 */
export function setKeybindingOverride(id: string, acc: string): KeymapWriteResult {
  try { parseAccelerator(acc, 'win32'); } catch { return 'invalid'; }
  return writeKeymap({ ...readUserKeymap(), [id]: acc }) ? 'ok' : 'unpersisted';
}

/** 恢复一颗默认（摘覆盖）；原本没覆盖＝'none'（照实回执）。R1007：同样换新表（⛔ 原地 delete）。 */
export function clearKeybindingOverride(id: string): KeymapClearResult {
  const m = readUserKeymap();
  if (!(id in m)) return 'none';
  const next = { ...m };
  delete next[id];
  return writeKeymap(next) ? 'ok' : 'unpersisted';
}

/** 全部恢复默认（整层摘——默认表从未被碰）。49-1：写盘失败＝'unpersisted'，⛔ false 冒充成功。 */
export function clearAllKeybindingOverrides(): KeymapClearResult {
  if (Object.keys(readUserKeymap()).length === 0) return 'none';
  return writeKeymap({}) ? 'ok' : 'unpersisted';
}

/** 捕获事件 → 覆盖加速器串（'Mod+Shift+X' 形；Ctrl 与 Meta 都归 Mod〔平台折在解析侧——
 *  与声明串的 Mod 语义同一颗〕；纯修饰键/Esc＝null〔还没敲完/用户取消〕）。
 *  R1018：`+` 是加速器串的分隔符，直接拼出 `Mod+Shift++` 会让 parseAccelerator 见空末节；
 *  捕获时编码成 `Plus`（解析还原成键 `+`）。空格 e.key 是单字符 ' '，直接拼也会生成空键，
 *  编码成 `Space`。两者都是可上屏、可重载、可真正拦到的键。 */
export function acceleratorFromEvent(e: { key: string; ctrlKey: boolean; metaKey: boolean; altKey: boolean; shiftKey: boolean }): string | null {
  if (e.key === 'Escape') return null;
  if (e.key === 'Control' || e.key === 'Alt' || e.key === 'Shift' || e.key === 'Meta') return null;
  const mods: string[] = [];
  if (e.ctrlKey || e.metaKey) mods.push('Mod');
  if (e.altKey) mods.push('Alt');
  if (e.shiftKey) mods.push('Shift');
  const key = e.key === '+' ? 'Plus' : e.key === ' ' ? 'Space' : e.key.length === 1 ? e.key.toUpperCase() : e.key;
  return [...mods, key].join('+');
}

/** 归一签名（判等与冲突检测同一颗——⛔ 两份拼串；解析不出的串＝null〔调用方自家校验已报〕）。 */
export function bindingSignature(acc: string, platform: 'win32' | 'darwin' | 'linux'): string | null {
  try {
    const b = parseAccelerator(acc, platform);
    return `${b.ctrl}${b.meta}${b.alt}${b.shift}:${b.key}`;
  } catch { return null; }
}

/** 有效键位行（冲突检测的入料：id＋它**生效中**的加速器〔覆盖赢默认〕）。 */
export interface KeymapEntry { id: string; acc: string }

/** 这颗键若绑给 selfId 会撞上谁（有效集同签名、排除 selfId 自己；全表扫——表量级百颗内）。 */
export function conflictsWith(entries: readonly KeymapEntry[], acc: string, platform: 'win32' | 'darwin' | 'linux', selfId: string): string[] {
  const sig = bindingSignature(acc, platform);
  if (sig === null) return [];   // 非法串＝没有撞（错在自家校验报，⛔ 这里再喊一遍）
  const out = new Set<string>();
  for (const e of entries) {
    if (e.id === selfId) continue;
    if (bindingSignature(e.acc, platform) === sig) out.add(e.id);
  }
  return [...out];
}
