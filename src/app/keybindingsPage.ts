/**
 * UI 拉齐批 B9：键盘快捷键页（VS Code「键盘快捷键」编辑器形的只读版）的**纯逻辑层**——
 * 注册表投影成行＋搜索过滤住这颗，⛔ React/DOM 依赖（node 单测直跑）。
 *
 * 为什么是投影而不是第二份表：键位真源＝命令注册表（definitions.ts 一份声明，palette/菜单/
 * 全局键处理器三处消费）。本页是它的第四处消费——同一颗 allCommands() 现读，键位格式化走同一颗
 * formatAccelerator。⛔ 本页手写键位串＝「页上写着 Ctrl+B 实际没人拦」那族病复发。
 *
 * 「何时」列＝CommandDef.whenKey 身份串照实上屏（VS Code 快捷键页的 when 列同位）——
 * ⛔ 现算 when 谓词布尔：谓词吃壳态（sideOpen/auxOpen/…），面板组件拿不到活 ctx，
 * 快照必漂移（注册表消费纪律：⛔ 把壳态焊进开格时闭包）。显示身份串既诚实又不漂。
 *
 * B63：键位真源升成「静态表＋用户覆盖层」（userKeymap.ts 台账）——本页可改绑/恢复默认
 * （编辑流在 KeybindingsView；冲突检测与事件捕获串在 userKeymap 同一颗，⛔ 这里再写）。
 * chord 键位（Ctrl+K Ctrl+S 那族）解析器不支持，本命令不挂键位——palette/齿轮菜单两路进。
 */
import { allCommands } from './commands/registry';
import { formatAccelerator, type Platform } from './commands/keybindings';

/** 一行快捷键读数（面板组件的渲染入料）。 */
export interface KeybindingRow {
  /** 命令 id（查「这颗键是干嘛的」的锚——VS Code 同款右键「复制命令 ID」的价值位）。 */
  id: string;
  /** 命令标题（投影时翻译）。 */
  title: string;
  /** 类别（palette 分组名）。 */
  category: string;
  /** 平台格式化键位串（**生效**——覆盖赢默认）；无键位＝''（照实缺席）。 */
  keys: string;
  /** 「何时」列：whenKey 身份串；无条件＝''。 */
  when: string;
  /** B63：有用户覆盖（恢复默认钮的显位）。 */
  overridden: boolean;
  /** B63：有默认键（⛔ 覆盖没绑上的命令也可改绑——VS Code 同款双击空列）。 */
  hasDefault: boolean;
  /** B63：可改绑（scope:'local'＝Monaco 内建绑定族——真主人在 Monaco，改了显示说谎〔上锁〕）。 */
  rebindable: boolean;
}

/** 注册表 → 行（全命令在列——含 hidden 的工作台内部件：它们真绑了键〔命令面板 Ctrl+Shift+P 那族〕，
 *  键位页的价值就是查「这颗键干什么」，藏起来＝查无此键的冤枉。序＝注册序〔类别聚居〕）。
 *  B63：覆盖层投影（keys＝生效串——页上写的与全局拦的同一幅面孔⛔ 两幅）。 */
export function projectKeybindings(platform: Platform, overrides: Readonly<Record<string, string>> = {}): KeybindingRow[] {
  return allCommands().map((d) => {
    const o = overrides[d.id];
    return {
      id: d.id,
      title: d.title(),
      category: d.category(),
      keys: o !== undefined ? formatAccelerator({ base: o }, platform)
        : d.keybinding ? [formatAccelerator(d.keybinding, platform),
          ...(d.keybinding.also ? [formatAccelerator({ base: d.keybinding.also }, platform)] : [])].join(' / ') : '',   // R666k（c8）次键照列（本页＝键位权威表）
      when: d.whenKey ?? '',
      overridden: o !== undefined,
      hasDefault: d.keybinding !== undefined,
      rebindable: d.scope !== 'local',
    };
  });
}

/** 搜索过滤（大小写不敏感子串——id/标题/类别/键位四域都认；空串＝全表）。
 *  键位域匹配的是**格式化串**（'ctrl+shift+p'——用户照屏幕上看到的键敲才中，⛔ 拿声明串 'Mod+Shift+P' 对）。 */
export function filterKeybindings(rows: readonly KeybindingRow[], query: string): KeybindingRow[] {
  const q = query.trim().toLowerCase();
  if (!q) return [...rows];
  return rows.filter((r) =>
    r.id.toLowerCase().includes(q)
    || r.title.toLowerCase().includes(q)
    || r.category.toLowerCase().includes(q)
    || r.keys.toLowerCase().includes(q));
}
