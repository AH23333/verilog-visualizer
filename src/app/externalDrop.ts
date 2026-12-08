/**
 * UI 拉齐批 B72：外部 OS 文件拖进窗口——两区分流（编辑器区＝拷进工程并打开；资源管理器区＝拷进目标目录）。
 *
 * 为什么独立一颗：两个落点区（UnifiedTree 节体／IdeShell editor-host）共用同一套「读 File → 判二进制 →
 * 分流落笔（非 .djs＝createFile／.djs＝writeTextFile——R448）→ 汇报」流程，⛔ 两处各抄一份。
 * 域界诚实：宿主编都是工程相对路径域（readSource/writeTextFile 的域界），工程外文件**没有**原地打开
 * 的桥——所以编辑器区的「打开」只能是「先拷进来再打开」（拷进＝分流落笔，同名＝当面拒进 failed 汇报，
 * ⛔ 静默顶掉）；这一点在汇报里说破，⛔ 装成原地打开。
 * 二进制诚实：读 File.text() 走 UTF-8 解码——含 NUL/U+FFFD＝当文本拷入会坏，跳过并点名（⛔ 静默写坏文件）。
 */
import { t } from '../i18n';
import { parentDir } from '../lib/vpath';

/** 判定按文本拷入会不会坏（NUL 或解码替换符＝非 UTF-8 文本的形状）。 */
export function isLikelyBinaryText(s: string): boolean {
  return s.includes('\0') || s.includes('�');
}

/** 资源管理器行 id → 拖入目标目录（''＝工程根；行外/注伪行/文件行的父目录由 vpath 主人算）。 */
export function dropDirOfRowId(id: string | null): string {
  if (!id) return '';
  if (id.startsWith('dir:u:')) return id.slice('dir:u:'.length);
  if (id.startsWith('u:')) return parentDir(id.slice(2));
  return '';
}

/** File 的最小面（测试假件与真 File 同吃一型）。 */
export interface OsFileLike { name: string; text(): Promise<string> }

export interface CopyOutcome { copied: { name: string; path: string }[]; skipped: string[]; failed: string[] }

/** childrenOf 探测面的最小形状（bridgeChildrenOf 回包够用——探测只取条目名与 truncated）。 */
export interface DropDirPeek { files: { name: string }[]; dirs: { name: string }[]; truncated: boolean }

/** 拖入落笔的两臂分工（R448／MAP #25）：非 .djs＝createFile（旧路不变）；.djs＝writeTextFile——
 *  写面白名单 R386 已撤，画布文档域这颗才进得来（createFile 的域拒指路 newDoc 是「建空画布」的主人，
 *  拖入拷贝 ⛔ 它的枪）。同名当面拒（⛔ 静默顶掉）：writeTextFile 写面是 create-or-overwrite
 *  （2026-11-05 方向 A，快照网兜回退），而拖入的用户语义是「拷进来」⛔「盖掉」——.djs 落笔前
 *  childrenOf 探同名（文件/目录都算，Windows 大小写不敏感同判）；truncated＝探测面不全＝照拒
 *  （探测不出缺席就不落笔）。拒单都由 copyOsFilesIntoProject 收进 failed 汇报，当面说。
 *  两区（资源管理器树／编辑器区）共用这一颗工厂——⛔ 各抄一份。 */
/** 同一目标路径的 .djs 落笔串行闸（65-1）：两次独立 drop 的 childrenOf 预检可能都读到“缺席”，
 *  随后双双 writeTextFile 互相覆盖。按规范化目标路径排队，后一颗在**前一颗落盘后**重探再写。 */
const dropPathQueues = new Map<string, Promise<unknown>>();
function serializedDropPath<T>(rel: string, run: () => Promise<T>): Promise<T> {
  const key = rel.replace(/\\/g, '/').replace(/\/+/g, '/').toLowerCase();
  const prev = dropPathQueues.get(key) ?? Promise.resolve();
  const next = prev.catch(() => { /* 前一颗失败不挡后一颗（逐颗独立语义） */ }).then(run);
  dropPathQueues.set(key, next);
  return next.finally(() => {
    if (dropPathQueues.get(key) === next) dropPathQueues.delete(key);
  });
}

export function makeDropWriter(
  createFile: (rel: string, content: string) => Promise<{ path: string }>,
  writeTextFile: (rel: string, content: string) => Promise<{ path: string }>,
  childrenOf: (dir: string) => Promise<DropDirPeek>,
): (rel: string, content: string) => Promise<{ path: string }> {
  return async (rel, content) => {
    const slash = rel.lastIndexOf('/');
    const name = rel.slice(slash + 1);
    if (!name.toLowerCase().endsWith('.djs')) return createFile(rel, content);
    return serializedDropPath(rel, async () => {
      const dir = slash < 0 ? '' : rel.slice(0, slash);
      const list = await childrenOf(dir);
      const lower = name.toLowerCase();
      const clash = [...list.files, ...list.dirs].some((e) => e.name.toLowerCase() === lower);
      if (clash) throw new Error(`${rel} 已在盘上——拖入 不会静默顶掉（要盖它请先打开它再存）`);
      if (list.truncated) throw new Error(`${rel} 的目标目录超清单帽——探测不出缺席，拒落笔（不会静默顶掉）`);
      return writeTextFile(rel, content);
    });
  };
}

/** 拷一批 OS 文件进工程某目录（createFile 注入＝桥可换假；逐颗独立——一颗坏不停其余）。
 *  名字带路径分隔符＝跳过（拖拽来的「相对路径」形态不是平名，⛔ 拿它拼工程路径）。 */
export async function copyOsFilesIntoProject(
  dir: string,
  files: OsFileLike[],
  createFile: (rel: string, content: string) => Promise<{ path: string }>,
): Promise<CopyOutcome> {
  const out: CopyOutcome = { copied: [], skipped: [], failed: [] };
  for (const f of files) {
    const name = f.name;
    if (!name || name.includes('/') || name.includes('\\')) { out.skipped.push(name || '?'); continue; }
    let text: string;
    try { text = await f.text(); } catch { out.failed.push(name); continue; }
    if (isLikelyBinaryText(text)) { out.skipped.push(name); continue; }
    try {
      const r = await createFile(dir ? `${dir}/${name}` : name, text);
      out.copied.push({ name, path: r.path });
    } catch { out.failed.push(name); }
  }
  return out;
}

/** 汇报那句（两区共用——⛔ 各拼一份）：拷进/跳过/失败三段照实说；一颗没动＝''。 */
export function copyOutcomeLine(o: CopyOutcome, dirLabel: string): string {
  const bits: string[] = [];
  if (o.copied.length > 0) bits.push(t('已拷进 {n} 个文件到 {dir}', { n: o.copied.length, dir: dirLabel }));
  if (o.skipped.length > 0) bits.push(t('跳过 {n} 个（二进制或名字不合法）：{names}', { n: o.skipped.length, names: o.skipped.slice(0, 3).join('、') }));
  if (o.failed.length > 0) bits.push(t('{n} 个没能拷入：{names}', { n: o.failed.length, names: o.failed.slice(0, 3).join('、') }));
  return bits.join('；');
}
