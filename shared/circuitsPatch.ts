// ─────────────────────────────────────────────────────────────────────────────
// circuits.patchCell 的纯函数内核（设计稿 docs/GRAPH_EXPR_MCP_DESIGN_2026-11-14.md §5，
// 契约第 80 颗·属性级回写）——两壳同一颗主人：扩展壳 toolsDomain.ts 的 handler 与
// 桌面 Rust 镜像（src-tauri/src/protocol.rs 的 circuits_patch_* 族）都吃这份语义；
// 成对判据＝shared/circuitsPatchFixtures.json（vitest circuitsPatch.test.ts ×
// cargo circuits_patch_fixture_parity 各吃一遍）。
//
// 语义要点（改一边不改另一边＝两头各红一头）：
//  · .djs＝顶层 {cells:[...]} 的 JSON：器件与连线都是 cell 行（连线 isLink:true）；
//    patch 只动顶层 cells——嵌图 subcircuitGraph 内层行第一期 ⛔ 直改（重开画布改）。
//  · set 只改现有字段（type/constant/label/net 四键），⛔ 造新字段——造字段＝改行结构，
//    第一期 ⛔；set.type 禁 Wire（把器件改成连线＝结构手术）；与 delete:true 互斥。
//  · 连线行（isLink）本身 ⛔ 属性 patch 也 ⛔ 删（连线是结构元素——重连线属结构手术
//    第一期 ⛔）；delete 非连线器件时连带清 source/target 引用它的连线行（removedWires
//    如实报，count 进 counts.wiresRemoved）。
//  · 出口是判别联合（⛔ throw）：verdict（PARSE_ERROR——graph 族 ok:true 读数形三键）
//    ／reject（BAD_ARGS·NOT_FOUND·BAD_REQUEST·TOO_LARGE 信封码）／ok（receipt＋
//    nextText）——臂层 switch 三支；snapshot/bindingsAudit 归臂层（内核纯函数，
//    ⛔ crypto——sha256 由臂层算好传进来，失准比在内核＝夹具可拍）。
//  · unchanged＝语义级判定（set 全键 from==to 且无删除）→ nextText 回原文本、臂层
//    跳写盘（snapshot:null）——防「值没变却因 stringify 重排动盘」。
//  · 帽：patch 后文本超写帽（与 fs.writeTextFile 的 TEXT_WRITE_CAP 同值 2MB）＝
//    TOO_LARGE，⛔ 截断冒充写盘。
//  · 引擎差在册：nextText 的 JSON 序——JS stringify 保插入序、Rust serde_json 键
//    字母序（arbitrary_precision 保数字原文）——语义等、字节可能异；两壳各自写盘后
//    下一枪读回都等价（成对判据只拍回执，⛔ 拍 nextText）。
// ─────────────────────────────────────────────────────────────────────────────

import { utf8Bytes } from './utf8Len';   // 字节数唯一主人（#170／R238），⛔ 在本档再数一遍
import { EDIT_CELL_TYPES } from './circuitsEdit';   // R541·C12：set.type 词表——与 circuits.edit 同一份（⛔ 第二套清单）

/** patch 后写盘文本帽——与 fs.writeTextFile 的 TEXT_WRITE_CAP（2048*1024）同值（⛔ 第二套数字）。 */
export const CIRCUITS_PATCH_WRITE_CAP = 2048 * 1024;

/** set 的词表（四键）——结构字段（bits/order/position/inputs/source/target…）第一期 ⛔ 动。 */
export const PATCH_SET_KEYS: readonly string[] = ['type', 'constant', 'label', 'net'];

export interface CircuitsPatchChanged { from: string; to: string }
export interface CircuitsPatchReceipt {
  ok: true;
  path: string;
  id: string;
  action: 'patch' | 'delete';
  /** patch 支才有——只含有变键（from!=to），全没变＝unchanged 支省略。 */
  changed?: Record<string, CircuitsPatchChanged>;
  /** delete 支才有——连带清掉的连线行 id（引用目标 source/target 的 isLink 行）。 */
  removedWires?: string[];
  counts: { cellsBefore: number; cellsAfter: number; wiresRemoved: number };
  basis: { path: string; bytes: number; parser: 'raw-json+patch/1'; sha256: string };
  unchanged: boolean;
}
export type CircuitsPatchOutcome =
  | { kind: 'verdict'; receipt: Record<string, unknown> }
  | { kind: 'reject'; code: 'BAD_ARGS' | 'NOT_FOUND' | 'BAD_REQUEST' | 'TOO_LARGE'; message: string }
  | { kind: 'ok'; receipt: CircuitsPatchReceipt; nextText: string };

const isPlainObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/**
 * 属性级回写内核：read(path,bytes,text,args,sha) → verdict/reject/ok 三支。
 * 臂层职责（两壳各写）：读盘（.djs 门）→ 算 sha256 → 本内核 → ok 支带快照写盘
 * （扩展壳 writeWithSnapshotFs／桌面 snapshots::write_with_snapshot）＋并发锁
 * （per-rel 串行链／table_write_guard）→ bindings.audit 回摘要计数。
 */
export function patchCellCore(
  path: string,
  bytes: number,
  text: string,
  args: Record<string, unknown>,
  actualSha256: string,
): CircuitsPatchOutcome {
  const reject = (code: 'BAD_ARGS' | 'NOT_FOUND' | 'BAD_REQUEST' | 'TOO_LARGE', message: string): CircuitsPatchOutcome =>
    ({ kind: 'reject', code, message });

  // ── ① 实参形状（BAD_ARGS——调用方的锅） ──
  if (typeof args.id !== 'string' || !args.id) {
    return reject('BAD_ARGS', 'circuits.patchCell 的 id 要非空 string（目标器件 id——graph.read 的 cells[].id 是真名表）');
  }
  const id = args.id;
  if (args.expectedSha256 !== undefined && typeof args.expectedSha256 !== 'string') {
    return reject('BAD_ARGS', 'circuits.patchCell 的 expectedSha256 要 string（改前档 sha256 hexdigest——改前先读拿指纹）');
  }
  const hasDelete = args.delete !== undefined;
  if (hasDelete && typeof args.delete !== 'boolean') {
    return reject('BAD_ARGS', 'circuits.patchCell 的 delete 只收 boolean（删行给 true）——其他类型不收');
  }
  const doDelete = args.delete === true;
  const hasSet = args.set !== undefined;
  if (hasSet && !isPlainObject(args.set)) {
    return reject('BAD_ARGS', 'circuits.patchCell 的 set 要对象（键＝type/constant/label/net 子集，值全 string）——散件/串/数组不收');
  }
  const set: Record<string, unknown> = hasSet ? args.set as Record<string, unknown> : {};
  if (doDelete && hasSet) {
    return reject('BAD_ARGS', 'circuits.patchCell 的 set 与 delete 互斥——属性改写给 set，删行给 delete:true（一次一颗语义）');
  }
  if (hasSet) {
    for (const k of Object.keys(set)) {
      if (!PATCH_SET_KEYS.includes(k)) {
        return reject('BAD_ARGS', `circuits.patchCell 的 set 词表外键「${k}」——只认 type/constant/label/net 四键（结构字段 bits/order/position/inputs/source/target 那族第一期 ⛔ 动）`);
      }
    }
    if (Object.keys(set).length === 0) {
      return reject('BAD_ARGS', 'circuits.patchCell 的 set 至少给一键（type/constant/label/net）——空 set＝无操作不收');
    }
    for (const [k, v] of Object.entries(set)) {
      if (typeof v !== 'string') {
        return reject('BAD_ARGS', `circuits.patchCell 的 set.${k} 要 string（type/constant/net 非空；label 允许空串＝清空）`);
      }
    }
    if (set.type === '') {
      return reject('BAD_ARGS', 'set.type 要非空——改成空类型＝毁行');
    }
    if (set.type === 'Wire') {
      return reject('BAD_ARGS', 'set.type 禁 Wire——连线是 isLink:true 的结构行，把器件改成连线＝结构手术（第一期 ⛔）');
    }
    // R541·C12（18 号档）：set.type 借 circuits.edit 的 EDIT_CELL_TYPES 同一份词表——
    // 旧形只拒 ''/'Wire'，`set.type:'Bff'` 落盘；graph.read 里它还在、画布 loadCells
    // 对未知类型静默跳行 ⇒ 器件消失而 agent 视角一切正常（graph 与画布两脸分裂）。
    // 正当用例（IO 翻转/Constant↔Clock）恰被这份词表覆盖；改门类型走 circuits.edit。
    if (set.type !== undefined && !EDIT_CELL_TYPES.includes(String(set.type))) {
      return reject('BAD_ARGS', `set.type 词表外类型「${set.type}」——只认 Input/Output/Constant/Clock 四类（改门类型走 circuits.edit，patchCell 第一期 ⛔）`);
    }
    if (set.constant === '') {
      return reject('BAD_ARGS', 'set.constant 要非空——Constant 清成空串无意义；整行不要走 delete');
    }
    if (set.net === '') {
      return reject('BAD_ARGS', 'set.net 要非空——针名清空无意义（label 才允许空串＝清空）');
    }
  }
  if (!doDelete && !hasSet) {
    return reject('BAD_ARGS', 'circuits.patchCell 要么给 set（属性改写）要么给 delete:true（删行）——什么都不给＝无操作不收');
  }
  // expectedSha256 失准＝改前指纹对不上（拿指纹与下枪之间档被改）——带实测 sha 拒，
  // 调用方重读拿新指纹再 patch（AI 闭环防失准写）。
  if (args.expectedSha256 !== undefined && args.expectedSha256 !== actualSha256) {
    return reject('BAD_ARGS', `expectedSha256 失准——档在拿指纹后已被改（期望 ${args.expectedSha256}，实测 ${actualSha256}）；重读拿新指纹再 patch`);
  }

  // ── ② 解析（verdict 支——graph 族 ok:true 读数形三键） ──
  let parsed: unknown;
  // R643：BOM 剥除（jsonc.ts:85 正本＋graph 主闸 R642 同批）——带 BOM 的 .circuits 档⛔ 假 PARSE_ERROR。
  try { parsed = JSON.parse(text.replace(/^﻿/, '')); } catch (e) {
    return { kind: 'verdict', receipt: { path, verdict: 'PARSE_ERROR', hint: `JSON 解析失败：${String((e as Error)?.message || e).slice(0, 160)}` } };
  }
  const cells = isPlainObject(parsed) ? parsed.cells : undefined;
  if (!Array.isArray(cells)) {
    return { kind: 'verdict', receipt: { path, verdict: 'PARSE_ERROR', hint: '顶层没有 cells 数组（.djs 是 {cells:[...]} 的 JSON 档）' } };
  }

  // ── ③ 目标查找（顶层匹配，嵌图不递归） ──
  const matches = (cells as Record<string, unknown>[]).filter((c) => isPlainObject(c) && c.id === id);
  if (matches.length === 0) {
    return reject('NOT_FOUND', `顶层 cells 里查无 id「${id}」——graph.read 的 cells[].id 是真名表；嵌图（subcircuitGraph）内层行第一期 ⛔ 直改`);
  }
  if (matches.length > 1) {
    return reject('BAD_REQUEST', `cells 里 id「${id}」出现 ${matches.length} 次——病档（歧义写 ⛔）；先 graph.read 核对，修档走画布`);
  }
  const target = matches[0];
  if (target.isLink) {
    return reject('BAD_REQUEST', `id「${id}」是连线行（isLink）——连线是结构元素，属性 patch 与删行第一期都 ⛔；改连线走画布重连`);
  }

  // ── ④ 手术（receipt 的语义部分在这里定型；snapshot/bindingsAudit 归臂层） ──
  const basis = { path, bytes, parser: 'raw-json+patch/1' as const, sha256: actualSha256 };
  const cellsBefore = cells.length;

  if (doDelete) {
    const removedWires: string[] = [];
    const newCells = (cells as Record<string, unknown>[]).filter((c) => {
      if (c === target) return false;
      if (isPlainObject(c) && c.isLink) {
        const s = isPlainObject(c.source) ? c.source.id : undefined;
        const t = isPlainObject(c.target) ? c.target.id : undefined;
        if (s === id || t === id) { removedWires.push(String(c.id ?? '')); return false; }
      }
      return true;
    });
    const nextText = JSON.stringify({ ...(parsed as Record<string, unknown>), cells: newCells });
    if (utf8Bytes(nextText) > CIRCUITS_PATCH_WRITE_CAP) {
      return reject('TOO_LARGE', `circuits.patchCell 没写：patch 后文本 ${utf8Bytes(nextText)} 字节超帽 ${CIRCUITS_PATCH_WRITE_CAP}——⛔ 截断冒充写盘；先精简图`);
    }
    return {
      kind: 'ok',
      receipt: {
        ok: true, path, id, action: 'delete',
        removedWires,
        counts: { cellsBefore, cellsAfter: newCells.length, wiresRemoved: removedWires.length },
        basis, unchanged: false,
      },
      nextText,
    };
  }

  // patch 支：只改现有字段（⛔ 造新字段）；中途拒时 parsed 只污染内核局部变量
  // （每次调用重新 parse），reject 支不带 nextText → 臂层不落盘，无副作用外泄。
  const changed: Record<string, CircuitsPatchChanged> = {};
  for (const k of Object.keys(set)) {
    if (!Object.prototype.hasOwnProperty.call(target, k)) {
      return reject('BAD_REQUEST', `这颗 cell（type=${String(target.type ?? '')}）没有 ${k} 字段——set.${k} 只改现有字段，造新字段第一期 ⛔（改行结构走画布）`);
    }
    const from = target[k];
    if (typeof from !== 'string') {
      return reject('BAD_REQUEST', `这颗 cell 的 ${k} 现值不是 string（病档）——先 graph.read 核对，修档走画布`);
    }
    const to = set[k] as string;
    if (from !== to) { changed[k] = { from, to }; target[k] = to; }
  }
  if (Object.keys(changed).length === 0) {
    return {
      kind: 'ok',
      receipt: {
        ok: true, path, id, action: 'patch',
        counts: { cellsBefore, cellsAfter: cellsBefore, wiresRemoved: 0 },
        basis, unchanged: true,
      },
      nextText: text,   // 语义没变——原文本原样回，臂层跳写盘（snapshot:null）
    };
  }
  // target 是 parsed.cells 内元素的引用（手术已生效）——stringify 整档＝保留其他顶层键。
  const nextText = JSON.stringify(parsed);
  if (utf8Bytes(nextText) > CIRCUITS_PATCH_WRITE_CAP) {
    return reject('TOO_LARGE', `circuits.patchCell 没写：patch 后文本 ${utf8Bytes(nextText)} 字节超帽 ${CIRCUITS_PATCH_WRITE_CAP}——⛔ 截断冒充写盘；先精简图`);
  }
  return {
    kind: 'ok',
    receipt: {
      ok: true, path, id, action: 'patch',
      changed,
      counts: { cellsBefore, cellsAfter: cellsBefore, wiresRemoved: 0 },
      basis, unchanged: false,
    },
    nextText,
  };
}
