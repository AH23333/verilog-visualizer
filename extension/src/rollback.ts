// ============================================================================
// R289／#191 扩展壳消费端：把 `.vv/snapshots/` 那些槽换成点得到的"上一版"
// （⇔桌面 `src-tauri/src/rollback.rs` 同构；网本体＝`./snapshots`，R280）。
// 三条读侧纪律与桌面逐字同形：
//   ① 列出来的每一版当场验槽还在（`present`）——索引里的幽灵行＝指着已删槽说"能退"；
//   ② 读不懂的行报颗数（`unreadableRows`），⛔ `catch{continue}` 把它吞掉；
//   ③ 退回这一枪自己也走网 ⇒ 当前版不丢、退错了还能再退，撤销不需要第二条通道。
// 布局名册（`.vv/snapshots` 与 `index.jsonl`）的主人＝`shared/rollbackFacts.ts`：写侧与读侧⛔ 各拼一遍。
// ============================================================================
import * as vscode from 'vscode';
import { ToolError, type ApprovalDiffPreview } from './toolRegistry';
import { writeWithSnapshotFs } from './snapshots';
import { rt12BadSegmentOf } from './projectStore';   // RT-12：判官一颗主人（⛔ 第四颗抄本再漂）
import { diffLanguageOf } from './toolsFs';   // R503：回退卡 diff 预览的高亮语言（toolsFs 那颗主人）
import { integrityDirHit, SCAN_CAP } from '../../shared/projectScan';
import { SOURCE_READ_CAP_BYTES } from '../../shared/verilogDomain';
import { KEEP_SNAPSHOTS, SNAP_DIR_SEGMENTS, SNAPSHOT_INDEX_NAME } from '../../shared/rollbackFacts';
import { isFileAbsent } from '../../shared/fsReadState';

export interface SnapshotVersion {
  seq: number; at: number; oldBytes: number; newBytes: number;
  /** 那颗槽此刻在不在盘上。⛔ 摆一颗按下去才知道是空的退路。 */
  present: boolean;
}

export interface SnapshotList {
  path: string;
  versions: SnapshotVersion[];
  /** 帽前匹配到的颗数（⛔ 由 `versions.length` 算：列表长度＝这次列得出几颗，档上有几版＝另一件事）。 */
  total: number;
  truncated: boolean;
  /** 索引档在不在盘上——"从没留过"与"读不到"是两种下落（⛔ 折成同一颗空列表）。 */
  indexPresent: boolean;
  /** 索引里读不懂／缺关键字段的行数（既没进列表也没被静默丢掉）。 */
  unreadableRows: number;
  /** 保留帽（由主人交回，界面上那句"最多留 N 版"⛔ 自己手打数字）。 */
  keep: number;
}

function snapRoot(root: vscode.Uri): vscode.Uri {
  return vscode.Uri.joinPath(root, ...SNAP_DIR_SEGMENTS);
}

function slotUri(root: vscode.Uri, seq: number, rel: string): vscode.Uri {
  return vscode.Uri.joinPath(snapRoot(root), String(seq), ...rel.split('/').filter(Boolean));
}

async function readIndex(root: vscode.Uri): Promise<string | null> {
  try { return new TextDecoder().decode(await vscode.workspace.fs.readFile(vscode.Uri.joinPath(snapRoot(root), SNAPSHOT_INDEX_NAME))); }
  catch { return null; }
}

/** API 面的路径判据（⛔ 改写、只拒）：空／绝对／带盘符／`..` 穿越一律 BAD_ARGS。
 *  ⚠ 这条规则在仓里已有多颗形状（桌面 `protocol.rs::api_rel`・扩展壳 `toolsFs.writeSourceText` 内联那一刀），
 *  本批不再发明第四颗措辞、沿用 toolsFs 的三问；收成一颗主人的欠项已登记（名册里"API 面路径判据"那条）。 */
export function relOrBadArgs(raw: string, who: string): string {
  const rel = raw.replace(/\\/g, '/');
  if (!rel) throw new ToolError('BAD_ARGS', `[API_BAD_ARGS] ${who} 缺 path`, '', 'args.path＝工程根相对档名，如 "sub/top.djs"');
  if (rel.startsWith('/') || /^[a-zA-Z]:/.test(rel) || rel.split('/').includes('..')) {
    throw new ToolError('BAD_ARGS', `[API_BAD_ARGS] ${who} 收到 ${rel}：⛔ 绝对路径、盘符或 \`..\` 穿越`, '', '按工程根相对给（两壳同规则，桌面 api_rel 同判）');
  }
  // R414（2026-11-07 补——此前漏＝同一枪 `'   '` 桌面 BAD_ARGS、扩展壳漏到下游换码）：
  // 整串空白⛔ 当合法相对名——Windows 把路尾空格当规范化丢掉，`join(root,'   ')` 指回工程根本身＝一句空白点名整棵工程。
  // 判据与 sanitizeRel／桌面 api_rel 同一张 `shared/pathFixtures.json` 表（rollbackFacts.test.ts 那格喂同一份）。
  if (!rel.trim()) throw new ToolError('BAD_ARGS', `[API_BAD_ARGS] ${who} 收到整串空白：${JSON.stringify(rel)}`, '',
    '要工程根本身没有这颗工具（点名一颗在册档名，如 top.v、tb/counter.v）');
  // A3（2026-11-08）：段尾空格／段尾点 ⇒ 拒（Windows 逐段规范化吃掉它们＝卡面与落盘各认各的名字）。
  // 与 `sanitizeRel`／桌面 `api_rel` 同一张 `shared/pathFixtures.json`；只拒段尾，段内空格合法，单颗 `.` 豁免。
  const tailed = rel.split('/').find((seg) => seg !== '.' && /[. ]$/.test(seg));
  if (tailed !== undefined) throw new ToolError('BAD_ARGS', `[API_BAD_ARGS] ${who} 收到一段以空格或点结尾：${JSON.stringify(rel)}（那一「${tailed}」）`, '',
    '去掉段尾的空格或点（Windows 会静默吃掉它们）；段内空格合法，如 a b.v');
  // RT-12（2026-11-08 同批补）：隐形墨（Cf）与拉丁×西里尔混写 ⇒ 拒——判官＝projectStore 的
  //  rt12BadSegmentOf 一颗主人（本档曾是第四颗抄本＝补规时漏补的那颗；桌面 api_rel 同一张夹具表）。
  const bad12 = rt12BadSegmentOf(rel);
  if (bad12?.kind === 'format') throw new ToolError('BAD_ARGS', `[API_BAD_ARGS] ${who} 收到的段「${bad12.seg}」带不可见/格式字符 U+${(bad12.codePoint ?? 0).toString(16).toUpperCase().padStart(4, '0')}——隐形墨（卡面与盘上各认各的）＝拒`, '',
    '把文件名里的不可见字符去掉（复制粘贴常带进零宽空格）');
  if (bad12?.kind === 'mixed') throw new ToolError('BAD_ARGS', `[API_BAD_ARGS] ${who} 收到的段「${bad12.seg}」拉丁与西里尔字母混写——同形欺骗那族；要么全西里尔要么全拉丁，⛔ 混`, '',
    '统一用拉丁字母或全西里尔拼写');
  return rel;
}

/** 列出某一档留过的版本（seq 从新到旧，帽由调用方给＝`SCAN_CAP`）。 */
export async function listSnapshotVersions(root: vscode.Uri, rawRel: string, cap: number = SCAN_CAP): Promise<SnapshotList> {
  const rel = relOrBadArgs(rawRel, 'listSnapshots');
  const raw = await readIndex(root);
  if (raw === null) {
    // 读不到分两种：档真不在（从没留过）与档在而读不动——两者都要如实分开，⛔ 交同一颗空列表。
    let present = false;
    try { await vscode.workspace.fs.stat(vscode.Uri.joinPath(snapRoot(root), SNAPSHOT_INDEX_NAME)); present = true; } catch { present = false; }
    return { path: rel, versions: [], total: 0, truncated: false, indexPresent: present, unreadableRows: 0, keep: KEEP_SNAPSHOTS };
  }
  const rows: SnapshotVersion[] = [];
  let unreadable = 0;
  for (const line of raw.split('\n').filter((l) => l.trim() !== '')) {
    let parsed: Record<string, unknown> | null = null;
    try { parsed = JSON.parse(line) as Record<string, unknown>; } catch { unreadable++; continue; }
    const seq = typeof parsed.seq === 'number' ? parsed.seq : NaN;
    const gotRel = typeof parsed.rel === 'string' ? parsed.rel.replace(/\\/g, '/') : '';
    if (!Number.isInteger(seq) || !gotRel) { unreadable++; continue; }
    if (gotRel !== rel) continue;
    let present = true;
    try { await vscode.workspace.fs.stat(slotUri(root, seq, rel)); } catch { present = false; }
    rows.push({
      seq, present,
      at: typeof parsed.at === 'number' ? parsed.at : 0,
      oldBytes: typeof parsed.oldBytes === 'number' ? parsed.oldBytes : 0,
      newBytes: typeof parsed.newBytes === 'number' ? parsed.newBytes : 0,
    });
  }
  rows.sort((a, b) => b.seq - a.seq);
  const total = rows.length;
  const truncated = total > cap;
  return { path: rel, versions: rows.slice(0, cap), total, truncated, indexPresent: true, unreadableRows: unreadable, keep: KEEP_SNAPSHOTS };
}

/** 退回一版：那一版的字节写回原路径，**这一枪自己也走网**（当前版因此不会丢）。
 * R318／#193：回包补上契约声明的 `path`（`host.restoreSnapshot.returns`＋webview 侧
 * `SnapshotRestore` 早写着；旧回包少这颗键＝键集偏离名册，被 RPC 线成对尺当场量出）。 */
export async function restoreSnapshot(root: vscode.Uri, rawRel: string, seq: number): Promise<{ path: string; bytes: number; restoredFrom: number; snapshot: number | null; created: boolean }> {
  const rel = relOrBadArgs(rawRel, 'restoreSnapshot');
  const segs = rel.split('/').filter(Boolean);   // 落点重建（joinPath）仍用这颗
  // R476：与写面同尺（完整性集）。旧形自己抄的扫描尺会把 R474 后已放开的
  // .github/… 快照回退拒掉＝「能写、能留版、退不回来」的两阶段分家。
  const badDir = integrityDirHit(rel, false);
  if (badDir) {
    throw new ToolError('BAD_REQUEST', `[API_BAD_REQUEST] restoreSnapshot 没退：「${badDir}/」是完整性目录`, '',
      '.git/.vv 归仓库与回退网；其余目录自 R474 起可回退');
  }
  if (!Number.isInteger(seq) || seq < 1) {
    throw new ToolError('BAD_ARGS', `[API_BAD_ARGS] restoreSnapshot 的 seq 不是版本号：${String(seq)}`, '', '可退的号问 listSnapshots');
  }
  const slot = slotUri(root, seq, rel);
  let st: { size: number; type?: number } | null = null;
  try { st = await vscode.workspace.fs.stat(slot); } catch { st = null; }
  if (!st) {
    const known = (await listSnapshotVersions(root, rel, Number.MAX_SAFE_INTEGER)).versions.some((v) => v.seq === seq);
    throw new ToolError('NOT_FOUND', `[API_NOT_FOUND] restoreSnapshot 没退：第 ${seq} 版的槽不在（${rel}）`
      + (known ? '——索引里还留着这一行，说明它已随保留帽被剪掉' : '——索引里也没这一版'), '',
      '列一下还能退哪几版：listSnapshots');
  }
  if ((st as { type?: number }).type === vscode.FileType.Directory) {
    throw new ToolError('BAD_REQUEST', `[API_BAD_REQUEST] restoreSnapshot 没退：第 ${seq} 版那颗是目录不是档`, '');
  }
  if (st.size > SOURCE_READ_CAP_BYTES) {
    throw new ToolError('TOO_LARGE', `[API_TOO_LARGE] restoreSnapshot 没退：第 ${seq} 版有 ${st.size} 字节，超过宿主文件桥上限 ${SOURCE_READ_CAP_BYTES} 字节`, '');
  }
  const bytes = await vscode.workspace.fs.readFile(slot);
  const target = vscode.Uri.joinPath(root, ...segs);
  let onDisk: number | null = null;
  try { onDisk = (await vscode.workspace.fs.stat(target)).size; } catch { onDisk = null; }
  const snapshot = await writeWithSnapshotFs(target, bytes);   // ③ 退这一枪自己也留版
  return { path: rel, bytes: bytes.byteLength, restoredFrom: seq, snapshot, created: onDisk === null };
}

/** R503（#193·R327 逃生门启用）：回退卡的 diff 预览——旧文＝盘上现文、新文＝那颗槽的内容
 *  （fs.writeTextFile 那颗 diffPreview 的姊妹形；只读⛔ 落笔，落笔是 restoreSnapshot 的事）。
 *  诚实形：目标/槽任一读不动或非 UTF-8＝undefined（审批卡照出，「查看改动」退化为说明——
 *  ⛔ 拿替换符形态冒充盘上现文，也⛔ 缺哪边就瞒哪边）。 */
export async function restoreDiffPreview(root: vscode.Uri, rawRel: string, seq: number): Promise<ApprovalDiffPreview | undefined> {
  const rel = relOrBadArgs(rawRel, 'restoreSnapshot');
  const slot = slotUri(root, seq, rel);
  let slotBytes: Uint8Array;
  try { slotBytes = await vscode.workspace.fs.readFile(slot); } catch { return undefined; }
  let old: Uint8Array | null = null;
  const target = vscode.Uri.joinPath(root, ...rel.split('/').filter(Boolean));
  try { old = await vscode.workspace.fs.readFile(target); } catch (e) {
    if (!isFileAbsent(e)) return undefined;
    old = null;
  }
  const decoder = new TextDecoder('utf-8', { fatal: true });
  try {
    decoder.decode(slotBytes);
    if (old !== null) decoder.decode(old);
  } catch { return undefined; }
  return {
    oldText: old === null ? '' : new TextDecoder().decode(old),
    newText: new TextDecoder().decode(slotBytes),
    created: old === null,
    language: diffLanguageOf(rel),
    title: rel,
  };
}
