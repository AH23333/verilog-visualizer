/**
 * UI 拉齐批 B15：设置页的搜索过滤＋改动判定——纯逻辑层（⛔ React/DOM，node 单测直跑）。
 *
 * 为什么独立一颗：改动判定的坑在「没写」与「写了等于默认」要分开（undefined/null＝没写＝未改；
 * 写了与名册 def 同值＝未改；String 归一对布尔/数字/字符串同尺）——放 tsx 里写＝没法真跑断言。
 * 口径（照 VS Code 设置页，⛔ 自发明）：
 *   · 改动标记＝当前值与**名册默认值**不同（名册 def 是默认值唯一真源——⛔ 在这里再打一份默认表）；
 *   · 恢复默认＝行级钮，点击走面板既有 per-key commit 主人（commit(key, spec.def)——
 *     ⛔ 另开一条写链；language 那颗当屏换档在 commit 里已接住）；
 *   · 搜索＝key 大小写不敏感子串，只滤「当前值」区（ignored 区是「写了没认」的问题清单——
 *     滤掉＝把问题藏起来，姿态区是状态不是设置项，两处都不滤）。
 */
import type { VVWritableSpec } from '../../shared/hostConfig';

/** 改动判定：undefined/null＝没写（宿主折面没交这颗）＝未改；否则与名册 def 的 String 归一比对。 */
export function isModified(v: unknown, def: unknown): boolean {
  if (v === undefined || v === null) return false;
  return String(v) !== String(def);
}

/** 行过滤：key 大小写不敏感子串（空串＝全表；⛔ 正则——用户敲 `*` 不该炸出语法错）。 */
export function filterSpecRows<T extends { spec: VVWritableSpec }>(rows: readonly T[], query: string): T[] {
  const q = query.trim().toLowerCase();
  if (!q) return [...rows];
  return rows.filter((r) => r.spec.key.toLowerCase().includes(q));
}
