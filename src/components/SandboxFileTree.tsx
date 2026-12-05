// 沙盒文件树 —— **视觉与交互对齐编译模式 Sidebar.tsx**（R40）。
//
// R40 之前的差异（用户报告「侧边栏文件系统与编译模式不同」）：
//  - 图标：文本 ▸ / 纯文字 → 换 lucide（ChevronRight/Down、Folder/FolderOpen、FileText、Pencil）
//  - 选中样式：整行 accent 实心底 → 对齐 Sidebar 的 accent-muted 底 + 2px 左侧高亮条
//  - 悬停：没有 hover 反馈 → 补 surface-hover 背景 + 文字提亮
//  - 重命名：只能右键菜单 → 补 hover 出现的铅笔按钮（与 Sidebar 一致）
//  - 拖拽：只能拖文件、不能拖文件夹，且落点无视觉强调 → 补文件夹拖拽 +
//    accent-muted 落点高亮 + 根目录 2px 虚线投放区
//  - 缩进/行高/字号：与 Sidebar 统一（5px 10px、depth*14、--fs-md）
//
// 纯展示组件：数据与动作全部由 SandboxCanvas 注入。
import { useState, useRef } from 'react';
import { t } from '../i18n';   // i18n：中文原文即键（I18N_DESIGN §二）
import { ChevronRight, ChevronDown, Folder, FolderOpen, FileText, Pencil, Check } from 'lucide-react';
import type { SandboxFile } from '../store/sandboxStore';
import { baseName } from '../store/sandboxStore';
import { imeComposing } from '../app/keyboardGuards';

export type TreeNode =
  | { type: 'file'; id: string }
  | { type: 'folder'; path: string }
  | { type: 'root' };

export interface RenameTarget { kind: 'file' | 'folder'; key: string }
export interface CreateTarget { kind: 'file' | 'folder'; folder: string }

interface Props {
  files: SandboxFile[];
  folders: string[];
  activeId: string | null;
  selectedIds: Set<string>;
  onOpen: (f: SandboxFile) => void;
  onSelectToggle: (id: string, e: React.MouseEvent) => void;
  onFileContextMenu: (e: React.MouseEvent, f: SandboxFile) => void;
  onFolderContextMenu: (e: React.MouseEvent, path: string) => void;
  onRootContextMenu: (e: React.MouseEvent) => void;
  onMoveFiles: (ids: string[], folder: string) => void;
  onMoveFolder: (path: string, newPath: string) => void;
  // R101：右键菜单的「重命名」改为**弹窗**（SandboxCanvas 里走 PromptDialog，与编译模式一致）；
  // 这里只保留 hover 铅笔触发的**行内**重命名（编译模式 Sidebar 同样有这颗铅笔）。
  onRenameCommit: (t: RenameTarget, name: string) => void;
}

const DRAG_MIME = 'application/x-sandbox-fs';

interface FolderNode { name: string; path: string; children: Map<string, FolderNode>; files: SandboxFile[] }

/** 由文件 + 文件夹路径构建嵌套结构（与 Sidebar.buildFolderTree 同语义） */
// 审查 C6：导出＝让 perf 探针（tests/unit/sandboxPerf.test.ts）量真身，⛔ 抄件漂移。
export function buildFolderTree(files: SandboxFile[], folders: string[]): FolderNode {
  const root: FolderNode = { name: '', path: '', children: new Map(), files: [] };
  for (const folderPath of folders) {
    const parts = folderPath.split('/');
    let cur = root;
    parts.forEach((part, i) => {
      if (!cur.children.has(part)) {
        cur.children.set(part, { name: part, path: parts.slice(0, i + 1).join('/'), children: new Map(), files: [] });
      }
      cur = cur.children.get(part)!;
    });
  }
  for (const file of files) {
    const parts = file.name.split('/');
    if (parts.length === 1) { root.files.push(file); continue; }
    let cur = root;
    for (let i = 0; i < parts.length - 1; i++) {
      const part = parts[i];
      if (!cur.children.has(part)) {
        cur.children.set(part, { name: part, path: parts.slice(0, i + 1).join('/'), children: new Map(), files: [] });
      }
      cur = cur.children.get(part)!;
    }
    cur.files.push(file);
  }
  return root;
}

/** 文件夹下所有后代文件 id（用于「全选打勾」） */
function folderFileIds(node: FolderNode, out: string[] = []): string[] {
  for (const f of node.files) out.push(f.id);
  for (const c of node.children.values()) folderFileIds(c, out);
  return out;
}

const rowBase: React.CSSProperties = {
  display: 'flex', alignItems: 'center', gap: 6,
  padding: '5px 10px', margin: '0 4px', borderRadius: 6,
  cursor: 'pointer', userSelect: 'none',
  transition: 'background 0.12s, color 0.12s',
  fontSize: 'var(--fs-md)',
};

export default function SandboxFileTree({
  files, folders, activeId, selectedIds,
  onOpen, onSelectToggle, onFileContextMenu, onFolderContextMenu, onRootContextMenu,
  onMoveFiles, onMoveFolder, onRenameCommit,
}: Props) {
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [dragOverFolder, setDragOverFolder] = useState<string | null>(null);
  const [dragOverRoot, setDragOverRoot] = useState(false);
  // 审查 N1：被拖文件夹路径的拖拽期共享态——dragover 事件读不到 getData（HTML5 安全限制，
  // 只有 drop 能读），非法落点（拖到自己/自己后代）的 hover 判据只能从这里取。dragstart 写、
  // onDragEnd 清。⛔ 判不了＝旧码对任何文件夹行都给 dropEffect='move'＋虚线高亮＝可落假脸，
  // 落下去 moveFolder 守卫静默 no-op 而 Sidebar 照旧报「已移动」。
  const draggingFolderRef = useRef<string | null>(null);
  // 本地重命名输入（hover 铅笔按钮进入）
  const [localRename, setLocalRename] = useState<{ key: string; value: string } | null>(null);
  // R667vm：行内改名的收尾分三路——Enter 提交／失焦提交／Esc 取消。旧形 Esc 也 setLocalRename(null)，
  // 输入框卸载触发的 blur 仍会照常提交；且输入框一走焦点掉回 body。skipBlurCommitRef 吃掉收尾那一次
  // blur，Esc 后按 target 找回行主按钮还焦。
  const skipBlurCommitRef = useRef(false);
  const beginLocalRename = (key: string, value: string): void => {
    skipBlurCommitRef.current = false;
    setLocalRename({ key, value });
  };
  const focusRowAfterRename = (target: RenameTarget, fallbackKey?: string): void => {
    const attr = target.kind === 'file' ? 'data-sbfile-id' : 'data-sbfolder';
    const cls = target.kind === 'file' ? '.sb-file-main' : '.sb-folder-main';
    queueMicrotask(() => {
      const primary = document.querySelector<HTMLElement>(`[${attr}="${CSS.escape(target.key)}"] ${cls}`);
      const fallback = fallbackKey
        ? document.querySelector<HTMLElement>(`[${attr}="${CSS.escape(fallbackKey)}"] ${cls}`)
        : null;
      (primary ?? fallback)?.focus();
    });
  };
  const cancelLocalRename = (target: RenameTarget): void => {
    skipBlurCommitRef.current = true;
    setLocalRename(null);
    focusRowAfterRename(target);
  };
  const commitLocalRename = (target: RenameTarget, value: string): void => {
    skipBlurCommitRef.current = true;
    onRenameCommit(target, value);
    // R667wc：Enter 提交同样卸载输入框——按新名找回行主按钮；改名失败（重名/非法）落回旧行。
    const newKey = target.kind === 'folder'
      ? (target.key.includes('/') ? target.key.slice(0, target.key.lastIndexOf('/') + 1) : '') + value.trim()
      : target.key;
    focusRowAfterRename({ ...target, key: newKey }, target.key);
    setLocalRename(null);
  };
  const blurLocalRename = (target: RenameTarget, value: string): void => {
    if (skipBlurCommitRef.current) { skipBlurCommitRef.current = false; return; }
    onRenameCommit(target, value);
    setLocalRename(null);
  };

  const root = buildFolderTree(files, folders);

  const toggleFolder = (path: string) => setCollapsed((prev) => {
    const next = new Set(prev);
    next.has(path) ? next.delete(path) : next.add(path);
    return next;
  });

  const onDragStart = (e: React.DragEvent, ids: string[], type: 'files' | 'folder', path?: string) => {
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData(DRAG_MIME, JSON.stringify({ type, ids, path }));
    e.dataTransfer.setData('text/plain', '');
    draggingFolderRef.current = type === 'folder' ? (path ?? null) : null;
  };

  const readDrop = (e: React.DragEvent) => {
    try {
      const raw = e.dataTransfer.getData(DRAG_MIME);
      if (!raw) return null;
      const d = JSON.parse(raw);
      if (d?.type === 'files' && Array.isArray(d.ids) && d.ids.length) return d;
      if (d?.type === 'folder' && d.path) return d;
      return null;
    } catch { return null; }
  };

  const applyDrop = (d: any, targetFolder: string) => {
    if (!d) return;
    if (d.type === 'files') onMoveFiles(d.ids, targetFolder);
    // 审查 N1 双保险：拖到自己/自己后代⛔ 落（hover 层已挡，这道挡合成事件/边界漏网）。
    else if (d.type === 'folder' && d.path !== targetFolder && !targetFolder.startsWith(d.path + '/')) {
      const name = d.path.split('/').pop() || d.path;
      onMoveFolder(d.path, targetFolder ? `${targetFolder}/${name}` : name);
    }
  };

  const folderDragProps = (path: string) => ({
    onDragOver: (e: React.DragEvent) => {
      if (!e.dataTransfer.types.includes(DRAG_MIME)) return;
      // 审查 N1：拖到自己/自己后代＝非法落点——⛔ preventDefault（浏览器不发 drop＝not-allowed
      // 光标白拿）、⛔ 高亮（可落假脸）。
      const dragging = draggingFolderRef.current;
      if (dragging && (path === dragging || path.startsWith(dragging + '/'))) return;
      e.preventDefault(); e.stopPropagation();
      e.dataTransfer.dropEffect = 'move';
      setDragOverRoot(false);   // G16：落点是文件夹＝根虚线让位（同屏双亮的反面；stopPropagation 挡住根的重置位）
      setDragOverFolder(path);
    },
    onDragLeave: () => setDragOverFolder((c) => (c === path ? null : c)),
    onDrop: (e: React.DragEvent) => {
      e.preventDefault(); e.stopPropagation();
      setDragOverFolder(null);
      applyDrop(readDrop(e), path);
    },
  });

  const onDragEnd = () => { setDragOverFolder(null); setDragOverRoot(false); draggingFolderRef.current = null; };

  const inputStyle: React.CSSProperties = {
    flex: 1, minWidth: 0, background: 'var(--input-bg)', color: 'var(--text)',
    border: '1px solid var(--accent)', borderRadius: 2, height: 24, boxSizing: 'border-box', padding: '1px 4px', fontSize: 'var(--fs-md)',
  };

  const fileRow = (f: SandboxFile, depth: number) => {
    const selected = selectedIds.has(f.id);
    const isActive = activeId === f.id;
    const isRenaming = localRename?.key === f.id;
    return (
      <div key={f.id} data-sbfile={f.name} data-sbfile-id={f.id} draggable={!isRenaming}
        onDragStart={(e) => onDragStart(e, selectedIds.has(f.id) ? Array.from(selectedIds) : [f.id], 'files')}
        onDragEnd={onDragEnd}
        onContextMenu={(e) => { e.stopPropagation(); onFileContextMenu(e, f); }}
        className="sb-file-row"
        style={{
          ...rowBase,
          paddingLeft: 6 + depth * 14,
          background: isActive ? 'var(--accent-muted)' : selected ? 'var(--surface-hover)' : 'transparent',
          borderLeft: isActive ? '2px solid var(--accent)' : '2px solid transparent',
          color: isActive ? 'var(--text)' : 'var(--text-secondary)',
        }}>
        {isRenaming ? (
          <>
            <div style={{ width: 5, height: 5, borderRadius: '50%', flexShrink: 0,
              background: isActive ? 'var(--accent)' : 'var(--text-muted)' }} />
            <span style={{ flexShrink: 0, display: 'inline-flex', color: 'var(--text-muted)' }}><FileText aria-hidden="true" size={14} /></span>
            <input
              autoFocus
              aria-label={t('重命名「{name}」', { name: f.name })}
              // R521（G5）：行内改名只收**叶子名**——铅笔塞 baseName（旧形塞 f.name 全路径：
              // 子文件夹里的档一开铅笔就是整条 `sub/a.v`，blur 未改提交＝全路径当叶子名、
              // handleFileRenameCommit 按 dirOf 再嵌一层 `sub/sub/a.v`）。isRenaming 成立
              // ⇒ localRename 必在且 key 相符（旧形的 else 兜底是死枝）。
              defaultValue={localRename!.value}
              onFocus={(e) => e.currentTarget.select()}
              onClick={(e) => e.stopPropagation()}
              onKeyDown={(e) => {
                if (imeComposing(e.nativeEvent)) return;
                if (e.key === 'Enter') { e.preventDefault(); commitLocalRename({ kind: 'file', key: f.id }, (e.target as HTMLInputElement).value); }
                if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); cancelLocalRename({ kind: 'file', key: f.id }); }
              }}
              onBlur={(e) => blurLocalRename({ kind: 'file', key: f.id }, e.currentTarget.value)}
              style={inputStyle} />
          </>
        ) : (
          <button type="button" className="sb-file-main"
            aria-label={selected ? t('打开文件「{name}」（已选中）', { name: f.name }) : t('打开文件「{name}」', { name: f.name })}
            aria-current={isActive ? 'true' : undefined}
            onKeyDown={(e) => {
              if (e.key === 'F2') { e.preventDefault(); beginLocalRename(f.id, baseName(f.name)); return; }
            }}
            onClick={(e) => { if (e.ctrlKey || e.metaKey) onSelectToggle(f.id, e); else onOpen(f); }}>
            {/* 状态圆点：与编译模式行节奏一致（激活＝accent，其余＝muted） */}
            <div style={{ width: 5, height: 5, borderRadius: '50%', flexShrink: 0,
              background: isActive ? 'var(--accent)' : 'var(--text-muted)' }} />
            <span style={{ flexShrink: 0, display: 'inline-flex', color: 'var(--text-muted)' }}><FileText aria-hidden="true" size={14} /></span>
            <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', textAlign: 'left' }} title={f.name}>
              {baseName(f.name)}
            </span>
          </button>
        )}
        {!isRenaming && (
          <button type="button"
            onClick={(e) => { e.stopPropagation(); beginLocalRename(f.id, baseName(f.name)); }}
            title={t('重命名')}
            aria-label={t('重命名「{name}」', { name: f.name })}
            className="sb-rename-btn"
            style={{ width: 24, height: 24, justifyContent: 'center', background: 'transparent', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', padding: 0, opacity: 0.5, flexShrink: 0, display: 'inline-flex' }}>
            <Pencil aria-hidden="true" size={12} />
          </button>
        )}
      </div>
    );
  };

  const folderRows = (node: FolderNode, depth: number): React.ReactNode[] => {
    const out: React.ReactNode[] = [];
    for (const child of node.children.values()) {
      const isCollapsed = collapsed.has(child.path);
      const isRenaming = localRename?.key === child.path;
      const dragOverThis = dragOverFolder === child.path;
      const childGroupId = `sb-children-${encodeURIComponent(child.path)}`;
      const allSelected = (() => { const ids = folderFileIds(child); return ids.length > 0 && ids.every((id) => selectedIds.has(id)); })();
      out.push(
        <div key={child.path}>
          <div
            data-sbfolder={child.path}
            draggable={!isRenaming}
            onDragStart={(e) => onDragStart(e, [], 'folder', child.path)}
            onDragEnd={onDragEnd}
            onContextMenu={(e) => { e.preventDefault(); e.stopPropagation(); onFolderContextMenu(e, child.path); }}
            {...folderDragProps(child.path)}
            title={child.path}
            style={{
              ...rowBase,
              paddingLeft: 6 + depth * 14,
              color: 'var(--text-secondary)',
              background: dragOverThis ? 'var(--accent-muted)' : 'transparent',
              outline: dragOverThis ? '1px dashed var(--accent)' : 'none',
              outlineOffset: -1,
            }}>
            {isRenaming ? (
              <>
                <span style={{ width: 14, marginRight: 4, display: 'inline-flex', alignItems: 'center', flexShrink: 0 }}>
                  {isCollapsed ? <ChevronRight aria-hidden="true" size={13} /> : <ChevronDown aria-hidden="true" size={13} />}
                </span>
                <span style={{ marginRight: 4, display: 'inline-flex', alignItems: 'center', color: 'var(--text-muted)', flexShrink: 0 }}>
                  {isCollapsed ? <Folder aria-hidden="true" size={14} /> : <FolderOpen aria-hidden="true" size={14} />}
                </span>
                <input
                  autoFocus
                  aria-label={t('重命名「{name}」', { name: child.name })}
                  defaultValue={localRename?.key === child.path ? localRename.value : child.name}
                  onFocus={(e) => e.currentTarget.select()}
                  onClick={(e) => e.stopPropagation()}
                  onKeyDown={(e) => {
                    if (imeComposing(e.nativeEvent)) return;
                    if (e.key === 'Enter') { e.preventDefault(); commitLocalRename({ kind: 'folder', key: child.path }, (e.target as HTMLInputElement).value); }
                    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); cancelLocalRename({ kind: 'folder', key: child.path }); }
                  }}
                  onBlur={(e) => blurLocalRename({ kind: 'folder', key: child.path }, e.currentTarget.value)}
                  style={inputStyle} />
                {allSelected && <span style={{ color: 'var(--accent)', display: 'inline-flex', flexShrink: 0 }}><Check aria-hidden="true" size={12} /></span>}
              </>
            ) : (
              <button type="button" className="sb-folder-main"
                aria-expanded={!isCollapsed}
                aria-controls={isCollapsed ? undefined : childGroupId}
                aria-label={isCollapsed ? t('展开文件夹「{name}」', { name: child.name }) : t('收起文件夹「{name}」', { name: child.name })}
                onKeyDown={(e) => {
                  if (e.key === 'F2') { e.preventDefault(); if (!isRenaming) beginLocalRename(child.path, child.name); return; }
                  if (e.key === 'ArrowRight' && isCollapsed) { e.preventDefault(); toggleFolder(child.path); return; }
                  if (e.key === 'ArrowLeft' && !isCollapsed) { e.preventDefault(); toggleFolder(child.path); return; }
                }}
                onClick={() => toggleFolder(child.path)}>
                <span style={{ width: 14, marginRight: 4, display: 'inline-flex', alignItems: 'center', flexShrink: 0 }}>
                  {isCollapsed ? <ChevronRight aria-hidden="true" size={13} /> : <ChevronDown aria-hidden="true" size={13} />}
                </span>
                <span style={{ marginRight: 4, display: 'inline-flex', alignItems: 'center', color: 'var(--text-muted)', flexShrink: 0 }}>
                  {isCollapsed ? <Folder aria-hidden="true" size={14} /> : <FolderOpen aria-hidden="true" size={14} />}
                </span>
                <span title={child.name} style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', textAlign: 'left' }}>{child.name}</span>
                {allSelected && <span style={{ color: 'var(--accent)', display: 'inline-flex', flexShrink: 0 }}><Check aria-hidden="true" size={12} /></span>}
              </button>
            )}
          </div>
          {!isCollapsed && (
            <div role="group" id={childGroupId}>
              {folderRows(child, depth + 1)}
              {child.files.slice().sort((a, b) => a.name.localeCompare(b.name)).map((f) => fileRow(f, depth + 1))}
            </div>
          )}
        </div>
      );
    }
    return out;
  };

  const rootFiles = root.files.slice().sort((a, b) => a.name.localeCompare(b.name));
  const isEmpty = files.length === 0 && folders.length === 0;

  return (
    <div data-sandbox-filetree role="group" aria-label={t('文件')}
      onKeyDown={(e) => {
        // R667wr：文件树 ↓/↑/Home/End 在可见行间走焦点；改名输入框内的方向键不动。
        if ((e.target as HTMLElement | null)?.closest?.('input, textarea, [contenteditable="true"]')) return;
        if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp' && e.key !== 'Home' && e.key !== 'End') return;
        const rows = Array.from(e.currentTarget.querySelectorAll<HTMLElement>('button.sb-file-main, button.sb-folder-main'));
        const cur = rows.indexOf((e.target as HTMLElement | null)?.closest?.('button') as HTMLElement);
        if (cur < 0) return;
        e.preventDefault();
        e.stopPropagation();
        if (e.key === 'Home') { rows[0]?.focus(); return; }
        if (e.key === 'End') { rows[rows.length - 1]?.focus(); return; }
        const next = e.key === 'ArrowDown' ? Math.min(rows.length - 1, cur + 1) : Math.max(0, cur - 1);
        rows[next]?.focus();
      }}
      onContextMenu={(e) => { e.preventDefault(); onRootContextMenu(e); }}
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes(DRAG_MIME)) return;
        e.preventDefault(); e.dataTransfer.dropEffect = 'move';
        // G16（22 号档）：dragover 只置位（幂等）——旧 dragDepth 按 dragover 连发 ++／dragleave
        // 跨边界 --，悬停文件行几秒计数就漂到几十，移进文件夹行恒 >0＝根虚线与文件夹高亮
        // 同屏常亮直到 drop。清位归 dragleave（离根）／drop／dragend 三口。
        setDragOverRoot(true);
      }}
      onDragLeave={(e) => {
        // 只有「真离开根容器」才清（target===currentTarget；子行间挪动的 dragleave 是冒泡噪声）。
        if (e.target === e.currentTarget) { setDragOverRoot(false); setDragOverFolder(null); }
      }}
      onDrop={(e) => {
        e.preventDefault(); setDragOverRoot(false); setDragOverFolder(null);
        applyDrop(readDrop(e), '');
      }}
      style={{
        flex: 1, overflow: 'auto', padding: '4px 0',
        background: dragOverRoot ? 'var(--accent-muted)' : 'transparent',
        outline: dragOverRoot ? '2px dashed var(--accent)' : 'none',
        outlineOffset: -2,
        transition: 'background 0.12s',
      }}>
      {folderRows(root, 0)}
      {rootFiles.map((f) => fileRow(f, 0))}
      {isEmpty && (
        <div data-sidebar-empty role="status" style={{ padding: 16, fontSize: 'var(--fs-md)', color: 'var(--text-muted)', textAlign: 'center' }}>
          {t('暂无文件（右键空白处新建）')}
        </div>
      )}
      <div style={{ minHeight: 48 }} />
    </div>
  );
}
