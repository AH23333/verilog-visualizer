/**
 * UI 拉齐批 B23：输出面板查找（编译日志定位）——纯逻辑层（⛔ React/DOM，node 单测直跑）。
 *
 * 口径（照 VS Code 输出面板查找，⛔ 自发明）：
 *   · 大小写不敏感**子串**（⛔ 正则——日志里找 "error" 是常态，用户敲 `[` 不该炸出语法错）；
 *   · 命中帽 2000（编译日志可到数百 KB——全命中数组无界堆＝超长日志把面板查卡；
 *     咬帽＝计数照实说「前 2000 颗」，⛔ 静默截断冒充完整）；
 *   · 空串＝零命中（不是「全部」——查找框空着就是没有查找态）。
 */

export const OUTPUT_HIT_CAP = 2000;

/** 一颗命中（字符偏移＋长度——渲染切片与滚动定位同源）。 */
export interface OutputHit { index: number; length: number }

/** 全命中扫描（大小写不敏感；帽 OUTPUT_HIT_CAP——返回**是否咬帽**让上屏说破）。 */
export function findHits(text: string, query: string): { hits: OutputHit[]; truncated: boolean } {
  const q = query.trim().toLowerCase();
  if (!q || !text) return { hits: [], truncated: false };
  const hits: OutputHit[] = [];
  const hay = text.toLowerCase();
  let at = hay.indexOf(q);
  while (at >= 0 && hits.length < OUTPUT_HIT_CAP) {
    hits.push({ index: at, length: q.length });
    at = hay.indexOf(q, at + q.length);
  }
  return { hits, truncated: at >= 0 };
}

/** 渲染切片（text → 有序段；hit＝命中序号〔0 基〕、null＝普通段——segments.map 直挂 key）。 */
export interface OutputSegment { text: string; hit: number | null }

export function splitByHits(text: string, hits: readonly OutputHit[]): OutputSegment[] {
  if (hits.length === 0) return text ? [{ text, hit: null }] : [];
  const out: OutputSegment[] = [];
  let cursor = 0;
  hits.forEach((h, i) => {
    if (h.index > cursor) out.push({ text: text.slice(cursor, h.index), hit: null });
    out.push({ text: text.slice(h.index, h.index + h.length), hit: i });
    cursor = h.index + h.length;
  });
  if (cursor < text.length) out.push({ text: text.slice(cursor), hit: null });
  return out;
}

/** 活动命中夹紧（hits 变少〔换新日志/改查询〕时活动序号不许漂出界——⛔ 指着不存在的命中）。 */
export function clampActiveHit(active: number, hitCount: number): number {
  if (hitCount <= 0) return -1;
  return Math.min(Math.max(0, active), hitCount - 1);
}

/** 步进（dir 1 下一颗 / -1 上一颗；环绕——VS Code 同款；零命中＝-1）。 */
export function stepActiveHit(active: number, hitCount: number, dir: 1 | -1): number {
  if (hitCount <= 0) return -1;
  const base = active < 0 ? (dir === 1 ? -1 : 0) : active;
  return (base + dir + hitCount) % hitCount;
}
