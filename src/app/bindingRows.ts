/**
 * R456／报障⑦：右键绑定菜单的**纯算子**（⛔ import 任何宿主桥／DOM）。
 * 单独成文件是项目纪律（`rootSwap.ts` 同款）：桌面壳的桥模块装载即装审批/状态角标吃 DOM，
 * node 单测够不着；判据必须能真跑，⛔ 靠源码正则糊过去。
 */
export interface BindingRow {
  /** 实例名（绑定键的裸名部分） */
  name: string;
  count: number;
  /** 本文件前缀键 `${docRel}::${name}`（写表用裸名，读表两种都认） */
  key: string;
  /** 本文件前缀键的记录（无＝null）——清除本地覆盖后用它判断是否回落到全局。 */
  local: string | null;
  /** 全局裸键的记录（无＝null）——清除本地覆盖时⛔ 一起删。 */
  global: string | null;
  recorded: string | null;
  recordedScope?: 'local' | 'global';
  /** 同名自动兜底命中的候选文件；null＝没有 */
  auto: string | null;
}

/** 文件名（根相对，斜杠分隔） */
export const baseOf = (rel: string): string => rel.split('/').pop() ?? rel;
/** 去扩展名（编译域/沙盒域同名自动兜底的判据） */
export const stemOf = (rel: string): string => baseOf(rel).replace(/\.[^.]+$/, '');
/** 所在目录（''＝工程根） */
export const dirOfRel = (rel: string): string => {
  const i = rel.lastIndexOf('/');
  return i < 0 ? '' : rel.slice(0, i);
};

/**
 * 实例计数 ＋ 生效表 ＋ 候选文件 → 一级清单。
 * 判据对齐扩展壳 `bindingPanel.ts:72-80 / 107-115`：本文件前缀键优先、回落全局裸键；
 * 「自动同名」＝候选里存在 stem 同名的文件且不是自己。
 */
export function foldBindingRows(
  docRel: string,
  tally: Map<string, number>,
  recorded: Record<string, string>,
  candidates: string[],
): BindingRow[] {
  const autoOf = (name: string): string | null =>
    candidates.find((p) => stemOf(p) === name && p !== docRel) ?? null;
  return [...tally.entries()].map(([name, count]) => {
    const key = `${docRel}::${name}`;
    const local = recorded[key];
    const global = recorded[name];
    const rec = local ?? global ?? null;
    return {
      name,
      count,
      key,
      local: local || null,
      global: global || null,
      recorded: rec || null,
      recordedScope: local ? 'local' : global ? 'global' : undefined,
      auto: autoOf(name),
    };
  });
}

/** .djs 电路的自定义部件实例（保守提取：celltype/customType 字段；`$` 开头的内置门型不进绑定账）。 */
export function djsInstanceTally(jsonText: string): Map<string, number> {
  const out = new Map<string, number>();
  let cells: unknown[] = [];
  try {
    // R643：BOM 剥除（jsonc.ts:85 正本纪律）——带 BOM 的 .djs 旧形在此静默空 tally＝
    // 绑定账里该档部件实例全消失（无吼丢账形）。
    const j = JSON.parse(jsonText.replace(/^\uFEFF/, '')) as { cells?: unknown };
    if (Array.isArray(j.cells)) cells = j.cells;
  } catch { return out; }
  for (const c of cells) {
    if (!c || typeof c !== 'object') continue;
    const rec = c as Record<string, unknown>;
    const name = typeof rec.celltype === 'string' ? rec.celltype
      : typeof rec.customType === 'string' ? rec.customType : '';
    if (!name || /^[$]/.test(name)) continue;
    out.set(name, (out.get(name) ?? 0) + 1);
  }
  return out;
}
