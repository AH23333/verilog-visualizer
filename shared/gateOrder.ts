// ============================================================================
// 闸序名册·TS 读者（R231／#166）。正本＝`shared/gateOrder.json`（那颗档同时被
// `src-tauri/src/gates.rs` 的 cargo 臂 `include_str!` 吃——号-道-码那一三角跨语言绑住）。
// 在搬进来之前，这条映射抄在三处散文里：`apiDoc.ts` 那句手写的「闸序（硬）」（＝agent 读的
// 那份说明书）、`docs/CONFIG_PROTOCOL.md` §9.4 的串号句、以及审计那句里两处「闸③ grants…」／
// 「闸② surfaces…」。#150／#161 那一族的教训是**面向 agent 的话⛔ 抄第二遍数**；
// 这一档补的是同一族的**号-道**那一维。
// 正件（写在这里是因为它就是一次"复现得了正本"的验收）：`pnpm api:doc` 跑完
// `docs/API_REFERENCE.md` **一字不变**——名册渲染出的串与旧手写串逐字节相等。
// ⚠ 本文件的导出⛔ 走 i18n：那句是要落进 `API_REFERENCE.md`（英文文档，`apiDoc.ts` 用 `tIn` 锁 en）
//   的**结构句**，⛔ 是给人界面看的文案；界面句一律归各壳 `t()`（#143 那条分工）。
// ============================================================================
import roster from './gateOrder.json';

export interface GateRow {
  /** 名册里的那颗圈号（原样，含 `②′` 那一支——它挂在②后面是因为"闸前实参"仍是 surfaces 那一半）。 */
  no: string;
  key: string;
  /** 说明书里紧跟号后面那句（含括号里的判据）。 */
  label: string;
  /** 那道闸拒单时交回的码（词表主人＝`shared/apiVerdicts.ts::CODE_VERDICTS`，⛔ 在这里重定义）。 */
  codes: string[];
  /** 行间连接符（含前导空格）；写进名册是为了让生成串⛔ 靠渲染器猜排版。 */
  sep: string;
  /** 审计行里「谁按它放行」的短名（只有 `subject`／`channel` 那两行有，#130）。 */
  auditShort?: string;
}

export const GATE_ORDER: GateRow[] = roster.order as GateRow[];

/** 说明书卷首那句「闸序（硬）」——由名册逐行渲染，⛔ 在任何调用点手抄。 */
export function gateChainSentence(): string {
  return `**闸序（硬）**：${GATE_ORDER.map((r) => `${r.no} ${r.label}${r.sep}`).join('')}。`;
}

/** 审计那句里的一支：`闸③ grants 按它放行`。名册查不到那颗键＝抛（⛔ 静默漏一句给 agent 的话）。 */
export function auditGatePhrase(key: string): string {
  const row = GATE_ORDER.find((r) => r.key === key);
  if (!row || !row.auditShort) throw new Error(`gateOrder·名册里查无「${key}」那颗 auditShort（审计那句不能靠猜）`);
  return `闸${row.no} ${row.auditShort} 按它放行`;
}
