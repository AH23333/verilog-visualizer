// R507（33 号档 §2 A3 行正本·整图编辑）：circuits.editGraph / circuits.undoEdit 的内核正本。
// 桌面镜像＝src-tauri/src/protocol.rs 的 circuits_edit_* 族；成对夹具＝circuitsEditFixtures.json
// （vitest circuitsEdit.test.ts × cargo circuits_edit_fixture_parity 各吃一遍）。
//
// 语义：.djs 顶层 cells 的结构手术批——ops 数组逐颗顺次落刀（后面的 op 看得见前面的效果：
// 一枪「addCell 两颗＋addWire 接上」是正经用法）；任一颗 op 拒＝整批拒（⛔ 半截手术——
// receipt 不出、nextText 不带，臂层不落盘，parsed 只污染内核局部变量）。词表：
//   · addCell 的 type 只认 Input/Output/Constant/Clock（画布 IO 面板那族——闭名单；
//     组合逻辑门/时序件走 .v 编译链再 copyToSandbox，⛔ 在这颗工具里造门）。
//   · 器件行按「最小行」合成（id/type/position/各类型字段）——画布装载（sandboxLoad/loadCells）
//     的 attrs/size 全是 digitaljs 类缺省补的渲染糖，⛔ 在这里手造（半吊子 attrs＝渲染病）。
//   · 连线行不带 id（装载路径给线发 fresh GUID；盘上的线 id 只在 faithful 还原才保——
//     removeWire 按「源靶口对」找线，id 不是稳定句柄）。
// 撤销：臂层把改前正文存进 .vv/undo-edit/<batchId>/<rel>（单槽台账——新枪顶旧枪），
// batchId 进回包；circuits.undoEdit 按号盖回（校验/文案在本内核＝两翼同形）。
// 出口判别联合（⛔ throw——与 patchCellCore 同款）：verdict（graph 族 ok:true 读数形三键）／
// reject（四码信封）／ok{receipt, nextText}。sha256 由臂层算，expectedSha256 失准比在内核
// ＝成对夹具可拍。⛔ 拍 nextText（JS stringify 保插入序、Rust serde_json 键字母序——引擎差
// 在册，同 circuitsPatchFixtures 的 why）。

import { staticPorts, subcircuitPorts, type GraphPort, type DjsCellLike } from './graphModel';

/** addCell 的 type 闭名单（digitaljs io.mjs 的现代名；Button/Lamp/NumEntry/NumDisplay 是
 * 旧档别名 ⛔ 新造——loadCells 显式传 type ⇒ 存盘保留字面名，新件一律现代名）。 */
export const EDIT_CELL_TYPES: readonly string[] = ['Input', 'Output', 'Constant', 'Clock'];
/** 一批 ops 的帽——更大批拆枪（回执逐颗对得上才好撤；病档排查也不至于大海捞针）。 */
export const EDIT_OPS_CAP = 64;

export const CIRCUITS_EDIT_WRITE_CAP = 2048 * 1024;

export interface CircuitsEditOpReceipt {
  op: 'addCell' | 'removeCell' | 'addWire' | 'removeWire';
  [k: string]: unknown;
}
export interface CircuitsEditReceipt {
  ok: true; path: string; action: 'edit';
  ops: CircuitsEditOpReceipt[];
  counts: {
    cellsBefore: number; cellsAfter: number;
    cellsAdded: number; cellsRemoved: number;
    wiresAdded: number; wiresRemoved: number;
  };
  basis: { path: string; bytes: number; parser: 'raw-json+edit/1'; sha256: string };
}
export type CircuitsEditOutcome =
  | { kind: 'verdict'; receipt: Record<string, unknown> }
  | { kind: 'reject'; code: 'BAD_ARGS' | 'NOT_FOUND' | 'BAD_REQUEST' | 'TOO_LARGE'; message: string }
  | { kind: 'ok'; receipt: CircuitsEditReceipt; nextText: string };

const isPlainObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const utf8Bytes = (s: string): number => new TextEncoder().encode(s).length;

export function editGraphCore(
  path: string, bytes: number, text: string,
  args: Record<string, unknown>, actualSha256: string,
): CircuitsEditOutcome {
  const reject = (code: 'BAD_ARGS' | 'NOT_FOUND' | 'BAD_REQUEST' | 'TOO_LARGE', message: string): CircuitsEditOutcome =>
    ({ kind: 'reject', code, message });

  // ── ① 实参形状（BAD_ARGS——调用方的锅；文案与 Rust 镜像逐字，检查序也镜像） ──
  const opsRaw = args.ops;
  if (!Array.isArray(opsRaw) || opsRaw.length === 0) {
    return reject('BAD_ARGS', 'circuits.editGraph 的 ops 要非空数组（整图手术批：addCell/removeCell/addWire/removeWire 逐颗排进去）——散件/串/空数组不收');
  }
  if (opsRaw.length > EDIT_OPS_CAP) {
    return reject('BAD_ARGS', `circuits.editGraph 的 ops 一批最多 ${EDIT_OPS_CAP} 颗——更大批拆枪下（回执逐颗对得上才好撤）`);
  }
  if (args.expectedSha256 !== undefined && typeof args.expectedSha256 !== 'string') {
    return reject('BAD_ARGS', 'circuits.editGraph 的 expectedSha256 要 string（改前档 sha256 hexdigest——改前先读拿指纹）');
  }

  // ── ② 解析（verdict 支——graph 族 ok:true 读数形三键） ──
  let parsed: unknown;
  // R643：BOM 剥除（jsonc.ts:85 正本＋graph 主闸 R642 同批）——带 BOM 的 .circuits 档⛔ 假 PARSE_ERROR。
  try { parsed = JSON.parse(text.replace(/^\uFEFF/, '')); } catch (e) {
    return { kind: 'verdict', receipt: { path, verdict: 'PARSE_ERROR', hint: `JSON 解析失败：${String((e as Error)?.message || e).slice(0, 160)}` } };
  }
  const cells = isPlainObject(parsed) ? parsed.cells : undefined;
  if (!Array.isArray(cells)) {
    return { kind: 'verdict', receipt: { path, verdict: 'PARSE_ERROR', hint: '顶层没有 cells 数组（.djs 是 {cells:[...]} 的 JSON 档）' } };
  }

  // 乐观锁失准＝拿指纹后档被改——带实测 sha 拒（AI 闭环防失准写；patchCell 同款）。
  if (args.expectedSha256 !== undefined && args.expectedSha256 !== actualSha256) {
    return reject('BAD_ARGS', `expectedSha256 失准——档在拿指纹后已被改（期望 ${args.expectedSha256}，实测 ${actualSha256}）；重读拿新指纹再 edit`);
  }

  // ── ③ 手术批（顺次落刀；任一颗拒＝整批拒——中途拒时 parsed 只污染内核局部变量，
  //     reject 支不带 nextText → 臂层不落盘，无副作用外泄）。端口名表＝staticPorts/
  //     subcircuitPorts（graphModel 同一颗主人——口名/方向/位宽的判据不另立）。 ──
  const rows = cells as unknown[];
  const cellsBefore = rows.length;
  const opReceipts: CircuitsEditOpReceipt[] = [];
  let cellsAdded = 0, cellsRemoved = 0, wiresAdded = 0, wiresRemoved = 0;
  const isWireRow = (c: unknown): c is Record<string, unknown> =>
    isPlainObject(c) && (c.isLink === true || (isPlainObject(c.source) && isPlainObject(c.target)));
  const deviceRow = (c: unknown): Record<string, unknown> | null =>
    (isPlainObject(c) && !isWireRow(c)) ? c : null;

  for (let i = 0; i < opsRaw.length; i++) {
    const at = `ops[${i}]`;
    const op = opsRaw[i];
    if (!isPlainObject(op)) {
      return reject('BAD_ARGS', `circuits.editGraph 的 ${at} 要 {op:'addCell'|'removeCell'|'addWire'|'removeWire', …}——散件/串不收`);
    }
    switch (op.op) {
      case 'addCell': {
        const id = op.id;
        if (typeof id !== 'string' || id === '') {
          return reject('BAD_ARGS', `circuits.editGraph 的 ${at}.addCell 的 id 要非空 string（新器件的 id——全新造，撞现有 id 拒）`);
        }
        const type = op.type;
        if (typeof type !== 'string' || !EDIT_CELL_TYPES.includes(type)) {
          return reject('BAD_ARGS', `circuits.editGraph 的 ${at}.addCell 的 type 词表外「${String(type)}」——只认 Input/Output/Constant/Clock 四类（IO 引脚/常量/时钟＝画布 IO 面板那族；组合逻辑门/时序件走 .v 编译链再 copyToSandbox）`);
        }
        const pos = op.position;
        if (!isPlainObject(pos) || !Number.isFinite(Number(pos.x)) || !Number.isFinite(Number(pos.y))) {
          return reject('BAD_ARGS', `circuits.editGraph 的 ${at}.addCell 的 position 要 {x,y} 两颗有限数（画布坐标——手摆也要有落点）`);
        }
        if (op.bits !== undefined && (typeof op.bits !== 'number' || !Number.isInteger(op.bits) || op.bits < 1)) {
          return reject('BAD_ARGS', `circuits.editGraph 的 ${at}.addCell 的 bits 要正整数（位宽）——散件/串/零负数不收`);
        }
        if (op.order !== undefined && (typeof op.order !== 'number' || !Number.isFinite(op.order))) {
          return reject('BAD_ARGS', `circuits.editGraph 的 ${at}.addCell 的 order 要数（IO 排序尺 order→y→x）——散件/串不收`);
        }
        if (op.label !== undefined && typeof op.label !== 'string') {
          return reject('BAD_ARGS', `circuits.editGraph 的 ${at}.addCell 的 label 要 string（缺省＝net/constant）`);
        }
        let row: Record<string, unknown>;
        if (type === 'Input' || type === 'Output') {
          const net = op.net;
          if (typeof net !== 'string' || net === '') {
            return reject('BAD_ARGS', `circuits.editGraph 的 ${at}.addCell 的 net 要非空 string（${type} 的针名——graph.read 的 nets 名表）`);
          }
          const bits = typeof op.bits === 'number' ? op.bits : 1;
          row = { id, type, position: { x: Number(pos.x), y: Number(pos.y) }, bits, net, label: typeof op.label === 'string' ? op.label : net };
          if (typeof op.order === 'number') row.order = op.order;
        } else if (type === 'Constant') {
          const constant = op.constant;
          if (typeof constant !== 'string' || constant === '' || !/^[01xzXZ]+$/.test(constant)) {
            return reject('BAD_ARGS', `circuits.editGraph 的 ${at}.addCell 的 constant 要非空 01xz 串（每位一字符、位数＝串长——3vl 字母表）`);
          }
          if (op.net !== undefined) {
            return reject('BAD_ARGS', `circuits.editGraph 的 ${at}.addCell 的 Constant 不收 net（常量的值就是 constant 串——针名归连线 netname）`);
          }
          if (typeof op.bits === 'number' && op.bits !== constant.length) {
            return reject('BAD_ARGS', `circuits.editGraph 的 ${at}.addCell 的 Constant 的 bits 由 constant 串长定（给了 ${op.bits} ≠ 串长 ${constant.length}——别给，或对齐）`);
          }
          row = { id, type, position: { x: Number(pos.x), y: Number(pos.y) }, constant, label: typeof op.label === 'string' ? op.label : constant };
        } else {  // Clock
          if (typeof op.bits === 'number' && op.bits !== 1) {
            return reject('BAD_ARGS', `circuits.editGraph 的 ${at}.addCell 的 Clock 的 bits 恒 1（io.mjs 硬编码）——别给 bits`);
          }
          const net = op.net;
          if (net !== undefined && (typeof net !== 'string' || net === '')) {
            return reject('BAD_ARGS', `circuits.editGraph 的 ${at}.addCell 的 net 要非空 string（Clock 的针名）`);
          }
          row = { id, type, position: { x: Number(pos.x), y: Number(pos.y) } };
          if (typeof net === 'string') row.net = net;
          row.label = typeof op.label === 'string' ? op.label : (typeof net === 'string' ? net : 'clk');
        }
        if (rows.some((c) => isPlainObject(c) && c.id === id)) {
          return reject('BAD_REQUEST', `circuits.editGraph 的 ${at}.addCell 的 id「${id}」已在顶层 cells（新件 id 要全新——graph.read 的 cells[].id 是真名表）`);
        }
        rows.push(row);
        cellsAdded += 1;
        opReceipts.push({ op: 'addCell', id, type, position: { x: Number(pos.x), y: Number(pos.y) }, bits: row.bits ?? null, net: row.net ?? null, label: row.label ?? null });
        break;
      }
      case 'removeCell': {
        const id = op.id;
        if (typeof id !== 'string' || id === '') {
          return reject('BAD_ARGS', `circuits.editGraph 的 ${at}.removeCell 的 id 要非空 string（目标器件 id）`);
        }
        const idx = rows.findIndex((c) => isPlainObject(c) && c.id === id);
        if (idx < 0) {
          return reject('NOT_FOUND', `circuits.editGraph 的 ${at}.removeCell 顶层 cells 查无 id「${id}」——graph.read 的 cells[].id 是真名表；嵌图（subcircuitGraph）内层行暂不支持直接操作`);
        }
        if (isWireRow(rows[idx])) {
          return reject('BAD_REQUEST', `circuits.editGraph 的 ${at}.removeCell 的 id「${id}」是连线行（isLink）——删连线走 removeWire`);
        }
        const removedWires: string[] = [];
        for (let j = rows.length - 1; j >= 0; j--) {
          const c = rows[j];
          if (!isWireRow(c)) continue;
          const s = isPlainObject(c.source) ? c.source.id : undefined;
          const t = isPlainObject(c.target) ? c.target.id : undefined;
          if (s === id || t === id) { removedWires.push(String(c.id ?? '')); rows.splice(j, 1); wiresRemoved += 1; }
        }
        rows.splice(rows.findIndex((c) => isPlainObject(c) && c.id === id), 1);
        cellsRemoved += 1;
        opReceipts.push({ op: 'removeCell', id, removedWires });
        break;
      }
      case 'addWire': {
        const { source, target } = op;
        if (!isPlainObject(source) || !isPlainObject(target)
          || typeof source.id !== 'string' || source.id === '' || typeof source.port !== 'string' || source.port === ''
          || typeof target.id !== 'string' || target.id === '' || typeof target.port !== 'string' || target.port === '') {
          return reject('BAD_ARGS', `circuits.editGraph 的 ${at}.addWire 的 source/target 要 {id,port}（各两颗非空 string——源是 out 口、靶是 in 口）`);
        }
        const srcCell = deviceRow(rows.find((c) => isPlainObject(c) && c.id === source.id));
        if (!srcCell) {
          return reject(isWireRow(rows.find((c) => isPlainObject(c) && c.id === source.id))
            ? 'BAD_REQUEST' : 'NOT_FOUND',
            isWireRow(rows.find((c) => isPlainObject(c) && c.id === source.id))
              ? `circuits.editGraph 的 ${at}.addWire 的 source 指到连线行「${source.id}」——连线不能当器件接（isLink）`
              : `circuits.editGraph 的 ${at}.addWire 的 source 查无 id「${source.id}」——graph.read 的 cells[].id 是真名表`);
        }
        const tgtCell = deviceRow(rows.find((c) => isPlainObject(c) && c.id === target.id));
        if (!tgtCell) {
          return reject(isWireRow(rows.find((c) => isPlainObject(c) && c.id === target.id))
            ? 'BAD_REQUEST' : 'NOT_FOUND',
            isWireRow(rows.find((c) => isPlainObject(c) && c.id === target.id))
              ? `circuits.editGraph 的 ${at}.addWire 的 target 指到连线行「${target.id}」——连线不能当器件接（isLink）`
              : `circuits.editGraph 的 ${at}.addWire 的 target 查无 id「${target.id}」——graph.read 的 cells[].id 是真名表`);
        }
        if (source.id === target.id && source.port === target.port) {
          return reject('BAD_REQUEST', `circuits.editGraph 的 ${at}.addWire 的 source 与 target 同口（同器件同口自连环不收）`);
        }
        // 口名/方向判据：staticPorts（含 Constant/Clock 等闭名单件）→ Subcircuit 走 subcircuitPorts
        // （嵌图 IO 名表）；未建模类型（ports null）只要求口名非空——画布装载自会跳坏线（honest 弃权）。
        const srcPorts = staticPortsOf(srcCell);
        const tgtPorts = staticPortsOf(tgtCell);
        if (srcPorts && !srcPorts.some((p) => p.name === source.port && p.dir === 'out')) {
          return reject('BAD_REQUEST', `circuits.editGraph 的 ${at}.addWire 的 source 口「${source.port}」不是 ${source.id}（${String(srcCell.type ?? '')}）的 out 口——口名/方向先 graph.read 核（staticPorts/subcircuitPorts 名表）`);
        }
        if (tgtPorts && !tgtPorts.some((p) => p.name === target.port && p.dir === 'in')) {
          return reject('BAD_REQUEST', `circuits.editGraph 的 ${at}.addWire 的 target 口「${target.port}」不是 ${target.id}（${String(tgtCell.type ?? '')}）的 in 口——口名/方向先 graph.read 核（staticPorts/subcircuitPorts 名表）`);
        }
        const dup = rows.some((c) => isWireRow(c)
          && isPlainObject(c.source) && isPlainObject(c.target)
          && c.source.id === source.id && c.source.port === source.port
          && c.target.id === target.id && c.target.port === target.port);
        if (dup) {
          return reject('BAD_REQUEST', `circuits.editGraph 的 ${at}.addWire 这条线已在（${source.id}.${source.port}→${target.id}.${target.port}）——同源同靶同口重复连线不收；改道先 removeWire`);
        }
        const netname = op.netname;
        if (netname !== undefined && (typeof netname !== 'string' || netname === '')) {
          return reject('BAD_ARGS', `circuits.editGraph 的 ${at}.addWire 的 netname 要非空 string（线名——不给＝画布装载时自动 N 序号）`);
        }
        const srcPortBits = srcPorts?.find((p) => p.name === source.port && p.dir === 'out')?.bits;
        const row: Record<string, unknown> = {
          type: 'Wire', isLink: true,
          source: { id: source.id, port: source.port },
          target: { id: target.id, port: target.port },
        };
        if (typeof netname === 'string') row.netname = netname;
        if (typeof srcPortBits === 'number') row.bits = srcPortBits;
        rows.push(row);
        wiresAdded += 1;
        opReceipts.push({ op: 'addWire', source: { id: source.id, port: source.port }, target: { id: target.id, port: target.port }, netname: netname ?? null, bits: typeof srcPortBits === 'number' ? srcPortBits : null });
        break;
      }
      case 'removeWire': {
        const { source, target } = op;
        if (!isPlainObject(source) || !isPlainObject(target)
          || typeof source.id !== 'string' || source.id === '' || typeof source.port !== 'string' || source.port === ''
          || typeof target.id !== 'string' || target.id === '' || typeof target.port !== 'string' || target.port === '') {
          return reject('BAD_ARGS', `circuits.editGraph 的 ${at}.removeWire 的 source/target 要 {id,port}（各两颗非空 string——按口对找线）`);
        }
        const hits: Array<Record<string, unknown>> = [];
        for (const c of rows) {
          if (!isWireRow(c)) continue;
          if (isPlainObject(c.source) && isPlainObject(c.target)
            && c.source.id === source.id && c.source.port === source.port
            && c.target.id === target.id && c.target.port === target.port) hits.push(c);
        }
        if (hits.length === 0) {
          return reject('NOT_FOUND', `circuits.editGraph 的 ${at}.removeWire 这条线不在（${source.id}.${source.port}→${target.id}.${target.port}）——先 graph.read 核对（线按口对找，wire 行不进 cells[].id 名表）`);
        }
        if (hits.length > 1) {
          return reject('BAD_REQUEST', `circuits.editGraph 的 ${at}.removeWire 这对口有 ${hits.length} 条线——病档（有歧义，拒删）；逐条删先修档`);
        }
        rows.splice(rows.indexOf(hits[0]), 1);
        wiresRemoved += 1;
        opReceipts.push({ op: 'removeWire', source: { id: source.id, port: source.port }, target: { id: target.id, port: target.port }, netname: typeof hits[0].netname === 'string' ? hits[0].netname : null });
        break;
      }
      default:
        return reject('BAD_ARGS', `circuits.editGraph 的 ${at} 的 op 词表外「${String(op.op)}」——只认 addCell/removeCell/addWire/removeWire 四式`);
    }
  }

  // ── ④ 落笔（stringify 整档＝保留其他顶层键；帽同 patchCell——⛔ 截断冒充写盘） ──
  const nextText = JSON.stringify(parsed);
  if (utf8Bytes(nextText) > CIRCUITS_EDIT_WRITE_CAP) {
    return reject('TOO_LARGE', `circuits.editGraph 没写：edit 后文本 ${utf8Bytes(nextText)} 字节超帽 ${CIRCUITS_EDIT_WRITE_CAP}——不会截断后冒充写盘；先精简图`);
  }
  return {
    kind: 'ok',
    receipt: {
      ok: true, path, action: 'edit',
      ops: opReceipts,
      counts: { cellsBefore, cellsAfter: rows.length, cellsAdded, cellsRemoved, wiresAdded, wiresRemoved },
      basis: { path, bytes, parser: 'raw-json+edit/1', sha256: actualSha256 },
    },
    nextText,
  };
}

// ── circuits.undoEdit：按号盖回（.vv/undo-edit/<batchId>/<rel> 的单槽台账消费端） ──
// 实参校验/文案在本内核＝两翼同形；包的在场与否（bundleRel）与盖回落盘归臂层。

/** 口名表（addWire 的方向/位宽判据）——staticPorts/subcircuitPorts 一颗主人（graphModel，
 * graph 族同一判据源；Subcircuit 走嵌图 IO 名表，未建模类型 null＝弃权只查非空）。 */
function staticPortsOf(c: Record<string, unknown>): GraphPort[] | null {
  const like = c as DjsCellLike;
  const t = String(like.type ?? '');
  if (t === 'Subcircuit') return subcircuitPorts(like);
  return staticPorts(like);
}

export interface CircuitsUndoEditReceipt {
  ok: true; path: string; batchId: number; restored: number;
}
export type CircuitsUndoEditOutcome =
  | { kind: 'reject'; code: 'BAD_ARGS' | 'NOT_FOUND'; message: string }
  | { kind: 'ok'; receipt: CircuitsUndoEditReceipt };

export function undoEditCore(
  args: Record<string, unknown>,
  /** 撤销包在场的根相对路径（单槽台账里那一枪的手术对象）；null＝包不在。 */
  bundleRel: string | null,
): CircuitsUndoEditOutcome {
  const raw = args.batchId;
  if (raw === undefined || raw === null) {
    return { kind: 'reject', code: 'BAD_ARGS', message: 'circuits.undoEdit 缺实参 batchId（要撤销哪一枪——circuits.editGraph 回包那颗）' };
  }
  if (typeof raw !== 'number' || !Number.isInteger(raw)) {
    return { kind: 'reject', code: 'BAD_ARGS', message: 'circuits.undoEdit 的 batchId 要正整数（circuits.editGraph 回包那颗）' };
  }
  if (raw < 1) {
    return { kind: 'reject', code: 'BAD_ARGS', message: `circuits.undoEdit 的 batchId 是 ${raw}（枪号从 1 起——0/负数没有那枪）` };
  }
  if (bundleRel === null) {
    return { kind: 'reject', code: 'NOT_FOUND', message: `circuits.undoEdit 没退：第 ${raw} 枪的撤销包不在（只留最近一枪——新枪顶了它、已撤销过）` };
  }
  return { kind: 'ok', receipt: { ok: true, path: bundleRel, batchId: raw, restored: 1 } };
}
