/**
 * UI 拉齐批 B15（改动判定）＋ B64（模糊搜＋命中高亮）——纯逻辑层（⛔ React/DOM，node 单测直跑）。
 *
 * 为什么独立一颗：改动判定的坑在「没写」与「写了等于默认」要分开（undefined/null＝没写＝未改；
 * 写了与名册 def 同值＝未改；String 归一对布尔/数字/字符串同尺）——放 tsx 里写＝没法真跑断言。
 * 口径（照 VS Code 设置页，⛔ 自发明）：
 *   · 改动标记＝当前值与**名册默认值**不同（名册 def 是默认值唯一真源——⛔ 在这里再打一份默认表）；
 *   · 恢复默认＝行级钮，点击走面板既有 per-key commit 主人（commit(key, spec.def)——
 *     ⛔ 另开一条写链；language 那颗当屏换档在 commit 里已接住）；
 *   · 搜索（B64）＝key 与**描述**两语料的子序列模糊匹配（尺子＝quickInputService 的 fuzzyScore
 *     同颗——⛔ 在这里再写第二份模糊实现）；只滤「当前值」区（ignored 区是「写了没认」的问题清单——
 *     滤掉＝把问题藏起来，姿态区是状态不是设置项，两处都不滤）。
 */
import { fuzzyScore, fuzzyRanges } from '../app/quickInput/quickInputService';

/** 改动判定：undefined/null＝没写（宿主折面没交这颗）＝未改；否则与名册 def 的 String 归一比对。 */
export function isModified(v: unknown, def: unknown): boolean {
  if (v === undefined || v === null) return false;
  return String(v) !== String(def);
}

/** B46：`@modified` 精确词＝改动过滤器（VS Code 设置搜索同款——只列与名册默认不同的行；
 *  大小写不敏感精确匹配，'@mod' 这种半截＝落回模糊搜〔⛔ 前缀猜词把过滤词当红娘〕）。 */
export const MODIFIED_QUERY = '@modified';

/** 一颗命中行：原行＋两个字段各自的命中下标（高亮料——该字段没命中＝空数组，全串不亮）。 */
export interface SettingHit<T> {
  row: T;
  keyRanges: number[];
  descRanges: number[];
}

/** B64 搜索＋高亮算子：
 *   · 空串＝全表（无高亮）；
 *   · `@modified` 精确词＝只列改动行（B46 旧章——与「只看已修改」开关同效，两路都认，叠加 AND）；
 *   · 其余＝key 或描述任一模糊命中即留（两字段各自算高亮区间——命中哪个亮哪个，都中都亮）；
 *   · **⛔ 按分重排**——17 行的表单页保名册原序（重排会让恢复钮跟着跑〔点歪〕；模糊在这里管召回不管排名）；
 *   · describe＝当前语系的描述取词器（⛔ 在这里 t()——纯件不带档态；缺描述的键回落空串＝只吃 key 搜）。
 *  泛形 v 可选：只带 spec 的老调用方编译不破（@modified 下没 v＝isModified 的「没写＝未改」同尺）。 */
/** 模糊行过滤：实际只消费 key/def/v 三颗——约束收到最小形状（编辑器设置族 EditorSettingSpec
 *  同吃〔p91 真机抓的「eset 区不滤」真 bug 的修法〕，⛔ 绑死宿主配置族 VVWritableSpec）。 */
export function searchSpecRows<T extends { spec: { key: string; def: unknown }; v?: unknown }>(
  rows: readonly T[],
  query: string,
  opts: { onlyModified?: boolean; describe?: (key: string) => string } = {},
): SettingHit<T>[] {
  const q = query.trim();
  const isFilterWord = q.toLowerCase() === MODIFIED_QUERY;
  const modifiedOn = opts.onlyModified === true || isFilterWord;
  const out: SettingHit<T>[] = [];
  for (const row of rows) {
    if (modifiedOn && !isModified(row.v, row.spec.def)) continue;
    if (q === '' || isFilterWord) {
      out.push({ row, keyRanges: [], descRanges: [] });
      continue;
    }
    const desc = opts.describe?.(row.spec.key) ?? '';
    const keyHit = fuzzyScore(row.spec.key, q) >= 0;
    const descHit = desc !== '' && fuzzyScore(desc, q) >= 0;
    if (!keyHit && !descHit) continue;
    out.push({
      row,
      keyRanges: fuzzyRanges(row.spec.key, q) ?? [],
      descRanges: desc === '' ? [] : (fuzzyRanges(desc, q) ?? []),
    });
  }
  return out;
}

/** 命中下标 → 渲染段（连续命中并段——⛔ 每字符一颗 <mark> 的 DOM 噪声）。
 *  按原序铺满全串；ranges 空＝一段不亮。下标与 fuzzyRanges 同尺（UTF-16 码元位——slice 同源不漂）。 */
export function highlightParts(text: string, ranges: readonly number[]): { text: string; hit: boolean }[] {
  if (ranges.length === 0) return [{ text, hit: false }];
  const on = new Set(ranges);
  const out: { text: string; hit: boolean }[] = [];
  let i = 0;
  while (i < text.length) {
    const hit = on.has(i);
    let j = i + 1;
    while (j < text.length && on.has(j) === hit) j += 1;
    out.push({ text: text.slice(i, j), hit });
    i = j;
  }
  return out;
}
