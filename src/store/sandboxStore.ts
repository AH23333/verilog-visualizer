// AI生成
// Sandbox file system — independent from .v verilog files.
// Each .djs file stores a digitaljs circuit graph as JSON.

import { parentDir } from '../lib/vpath';

export interface SandboxFile {
  id: string;
  name: string;
  graphJson: string;  // serialized joint graph（普通画布文件用）
  updatedAt: number;
  /**
   * R37 门定义文件系统（迁移编译模式文件系统语义）：
   *  - kind 缺省 = 'circuit'（普通 .djs 画布文件）；
   *  - kind='gate' = 旧版门定义文件（编译格式 circuitJson，只读），R39 起
   *    迁移为可编辑的 role='part' .djs，此字段仅作兼容读取。
   */
  kind?: 'gate';
  circuitJson?: string;
  /**
   * R39 部件语义（对齐编译模式「每个模块一个文件、实例按模块名绑定」）：
   *  - 缺省/'circuit' = 普通可编辑电路文件；
   *  - 'part' = **可编辑部件文件**（.djs，画布格式）—— 复制到沙盒的子部件、
   *    「保存为自定义门」产出的自定义部件都落成这种：既是独立可编辑画布，
   *    又可被同文件夹（优先）/全局的实例按「文件名（去扩展名）」绑定引用。
   */
  role?: 'circuit' | 'part';
  /**
   * R100 文件级部件绑定（对齐编译模式 file.moduleBindings 语义）：
   * 绑定名（celltype）→ 部件文件 id。解析时**优先于**文件夹作用域打分
   * （gateSystem.setActivePartBindings / resolvePartRef），「绑定...」对话框维护。
   */
  partBindings?: Record<string, string>;
}

// 一个「部件」（自定义门 / 编译子模块）。R39 起部件真身是可编辑的 role='part'
// .djs 画布文件；folder 记录它所在的沙盒文件夹（绑定解析的优先作用域）。
export interface CustomGate {
  id: string;
  name: string;   // 绑定名（= 文件名去扩展名）
  folder: string; // 所在文件夹路径（'' = 根目录）
}

const SANDBOX_KEY = 'verilog-viz-sandbox-files';
const SANDBOX_ACTIVE = 'verilog-viz-sandbox-active';
const SANDBOX_FOLDERS = 'verilog-viz-sandbox-folders';
const GATES_KEY = 'verilog-viz-sandbox-gates'; // 旧版门存档（迁移源，R37 起只读）
export const GATES_LEGACY_KEY = GATES_KEY;

/**
 * 读穿缓存（卷三十一 性能：账本 B3「每次操作全量 JSON.parse 整库」的收口）。
 * 旧实现每个 list/get/save/rename 都 JSON.parse 整库 + stringify 整库，
 * palette 每次渲染、每次 commit 都是 O(全库) 的解析风暴。
 * 现在：loadAll 命中缓存直接返回引用；saveAll 写穿透。
 * ⚠ 调用方约定不变：拿到的对象**可以就地改**（renameFolder/removeFolder 就是这么写的），
 *   改完必须调 saveAll 落盘——这与缓存前的语义一致（以前就地改的对象随 loadAll 丢弃、
 *   靠 saveAll 全量序列化带走；现在同一份引用即缓存，行为只会更一致）。
 * 附带修一个正确性小坑：以前 setItem 配额失败后，下一次 loadAll 从 localStorage
 * 读回**旧值**，UI 状态无声回滚；现在内存为准 + `vv-storage-error` 广播照旧提示。
 * ⚠⚠ 新鲜度哨兵（r37 [7] 终验红坐实的教训）：**同窗口直写 localStorage 不发 storage 事件**，
 *   老测试夹具（r37 等）就是直写清理不 reload——纯缓存会让被外部删掉的条目经下一次
 *   saveAll「僵尸复活」。因此每次读先 getItem 比对**原始串长度**：不一致即重解析。
 *   getItem 是廉价字符串读，贵的 JSON.parse 只在真变化时发生——热路径仍然收敛。
 */
let filesCache: Record<string, SandboxFile> | null = null;
let filesCacheLen = -1;
let foldersCache: string[] | null = null;
let foldersCacheLen = -1;

function loadAll(): Record<string, SandboxFile> {
  let raw: string | null;
  try { raw = localStorage.getItem(SANDBOX_KEY); } catch { raw = null; }
  const len = raw == null ? -1 : raw.length;
  if (filesCache && len === filesCacheLen) return filesCache;
  let parsed: Record<string, SandboxFile>;
  try {
    parsed = raw ? JSON.parse(raw) : {};
  } catch { parsed = {}; }
  filesCache = parsed;
  filesCacheLen = len;
  return parsed;
}

/**
 * 安全写 localStorage（A4 修复）：配额超限/被清时 setItem 会抛 QuotaExceededError，
 * 早前裸调用会打断 handleSave/handleOpen 链路（用户表现「保存没反应 / 切过去又弹回 / 丢编辑」）。
 * 这里吞错但**广播** `vv-storage-error`，由 UI（SandboxCanvas）弹 toast 告知用户去导出备份。
 */
function safeSetItem(key: string, val: string): boolean {
  try {
    localStorage.setItem(key, val);
    return true;
  } catch (e) {
    try { console.error('[sandboxStore] localStorage 写入失败', key, e); } catch { /* ignore */ }
    try {
      window.dispatchEvent(new CustomEvent('vv-storage-error', {
        detail: { key, message: String((e as { name?: string })?.name || e) },
      }));
    } catch { /* ignore */ }
    return false;
  }
}

function saveAll(files: Record<string, SandboxFile>) {
  filesCache = files;
  const s = JSON.stringify(files);
  filesCacheLen = s.length;
  safeSetItem(SANDBOX_KEY, s);
}

function loadFolders(): string[] {
  let raw: string | null;
  try { raw = localStorage.getItem(SANDBOX_FOLDERS); } catch { raw = null; }
  const len = raw == null ? -1 : raw.length;
  if (foldersCache && len === foldersCacheLen) return foldersCache;
  let arr: string[];
  try {
    const parsed = raw ? JSON.parse(raw) : [];
    arr = Array.isArray(parsed) ? parsed : [];
  } catch { arr = []; }
  foldersCache = arr;
  foldersCacheLen = len;
  return arr;
}

function saveFolders(folders: string[]) {
  foldersCache = folders;
  const s = JSON.stringify(folders);
  foldersCacheLen = s.length;
  safeSetItem(SANDBOX_FOLDERS, s);
}

/** 取路径的最后一段（文件或文件夹的显示名） */
export function baseName(path: string): string {
  return path.split('/').pop() || path;
}

/**
 * 取路径的所在文件夹（根目录返回 ''）。真身在 `lib/vpath.ts`，这里只是沙盒侧的别名——
 * 沙盒文件没有维护 `folder` 字段，"文件夹"的唯一真相就是 `SandboxFile.name` 里的那颗 `/`，
 * 而部件绑定的作用域解析（`resolvePartRef` 的 scope）、移动时的部件随行、部件清单的
 * folder 列全都建立在这条上，所以不许有第二份写法。
 */
export function dirOfName(name: string): string {
  return parentDir(name);
}

/** `dirOfName` 的文件形态便捷入口 */
export function dirOf(f: { name: string }): string {
  return dirOfName(f.name);
}

export const sandboxStore = {
  list(): SandboxFile[] {
    const files = loadAll();
    return Object.values(files).sort((a, b) => b.updatedAt - a.updatedAt);
  },

  get(id: string): SandboxFile | null {
    return loadAll()[id] ?? null;
  },

  getActiveId(): string | null {
    return localStorage.getItem(SANDBOX_ACTIVE);
  },

  setActiveId(id: string | null) {
    if (id) localStorage.setItem(SANDBOX_ACTIVE, id);
    else localStorage.removeItem(SANDBOX_ACTIVE);
  },

  /**
   * 同名去重 —— **照抄编译模式 `fileStore.getUniqueName`**（R101「文件系统必须严格一致」）：
   * 重名加 ` (1)`、` (2)` 后缀（不是沙盒早前的 `_1`）。同名集合同时算文件与文件夹的
   * **直接子项**。`excludeId` 用于重命名时把自己排除在外。
   */
  getUniqueName(name: string, folder = '', excludeId?: string): string {
    const prefix = folder ? folder + '/' : '';
    const dot = name.lastIndexOf('.');
    const isFile = dot > 0;
    const base = isFile ? name.slice(0, dot) : name;
    const ext = isFile ? name.slice(dot) : '';
    const taken = new Set<string>();
    for (const [fid, f] of Object.entries(loadAll())) {
      if (excludeId && fid === excludeId) continue;
      if (!folder || f.name.startsWith(prefix)) {
        const rel = folder ? f.name.slice(prefix.length) : f.name;
        if (!rel.includes('/')) taken.add(rel);
      }
    }
    for (const p of loadFolders()) {
      if (!folder || p.startsWith(prefix)) {
        const rel = folder ? p.slice(prefix.length) : p;
        if (!rel.includes('/')) taken.add(rel);
      }
    }
    if (!taken.has(name)) return name;
    let n = 1;
    while (taken.has(`${base} (${n})${ext}`)) n++;
    return `${base} (${n})${ext}`;
  },

  /** 把「可能带目录」的名字拆成 (folder, base) */
  splitPath(name: string): { folder: string; base: string } {
    const raw = name.endsWith('.djs') ? name : name + '.djs';
    const slash = raw.lastIndexOf('/');
    return slash >= 0 ? { folder: raw.slice(0, slash), base: raw.slice(slash + 1) } : { folder: '', base: raw };
  },

  create(name: string, role?: 'circuit' | 'part'): SandboxFile {
    const files = loadAll();
    const { folder, base } = this.splitPath(name);
    const finalName = (folder ? folder + '/' : '') + this.getUniqueName(base, folder);
    const id = 'sb_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    const file: SandboxFile = {
      id,
      name: finalName,
      graphJson: JSON.stringify({ cells: [] }),
      updatedAt: Date.now(),
      ...(role ? { role } : {}),
    };
    files[id] = file;
    saveAll(files);
    return file;
  },

  save(id: string, graphJson: string) {
    const files = loadAll();
    if (!files[id]) return;
    files[id].graphJson = graphJson;
    files[id].updatedAt = Date.now();
    saveAll(files);
  },

  /** 标记/取消部件角色（role:'part'）—— store 无通用 patch，读写全表 */
  setRole(id: string, role?: 'circuit' | 'part') {
    const files = loadAll();
    if (!files[id]) return;
    if (role) files[id].role = role; else delete files[id].role;
    files[id].updatedAt = Date.now();
    saveAll(files);
  },

  /** R100：保存文件级部件绑定（绑定名 → 部件文件 id）；空对象＝清除 */
  setPartBindings(id: string, bindings: Record<string, string>) {
    const files = loadAll();
    if (!files[id]) return;
    const keys = Object.keys(bindings);
    if (keys.length) files[id].partBindings = bindings;
    else delete files[id].partBindings;
    saveAll(files);
  },

  /** 重命名（含跨目录写法 `sub/x.djs`），同名按编译模式规则去重 */
  rename(id: string, name: string) {
    const files = loadAll();
    if (!files[id]) return;
    const { folder, base } = this.splitPath(name);
    files[id].name = (folder ? folder + '/' : '') + this.getUniqueName(base, folder, id);
    saveAll(files);
  },

  remove(id: string) {
    const files = loadAll();
    delete files[id];
    saveAll(files);
    if (localStorage.getItem(SANDBOX_ACTIVE) === id) localStorage.removeItem(SANDBOX_ACTIVE);
  },

  // ============ 文件夹体系（与 IDE fileStore 语义对齐）============

  /** 全部文件夹路径：单独跟踪的 + 从文件名路径推断的，去重排序 */
  getFolders(): string[] {
    const files = loadAll();
    const inferred = new Set<string>();
    for (const f of Object.values(files)) {
      const parts = f.name.split('/');
      parts.pop();
      let cur = '';
      for (const seg of parts) {
        cur = cur ? cur + '/' + seg : seg;
        inferred.add(cur);
      }
    }
    return Array.from(new Set([...loadFolders(), ...inferred])).sort();
  },

  createFolder(path: string) {
    path = path.replace(/^\/+|\/+$/g, '');
    if (!path) return;
    const folders = loadFolders();
    if (folders.includes(path)) return;
    folders.push(path);
    saveFolders(folders);
  },

  /** 重命名最后一段；子文件夹与其中文件路径同步更新。
   *  回传是否改名达成（R522·22 号档 G8，`moveFolder` 审查 N1 同款纪律）：no-op（新旧等价，
   *  含「a/b」改成自己的叶子「b」）＝true——「没动」≠「失败」，⛔ 让调用方拿假失败去 toast；
   *  撞名（目标文件夹已在）＝false——真失败，调用方如实报。 */
  renameFolder(oldPath: string, newName: string): boolean {
    newName = newName.trim().replace(/^\/+|\/+$/g, '');
    if (!oldPath || !newName) return false;
    if (oldPath === newName) return true;
    const parts = oldPath.split('/');
    parts[parts.length - 1] = newName;
    const newPath = parts.join('/');
    // no-op 判在撞名**之前**：「a/b」→「b」的 newPath 就是 oldPath 自己——撞名名单里
    // 恰有它，先查撞名＝把「改成自己的名字」误报成「已有同名文件夹」（G8 的主病）。
    if (newPath === oldPath) return true;
    if (loadFolders().includes(newPath)) return false; // 目标已存在，拒绝
    const files = loadAll();
    const prefix = oldPath + '/';
    for (const f of Object.values(files)) {
      if (f.name.startsWith(prefix)) f.name = newPath + '/' + f.name.slice(prefix.length);
    }
    saveAll(files);
    const folders = loadFolders().map((p) => {
      if (p === oldPath) return newPath;
      if (p.startsWith(prefix)) return newPath + '/' + p.slice(prefix.length);
      return p;
    });
    saveFolders(folders);
    return true;
  },

  /**
   * 删除文件夹 —— **照抄编译模式 `fileStore.deleteFolder`**（R101「文件系统必须严格一致」）：
   * 文件夹连同其下**全部文件与子文件夹一起删除**（不是早前"文件移回根目录"）。
   * ⚠ 破坏性操作，调用方必须先弹确认（`ConfirmDialog`）把"会一同删除内部文件"说清楚。
   */
  removeFolder(path: string) {
    const prefix = path + '/';
    const files = loadAll();
    const active = localStorage.getItem(SANDBOX_ACTIVE);
    for (const [id, f] of Object.entries(files)) {
      if (f.name === path || f.name.startsWith(prefix)) {
        delete files[id];
        if (active === id) localStorage.removeItem(SANDBOX_ACTIVE);
      }
    }
    saveAll(files);
    saveFolders(loadFolders().filter((p) => p !== path && !p.startsWith(prefix)));
  },

  /** 删除文件夹时给确认框用：该文件夹（含子目录）下会被一起删掉的文件数 */
  countFilesUnder(path: string): number {
    const prefix = path + '/';
    return Object.values(loadAll()).filter((f) => f.name.startsWith(prefix)).length;
  },

  /** 把文件移动到 folder（'' = 根目录），重名按编译模式去重格式（文件与文件夹一起算） */
  moveFilesToFolder(ids: string[], folder: string) {
    const files = loadAll();
    for (const id of ids) {
      const f = files[id];
      if (!f) continue;
      // R101：与 create/rename 同一颗 getUniqueName（` (N)` 后缀，文件＋文件夹直接子项一起查重；
      // excludeId 排除自身，避免"本来就在目标文件夹"时把自己算成冲突）
      const base = baseName(f.name);
      f.name = (folder ? folder + '/' : '') + this.getUniqueName(base, folder, id);
    }
    saveAll(files);
  },

  /** 移动整个文件夹（含子文件夹与其下文件）。
   *  回传是否真动了（审查 N1：守卫拦下＝false——调用方 toast 按回值说话，⛔ 无条件报「已移动」）。 */
  moveFolder(oldPath: string, newPath: string): boolean {
    if (!oldPath || !newPath || oldPath === newPath || newPath.startsWith(oldPath + '/')) return false;
    const files = loadAll();
    const prefix = oldPath + '/';
    for (const f of Object.values(files)) {
      if (f.name.startsWith(prefix)) f.name = newPath + '/' + f.name.slice(prefix.length);
    }
    saveAll(files);
    saveFolders(loadFolders().map((p) => (p === oldPath ? newPath : p.startsWith(prefix) ? newPath + '/' + p.slice(prefix.length) : p)));
    return true;
  },

  /** 把某个文件复制一份到 folder（'' = 根目录），返回新文件 */
  copyFile(id: string, folder = ''): SandboxFile | null {
    const files = loadAll();
    const src = files[id];
    if (!src) return null;
    const base = baseName(src.name).replace(/\.djs$/i, '');
    // R101：与 create/rename 同一颗 getUniqueName（` (N)` 后缀，文件＋文件夹一起查重），
    // 替换早前只查文件的 `_N` 循环——复制出的名字与编译模式格式一致
    const name = (folder ? folder + '/' : '') + this.getUniqueName(base + '.djs', folder);
    const copy: SandboxFile = {
      // UI-58：复制完整文件语义（role/kind/circuitJson/partBindings…），只换身份字段。
      // 旧形只抄 id/name/graphJson/updatedAt——复制自定义部件后副本降级成普通电路，
      // 从部件库消失，绑定表也一起丢。
      ...src,
      id: 'sb_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      name,
      graphJson: src.graphJson,
      updatedAt: Date.now(),
      ...(src.partBindings ? { partBindings: { ...src.partBindings } } : {}),
    };
    files[copy.id] = copy;
    saveAll(files);
    return copy;
  },

  // ============ 部件文件（R39：可编辑 .djs 部件）============
  // 部件 = role:'part' 的 .djs 画布文件。绑定名 = 文件名去扩展名。
  // 旧 kind:'gate'（编译格式 circuitJson）仅作读取兼容，迁移见 gateSystem.migrateLegacy。

  /** 同目录创建副本（右键「创建副本」），返回新文件 */
  duplicate(id: string): SandboxFile | null {
    const files = loadAll();
    const src = files[id];
    if (!src) return null;
    const dir = dirOf(src);
    return this.copyFile(id, dir);
  },
};

/**
 * 部件（自定义门 / 编译子模块）注册表 —— role:'part' 的 .djs 文件 + 旧 .gate。
 * 真身住在沙盒文件系统；绑定解析与递归物化在 lib/gateSystem.ts。
 */
export const customGateStore = {
  list(): CustomGate[] {
    const out: CustomGate[] = [];
    const seen = new Set<string>();
    for (const f of sandboxStore.list()) {
      const isPart = f.role === 'part';
      const isGate = f.kind === 'gate';
      if (!isPart && !isGate) continue;
      const name = baseName(f.name).replace(/\.(djs|gate|json)$/i, '');
      const dir = dirOf(f);
      if (seen.has(name)) continue;
      seen.add(name);
      out.push({ id: f.id, name, folder: dir });
    }
    return out.sort((a, b) => a.name.localeCompare(b.name));
  },

  get(id: string): CustomGate | null {
    const f = loadAll()[id];
    if (!f) return null;
    if (f.role !== 'part' && f.kind !== 'gate') return null;
    return {
      id: f.id,
      name: baseName(f.name).replace(/\.(djs|gate|json)$/i, ''),
      folder: dirOf(f),
    };
  },

  remove(id: string) {
    sandboxStore.remove(id);
  },
};
