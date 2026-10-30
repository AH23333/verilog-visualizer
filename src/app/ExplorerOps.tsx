/**
 * R369／#202：explorer 文件操作组装器——侧栏层级树「explorer 右键那一半能力」的正主修复。
 * 右键菜单（新建/重命名/删除/复制路径）接 R368 宿主刚落的四颗 RPC（desktop.ts::
 * bridgeCreateFile／bridgeCreateFolder／bridgeRenamePath／bridgeDeletePath——⛔ 本文件只消费，
 * 桥面与 Rust 臂不归这刀管；调用点纪律＝desktop.ts 是前端唯一桥面，本文件是这四颗的唯一 UI 消费点）。
 * 分工：IdeShell 持树与触发信封（行右键坐标/节头动作钮），这里组装菜单与对话框、发枪、亮错误脸；
 * 宿主拒单（BAD_REQUEST/NOT_FOUND/TOO_LARGE…带 why 原文）＝节尾 transient 错误行 6s 自退
 * （DocApp flashNote 同形）；成功不需要横幅——树的刷新本身就是反馈（VS Code 同款下落）。
 * 复用（⛔ 重造）：对话框＝src/components 的 PromptDialog/ConfirmDialog（vscode 风格键鼠两全，
 * 重命名的主干预选、R241 的 data-vv-ok/cancel 稳定锚都白得）；菜单＝ContextMenu（fixed 定位吃
 * viewport 坐标，.ide-sidebar 没有 contain/transform ⇒ 不构成 fixed 包含块——侧栏里定位正确，
 * 本刀实读核实）。
 * R370／#202：重命名成功多一路回调 onSourceRenamed → IdeShell（已开的源码格/画布格随迁 retarget
 * ——收 H 刀「改名后已开格留死路径」的已知局限；本文件只递枪，retarget 与格内脏标记都在 IdeShell 那头）。
 */
import { useEffect, useRef, useState } from 'react';
import { t } from '../i18n';
import ContextMenu, { type ContextMenuItem } from '../components/ContextMenu';
import PromptDialog from '../components/PromptDialog';
import ConfirmDialog from '../components/ConfirmDialog';
import { bridgeCreateFile, bridgeCreateFolder, bridgeNewDoc, bridgeRenamePath, bridgeDeletePath } from '../lib/host/desktop';

/** 宿主拒单原文上屏（裁长度——侧栏⛔ 把布局撑破；IdeShell 的 why 同款 160）。 */
const why = (e: unknown) => String((e as Error)?.message || e).slice(0, 160);

/** 绝对路径拼接（复制路径用）：工程根本就带 Windows 反斜杠，rel 是宿主交的 `/` 形——统一折成 `\`。
 *  （桌面壳正本＝Windows；真有非 Windows 桌面版那天再按壳分流。） */
const absPath = (root: string, rel: string) => root.replace(/[\\/]+$/, '') + '\\' + rel.split('/').join('\\');

/** 写剪贴板：async Clipboard 先行；被拒/缺席（非安全上下文）＝execCommand 老路兜底；
 *  两路全败＝抛（调用方错误脸接——⛔ 静默装成功）。 */
async function copyText(s: string): Promise<void> {
  try { await navigator.clipboard.writeText(s); return; } catch { /* 落 execCommand 兜底 */ }
  const ta = document.createElement('textarea');
  ta.value = s;
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.select();
  const ok = (() => { try { return document.execCommand('copy'); } catch { return false; } })();
  ta.remove();
  if (!ok) throw new Error('execCommand("copy") 被拒');
}

/** 节点 id → 末段名（重命名预填＋确认框标题）。叶子 `src:sub/top.v`→`top.v`；文件夹
 *  `dir:src:sub/deep`→`deep`（第二个 `:` 之后才是路径——kind 段自己也带一个冒号）。 */
const nameOfId = (id: string) => {
  const path = id.startsWith('dir:') ? id.slice(id.indexOf(':', 4) + 1) : id.slice(4);
  return path.split('/').pop() || path;
};

/** 路径 → 末段名（删除确认框标题用——那边手里是根相对路径不是树 id）。 */
const nameOfPath = (rel: string) => rel.split('/').pop() || rel;

/** `dir:<kind>:<dirpath>` → dirpath（右键菜单的落点目录）。 */
const dirOfId = (id: string, kind: 'src' | 'doc') => id.slice(kind.length + 5);

/** 触发信封：IdeShell 持有（树行右键/节头动作钮往这里递一枪），本组件接住后组装菜单/对话框。 */
export interface ExplorerOpRequest {
  /** 哪一节（两节各挂一颗 ExplorerOps——非本节的枪此处不接）。 */
  kind: 'src' | 'doc';
  /** 树行 id；null＝节根动作（节头/空态动作钮）。id 契约见 explorerTree.ts：
   *  `src:<rel>`／`doc:<rel>`／`dir:<kind>:<dirpath>`。 */
  nodeId: string | null;
  /** direct＝跳过菜单直开输入框（节头动作钮——VS Code pane actions 行为）；缺席＝右键弹菜单。 */
  direct?: 'new-file' | 'new-folder';
  /** 右键的 viewport 坐标（ContextMenu 是 fixed 定位）。 */
  x?: number;
  y?: number;
}

/** 四族操作的对话框形态（同一时刻至多一张——互斥 state）。 */
type DialogState =
  | { mode: 'new-file' | 'new-doc' | 'new-folder'; dir: string | null }  // dir＝落点目录（null＝节根/工程根）
  | { mode: 'rename'; from: string; name: string }                       // from＝根相对现路径；name＝现名（末段，PromptDialog 预选主干用）
  | { mode: 'delete'; target: string; isDir: boolean; count: number };   // target＝根相对路径；count＝树里数出的文件颗数（目录用）

interface ExplorerOpsProps {
  kind: 'src' | 'doc';
  /** IdeShell 的触发信封（右键/节头钮）。 */
  req: ExplorerOpRequest | null;
  /** 枪已接住（IdeShell 清触发态——同一枪⛔ 接两次）。 */
  onRequestDone: () => void;
  /** 操作成功后的清单刷新主人（IdeShell.reload——两节共用一颗）。 */
  onChanged: () => void;
  /** 工程根（status 桥读数——复制路径拼绝对路径用；缺席＝错误脸说真话）。 */
  projectRoot: string | null;
  /** 该节此刻的平铺清单（目录删除确认框的颗数从这数——无预检往返；帽咬着＝「至少」口径）。 */
  rels: string[];
  /** 清单帽态（true＝颗数是下界，确认框说「至少」）。 */
  truncated: boolean;
  /** 台账随操作维护（IdeShell 持有展开 Set）：目录改名＝旧前缀折到新前缀（VS Code：改名的目录
   *  保持开着）；目录删除＝旧前缀整段摘除（连同子目录的台账）。只在**成功后**调。 */
  onDirChange?: (from: string, to: string | null) => void;
  /** R370：改名成功回调 IdeShell（收 H 刀已知局限）——已开的该路径源码格/画布格随迁 retarget
   *  （⛔ 留死路径：格里的路径还指着旧名，存盘/编译都打旧枪）。只在**成功后**调；IdeShell 那头
   *  做前缀折行（文件夹改名＝其下所有已开格随迁）。 */
  onSourceRenamed?: (from: string, to: string) => void;
}

export default function ExplorerOps({ kind, req, onRequestDone, onChanged, projectRoot, rels, truncated, onDirChange, onSourceRenamed }: ExplorerOpsProps) {
  /** 右键菜单（目标已定——坐标＋树行 id）。 */
  const [menu, setMenu] = useState<{ x: number; y: number; nodeId: string } | null>(null);
  const [dialog, setDialog] = useState<DialogState | null>(null);
  // 节尾 transient 错误脸（DocApp flashNote 同形：6s 自退＋重入重计时；卸载摘计时器）。
  const [opErr, setOpErr] = useState<string | null>(null);
  const errTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const flash = (s: string) => {
    if (errTimer.current) clearTimeout(errTimer.current);
    setOpErr(s);
    errTimer.current = setTimeout(() => setOpErr(null), 6000);
  };
  useEffect(() => () => { if (errTimer.current) clearTimeout(errTimer.current); }, []);

  /** 发枪：成＝先落台账再刷新清单（树自己变＝反馈，⛔ 成功横幅）；败＝宿主拒单原文进错误脸。 */
  const run = (p: Promise<unknown>, onOk?: () => void) => {
    p.then(() => { onOk?.(); onChanged(); }).catch((e) => flash(why(e)));
  };

  // 触发信封接枪：direct＝直开输入框（节头/空态动作钮）；否则摆菜单。接住即清（⛔ 同一枪接两次）。
  // 别节递来的枪也要把我这张还开着的菜单收掉（菜单只能有一张，否则叠罗汉）。
  useEffect(() => {
    if (!req || req.kind !== kind) { if (req) setMenu(null); return; }
    if (req.direct === 'new-file') setDialog({ mode: kind === 'src' ? 'new-file' : 'new-doc', dir: null });
    else if (req.direct === 'new-folder') setDialog({ mode: 'new-folder', dir: null });
    else if (req.nodeId) setMenu({ x: req.x ?? 8, y: req.y ?? 8, nodeId: req.nodeId });
    onRequestDone();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- effect [req]：onRequestDone 是父渲染期闭包，req 一变即重接
  }, [req]);

  /** 目录删除确认框的颗数（清单数出来——无预检往返；帽咬着＝下界，措辞走「至少」口径）。 */
  const countUnder = (dir: string) => {
    const p = dir + '/';
    return rels.filter((r) => r.startsWith(p) && r.length > p.length).length;
  };

  /** 右键菜单项（按节点种类分流——文件夹四项/叶子三项）。id＝R241 稳定锚（`data-vv-item` 渲染链
   *  由 ContextMenu.tsx 钉住），活闸/本刀⑨尺都按它认项，⛔ 按上屏文案认。 */
  const menuItems = (nodeId: string): ContextMenuItem[] => {
    if (nodeId.startsWith('dir:')) {
      const dir = dirOfId(nodeId, kind);
      const name = nameOfId(nodeId);
      return [
        // 文档节的「新建文件」走 bridgeNewDoc：那颗没有落点参数、恒落工程根（局限见 new-doc 的 commit 注）。
        { id: 'explorer-new-file', label: t('新建文件'), action: () => setDialog({ mode: kind === 'src' ? 'new-file' : 'new-doc', dir }) },
        { id: 'explorer-new-folder', label: t('新建文件夹'), action: () => setDialog({ mode: 'new-folder', dir }) },
        { label: '---' },
        { id: 'explorer-rename', label: t('重命名'), action: () => setDialog({ mode: 'rename', from: dir, name }) },
        { id: 'explorer-delete', label: t('删除'), danger: true, action: () => setDialog({ mode: 'delete', target: dir, isDir: true, count: countUnder(dir) }) },
      ];
    }
    // 叶子（源码/文档同构）：重命名/删除/复制路径。.djs 的绑定表随迁（renamePath 的 rebound/relinked）
    // 与清表（deletePath 的「绑定不孤儿」）由宿主管——菜单项 subtitle 不讲这层（任务契约），注释讲足即可。
    const rel = nodeId.slice(4);
    return [
      { id: 'explorer-rename', label: t('重命名'), action: () => setDialog({ mode: 'rename', from: rel, name: nameOfId(nodeId) }) },
      { id: 'explorer-delete', label: t('删除'), danger: true, action: () => setDialog({ mode: 'delete', target: rel, isDir: false, count: 1 }) },
      { id: 'explorer-copy-path', label: t('复制路径'), action: () => { void copyAbs(rel); } },
    ];
  };

  /** 复制绝对路径（工程根缺席/写剪贴板失败＝错误脸，⛔ 静默装成功）。 */
  const copyAbs = async (rel: string) => {
    if (!projectRoot) { flash(t('没能问到工程目录，复制不了绝对路径。')); return; }
    try { await copyText(absPath(projectRoot, rel)); }
    catch (e) { flash(t('没能写进剪贴板：') + why(e)); }
  };

  /** 输入框提交（新建/重命名）。⚠ 重命名只做**同目录**改名（to＝原目录＋新名）；跨目录移动
   *  ＝后续刀（宿主 renamePath 本就拒落点父目录缺席，误填路径由 why 原文说破）。 */
  const commit = (d: DialogState, v: string) => {
    if (d.mode === 'new-file' || d.mode === 'new-folder') {
      const rel = d.dir ? `${d.dir}/${v}` : v;
      run(d.mode === 'new-file' ? bridgeCreateFile(rel) : bridgeCreateFolder(rel));
    } else if (d.mode === 'new-doc') {
      // R369 局限：newDoc 没有落点参数（恒落工程根——Home 同款通道），夹内建文档＝后续刀。
      // 它还会推 open_doc（壳内此刻没人接＝无副作用）；建档后由用户在文档节点开。
      run(bridgeNewDoc(v));
    } else if (d.mode === 'rename') {
      const to = d.from.slice(0, d.from.length - d.name.length) + v;
      // R370：成功后两路回调——台账（目录展开态随迁）＋改名联动（已开的源码格/画布格 retarget，
      // ⛔ 留死路径）。都在 run 的成功路径上（宿主拒单＝两路都⛔ 走）。
      run(bridgeRenamePath(d.from, to), () => { onDirChange?.(d.from, to); onSourceRenamed?.(d.from, to); });
    }
  };

  /** 删除确认框的正文（四形各一句真话——⛔ 夸大可恢复性：快照档有、恢复入口没有）。 */
  const deleteMessage = (d: Extract<DialogState, { mode: 'delete' }>) => {
    if (!d.isDir) return t('删除前宿主会留一版快照档，但当前界面还没有恢复入口。');
    if (d.count === 0) return t('这是个空文件夹——整夹删除，没有可留档的内容。');
    return truncated
      ? t('文件夹会连里面的至少 {n} 颗文件一起删掉（清单帽咬着，数不全）。删除前宿主会留一版快照档，但当前界面还没有恢复入口。', { n: d.count })
      : t('文件夹会连里面的 {n} 颗文件一起删掉。删除前宿主会留一版快照档，但当前界面还没有恢复入口。', { n: d.count });
  };

  return (
    <>
      {/* 节尾 transient 错误行（宿主拒单原文——6s 自退；住量高的 .ide-sec-body 之外，
          .ide-sec-truncated 同一条纪律：⛔ 进树体测量盒）。 */}
      {opErr && <p className="ide-op-error" data-workbench-op-error>{t('操作没能做成：')}{opErr}</p>}
      {menu && (
        <ContextMenu x={menu.x} y={menu.y} menuId="explorer-ops" items={menuItems(menu.nodeId)} onClose={() => setMenu(null)} />
      )}
      {dialog && dialog.mode !== 'delete' && (
        <PromptDialog
          // key 按形态+落点：连开两张同形对话框时强制重挂（PromptDialog 的 defaultValue/预选只在挂载读）。
          key={`${dialog.mode}:${'dir' in dialog ? dialog.dir : dialog.from}`}
          title={dialog.mode === 'rename' ? t('重命名') : dialog.mode === 'new-folder' ? t('新建文件夹') : t('新建文件')}
          // 缺省名：源码 new_file.v（宿主写面射程 v/sv/vh/svh/md/txt——用户敲别的后缀＝宿主拒单原文
          // 进错误脸，⛔ 前端自设白名单第二权威）；文档 newDoc 补 .djs；夹 new_folder。
          defaultValue={dialog.mode === 'rename' ? dialog.name : dialog.mode === 'new-folder' ? 'new_folder' : dialog.mode === 'new-doc' ? 'circuit' : 'new_file.v'}
          confirmLabel={t('确定')}
          onAccept={(v) => { commit(dialog, v); setDialog(null); }}
          onCancel={() => setDialog(null)}
        />
      )}
      {dialog?.mode === 'delete' && (
        <ConfirmDialog
          danger
          title={t('永久删除 {name}？', { name: nameOfPath(dialog.target) })}
          message={deleteMessage(dialog)}
          detail={dialog.target}
          confirmLabel={t('删除')}
          // 回包里的 removed 数量事后不必展示（任务契约）——树的刷新就是反馈。
          onAccept={() => { run(bridgeDeletePath(dialog.target), () => { if (dialog.isDir) onDirChange?.(dialog.target, null); }); setDialog(null); }}
          onCancel={() => setDialog(null)}
        />
      )}
    </>
  );
}
