// ============================================================================
// R280／#179 扩展壳半颗：写前快照网本体（⇔桌面 `src-tauri/src/snapshots.rs` 同构）。
// 故事：用户/agent 覆盖 .djs・绑定表・导出档时旧版此前当场消失；桌面 R278 已把那张网
// 罩上（`.vv/snapshots/<序号>/<原相对名>` ＋ index.jsonl 记账），本档＝扩展壳这一半。
// 四步语义逐字对齐桌面（⛔ 两张脸）：
//   ① 工程根之外的落点＝直写（那颗⛔ 是这颗工程的账，快照进 `.vv/` 反而把别人的目录写进自己账本）；
//   ② 目标本来不存在（新建）＝直写（没有上一版可退）；
//   ③ 快照写不成＝**整颗拒写**（写了而退不回＝比不写更坏；Err 的唯一含义＝这一枪没写、盘上原样）；
//   写成之后的 index／剪枝失败＝只出声（⛔ 事后把成功说成失败——R272 那一族的反面）。
// 帽 KEEP_SNAPSHOTS 的主人在 `shared/rollbackFacts.ts`（两实现同一颗数；桌面 Rust 字面由
//   tauriMirror 同值钉，漂了当场红）。
// API 面：全走 `vscode.workspace.fs` 族（本仓落盘的唯一进路）；无 append ⇒ index 用 read＋concat
//   write 落（index.jsonl 量级＝每版一行文本；与桌面同款未封顶⛔ 本刀自裁新问题，另格在册）。
// getWorkspaceFolder 解析 root：拿不到工程根（无工作区）＝透传直写——逃生姿势与 ① 同形，⛔ 编造根。
// ============================================================================
import * as vscode from 'vscode';
import { KEEP_SNAPSHOTS, SNAP_DIR_SEGMENTS, SNAPSHOT_INDEX_NAME } from '../../shared/rollbackFacts';
import { SOURCE_READ_CAP_BYTES } from '../../shared/verilogDomain';
import { isCredentialPath, credentialSegmentOf } from './credentialGuard';   // RT-21②：凭据档判官（名单＝shared/credentialFiles.json 两壳同一张表）

const enc = new TextEncoder();

/** target 所属工程根（多根工作区按归属取；取不到＝null ⇒ 下面全透传）。 */
function rootFor(target: vscode.Uri): vscode.Uri | null {
  // 先按归属找（多根工作区正解）；不中退回首根——假盘桩的 getWorkspaceFolder 可能恒 undefined，
  // 这里若不兜底＝一切覆盖都走"透传"，网在测试眼里静默蒸发（R280 首跑 ENOENT 的根因）。
  const byOwner = vscode.workspace.getWorkspaceFolder ? vscode.workspace.getWorkspaceFolder(target) : undefined;
  return byOwner?.uri ?? (vscode.workspace.workspaceFolders?.[0]?.uri ?? null);
}

/** 工程根内的相对路径段（posix 小写比对，Windows 大小写不敏感＝既有口径）；根外＝null。 */
function relOf(root: vscode.Uri, target: vscode.Uri): string[] | null {
  const rp = root.path.replace(/\/+$/, '').toLowerCase();
  const tp = target.path.toLowerCase();
  if (!tp.startsWith(rp + '/')) return null;
  return target.path.slice(rp.length + 1).split('/').filter(Boolean);
}

/** 现有数字目录的 max+1（⇔桌面 next_seq）。目录不在＝1。 */
async function nextSeq(snapRoot: vscode.Uri): Promise<number> {
  let max = 0;
  try {
    for (const [name, kind] of await vscode.workspace.fs.readDirectory(snapRoot)) {
      if (kind === vscode.FileType.Directory) {
        const n = Number(name);
        if (Number.isInteger(n) && n > max) max = n;
      }
    }
  } catch { /* 还没有任何一版 */ }
  return max + 1;
}

/** 索引一行（键序⇔桌面 seq/at/rel/oldBytes/newBytes）。失败只出声。 */
async function recordIndex(snapRoot: vscode.Uri, line: Record<string, unknown>): Promise<void> {
  try {
    const f = vscode.Uri.joinPath(snapRoot, SNAPSHOT_INDEX_NAME);
    let buf = '';
    try { buf = new TextDecoder().decode(await vscode.workspace.fs.readFile(f)); } catch { /* 新档 */ }
    await vscode.workspace.fs.writeFile(f, enc.encode(buf + JSON.stringify(line) + '\n'));
  } catch (e) {
    console.error('[vv-snap] 快照索引写不进 index.jsonl（那一版文件本身在盘上）:', String(e));
  }
}

/** 帽：只留最近 KEEP_SNAPSHOTS 版。剪枝失败只出声（盘占用回收，⛔ 是那一枪的下落）。 */
async function prune(snapRoot: vscode.Uri): Promise<void> {
  try {
    const dirs: number[] = [];
    for (const [name, kind] of await vscode.workspace.fs.readDirectory(snapRoot)) {
      if (kind === vscode.FileType.Directory && Number.isInteger(Number(name))) dirs.push(Number(name));
    }
    dirs.sort((a, b) => a - b);
    while (dirs.length > KEEP_SNAPSHOTS) {
      const drop = dirs.shift() as number;
      await vscode.workspace.fs.delete(vscode.Uri.joinPath(snapRoot, String(drop)), { recursive: true, useTrash: false });
    }

    // R288：index.jsonl 同步随剪（⇔Rust prune 同构）——⛔ 留指向已删槽的幽灵行。dirs 此刻＝活窗（while 已 shift 掉最老）。
    const alive = new Set(dirs);
    try {
      const idxF = vscode.Uri.joinPath(snapRoot, SNAPSHOT_INDEX_NAME);
      const raw = new TextDecoder().decode(await vscode.workspace.fs.readFile(idxF));
      const lines = raw.split('\n').filter(Boolean);
      const kept = lines.filter((ln) => { const mm = ln.match(/"seq":(\d+)/); return !!mm && alive.has(Number(mm[1])); });
      if (kept.length !== lines.length) await vscode.workspace.fs.writeFile(idxF, enc.encode(kept.length ? kept.join('\n') + '\n' : ''));
    } catch { /* 没有索引档＝没得剪 */ }  } catch (e) {
    console.error('[vv-snap] 快照剪枝没跑成（盘上多留了几版，⛔ 谎报失败）:', String(e));
  }
}

/** R529/X4：删除留版收集的形状出口——fs.delete 的 approvalWhen 预检与 handler 留版本是
 *  同一发 executeTool 里的两遍全量读盘；两处经单槽备忘共享**同一次**收集（形状只有这颗主人，
 *  ⛔ 各写一套探针）。 */
export type DeleteCollect = { items: Array<{ segs: string[]; bytes: Uint8Array }>; degraded: string | null };

/** 删除留版的字节收集（快照不可用判定唯一主人——`snapshotBeforeDelete` 与 fs.delete 的
 *  approvalWhen 预检同吃，⛔ 各写一套探针）。目录＝递归逐文件；任一成员留不了版＝整颗降级
 *  （快照不完整＝回退网有洞，比不留更坏）。 */
export async function collectDeleteSnapshot(target: vscode.Uri, rel: string[]): Promise<DeleteCollect> {
  const items: Array<{ segs: string[]; bytes: Uint8Array }> = [];
  const walk = async (uri: vscode.Uri, segs: string[]): Promise<string | null> => {
    let st: { size: number; type?: number } | null = null;
    try { st = await vscode.workspace.fs.stat(uri); } catch { return '读不动（stat 失败——档可能刚被外部挪走）'; }
    // RT-21②：凭据档 ⛔ 留版（内容绝不进快照库〔.vv/snapshots＝工程内另一座明文库〕）——
    //  降级回（「该情形仍须确认」在案链）；文件/目录同判（段基名命中即拦——⛔ 静默不留）。
    const credSeg = credentialSegmentOf(segs.join('/'));
    if (credSeg) return `「${segs.join('/')}」是凭据档（段「${credSeg}」命中凭据名单）——回退网对它豁免（明文不落第二处库）；删除前请你自己确认`;
    if ((st as { type?: number }).type === 2) {   // Directory
      let entries: [string, number][];
      try { entries = await vscode.workspace.fs.readDirectory(uri); } catch { return '目录列不出（读不动）'; }
      for (const [name, ty] of entries) {
        if (ty === 1 || ty === 2) {   // File / Directory
          const d = await walk(vscode.Uri.joinPath(uri, name), [...segs, name]);
          if (d) return d;
        } else {
          // symlink 等非常规成员＝内容留不了版（顺链接爬出工程根也不许）＝整颗降级
          return `含非常规成员「${segs.concat(name).join('/')}」（符号链接等，内容留不了版）`;
        }
      }
      return null;
    }
    if (st!.size > SOURCE_READ_CAP_BYTES) return `「${segs.join('/')}」超过 2MB 帽（${st!.size}B）——读帽同值（一颗主人），快照不留它`;
    let bytes: Uint8Array;
    try { bytes = await vscode.workspace.fs.readFile(uri); } catch { return `「${segs.join('/')}」读不动（readFile 失败）`; }
    // 二进制探针：前 8KB 见 NUL＝不当文本读（readAnyText 同判据；快照网是文本账，二进制留它没意义）
    if (bytes.subarray(0, Math.min(8192, bytes.byteLength)).includes(0)) return `「${segs.join('/')}」是二进制（前 8KB 见 NUL）——快照网是文本账`;
    items.push({ segs, bytes });
    return null;
  };
  const degraded = await walk(target, rel);   // 从目标自己走起（文件＝一颗；目录＝递归）
  return { items, degraded };
}

/** 删除前留版（2026-11-04 用户拍板：工程内删除免弹窗的**前提**）——把目标读出来写进快照槽，
 *  调用方再删。语义与写前快照同族：无工作区／根外＝透传（那颗⛔ 是这颗工程的账）。
 *  交回 { seq, degraded }：seq＝槽号；degraded＝降级原因（快照留不全＝该情形仍须确认——
 *  二进制／超 2MB／读不动／目录里含留不了版的成员）。空目录＝建 seq 空槽＋index 一行 dir 标记
 *  （目录的存在本身也是状态）。index 行带 `op:"delete"`（与写前的覆盖行区分；读侧按 rel 取不受影响）。
 *  R529/X4：`precollected`＝调用方（fs.delete 的 approvalWhen）刚收集好的同一发——免弹路径里
 *  预检与留版本就毫秒级相邻，重读一遍盘＝双倍读＋读间漂移窗；键不中/直调＝缺省现收集回退。 */
export async function snapshotBeforeDelete(target: vscode.Uri, precollected?: DeleteCollect): Promise<{ seq: number | null; degraded: string | null }> {
  const root = rootFor(target);
  if (!root) return { seq: null, degraded: null };   // 无工作区＝透传（同写侧①）
  const rel = relOf(root, target);
  if (!rel) return { seq: null, degraded: null };    // 根外＝那颗⛔ 是这颗工程的账（同①）
  const { items, degraded } = precollected ?? await collectDeleteSnapshot(target, rel);
  if (degraded) return { seq: null, degraded };
  const snapRoot = vscode.Uri.joinPath(root, ...SNAP_DIR_SEGMENTS);
  const seq = await nextSeq(snapRoot);
  let cur = snapRoot;
  await vscode.workspace.fs.createDirectory(cur);
  cur = vscode.Uri.joinPath(cur, String(seq));
  await vscode.workspace.fs.createDirectory(cur);
  if (items.length === 0) {
    await recordIndex(snapRoot, { seq, at: Date.now(), rel: rel.join('/') + '/', dir: true, op: 'delete' });
  }
  for (const { segs, bytes } of items) {
    const slot = vscode.Uri.joinPath(snapRoot, String(seq), ...segs);
    let segCur = cur;
    for (const seg of segs.slice(0, -1)) { segCur = vscode.Uri.joinPath(segCur, seg); await vscode.workspace.fs.createDirectory(segCur); }
    await vscode.workspace.fs.writeFile(slot, bytes);
    await recordIndex(snapRoot, { seq, at: Date.now(), rel: segs.join('/'), oldBytes: bytes.byteLength, newBytes: 0, op: 'delete' });
  }
  await prune(snapRoot);
  return { seq, degraded: null };
}

/** 写前快照＋落盘。语义＝桌面 write_with_snapshot 同形（①②③＋只出声分工，文件头有账）。
 *  R284／#179 尾格：交回 `Some(seq)`＝这一枪真留了上一版；`null`＝透传三支之任一（回包 snapshot 键的主人）。 */
export async function writeWithSnapshotFs(target: vscode.Uri, bytes: Uint8Array): Promise<number | null> {
  const root = rootFor(target);
  if (!root) { await vscode.workspace.fs.writeFile(target, bytes); return null; }   // 无工作区＝透传
  const rel = relOf(root, target);
  if (!rel) { await vscode.workspace.fs.writeFile(target, bytes); return null; }    // ① 根外直写
  // RT-21②：凭据档 ⛔ 留版——盖写照成但旧文明文**不落第二处库**（.vv/snapshots 是工程内另一座
  //  明文库）；回退网对它豁免＝写入无回退，回包 snapshot:null（「没留版」的在案形状照实说）。
  //  ⛔ 先读后挡——连读进内存都不做是最干净的形（名单＝shared/credentialFiles.json 两壳同一张表）。
  if (isCredentialPath(rel.join('/'))) { await vscode.workspace.fs.writeFile(target, bytes); return null; }
  let old: Uint8Array | null = null;
  try { old = await vscode.workspace.fs.readFile(target); } catch { old = null; }
  if (old === null) { await vscode.workspace.fs.writeFile(target, bytes); return null; }   // ② 新建档
  const snapRoot = vscode.Uri.joinPath(root, ...SNAP_DIR_SEGMENTS);
  const seq = await nextSeq(snapRoot);
  const slot = vscode.Uri.joinPath(snapRoot, String(seq), ...rel);
  // 槽位父链（workspace.fs.createDirectory 递归形，逐层照打＝桩也认）
  let cur = snapRoot;
  await vscode.workspace.fs.createDirectory(cur);
  cur = vscode.Uri.joinPath(cur, String(seq));
  await vscode.workspace.fs.createDirectory(cur);
  for (const seg of rel.slice(0, -1)) { cur = vscode.Uri.joinPath(cur, seg); await vscode.workspace.fs.createDirectory(cur); }
  // ③ 快照写不成＝整颗拒写（这一枪⛔ 碰正文）
  await vscode.workspace.fs.writeFile(slot, old);
  await vscode.workspace.fs.writeFile(target, bytes);
  await recordIndex(snapRoot, { seq, at: Date.now(), rel: rel.join('/'), oldBytes: old.byteLength, newBytes: bytes.byteLength });
  await prune(snapRoot);
  return seq;
}
