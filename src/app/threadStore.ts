/**
 * Agent 地基线·批②第三块：**AIPanel 线程的 localStorage 持久化**（assistant-ui
 * `adapters.history` 槽位的现成机制——⛔ 自研第二套存储）。
 *
 * 为什么是它：opencode 的会话躺在它自己的磁盘存储里（sidecar 的 resume 管模型上下文那半），
 * 而**屏幕上这条线程**是 assistant-ui 的内存状态——关窗重开一片空白＝「会话还在」用户
 * 只信了一半。本适配器把 ExportedMessageRepository 落进 localStorage（一窗一工程＝一颗键），
 * 窗口重开原样灌回；工程根对不上（换根/他窗）＝诚实清空，⛔ 拿别的工程的线程冒充。
 *
 * R498-A（微型机探针实证）：load() 的根守卫只管「窗口重开对不上」那一半——**同窗换根**
 * （swap_project_root）不重开窗，cachedRoot 又是首解析后永不失效的缓存，旧根线程就这么
 * 冒充进了新根（探针实况：换到全新证人根后面板仍带上一工程 16 条消息）。修法＝换根腿
 * （IdeShell applyRootSwap）调 resetForRootSwap：cachedRoot 失效重解析，根真变了才抹档
 * ＋广播（AIPanel 订阅处把内存线程同步清掉——⛔ 只清盘上不清内存＝旧根对话的脸还在）；
 * 同根重开（generation 变路径不变）＝不动（「一窗一工程」语义照旧）。
 *
 * 两条纪律：
 *  ① **回滚截枝必须穿透到盘上**：CheckpointDock 在 import() 之后调 `saveNow()` 全量重写——
 *     runtime 会不会为我们的 import 补发 delete 属于它的内部裁量，⛔ 赌（赌输了＝刷新后
 *     剪掉的消息回魂）。
 *  ② **写失败要喊出来**：localStorage 满了/被拒＝线程照旧跑（内存是活的），但 eprintln
 *     级警告上一次 console（⛔ 静默丢历史）；读不懂的存档＝当没有（⛔ 一颗坏档炸面板）。
 */
import type { ExportedMessageRepository, ExportedMessageRepositoryItem, ThreadHistoryAdapter } from '@assistant-ui/react';
import { bridgeStatus } from '../lib/host/desktop';
import { searchableTextOfParts } from './aiLegacyText';
import { t } from '../i18n';

const KEY = 'vv-ai-thread';
const INDEX_KEY = 'vv-ai-threads';
const DEFAULT_THREAD_ID = 'default';

/** F14（15 号档甲·存档）：档形版本——写端永远落当前版；读端只认「缺席＝首批前旧档（＝v1）」
 * 与当前版两形，未来形状＝当没有（⛔ 形状演化后旧档静默灌 runtime——读端自己说不认，诚实清空）。 */
const ARCHIVE_VERSION = 1;
const INDEX_VERSION = 2;

export type OcSessionMode = 'new' | 'resume' | 'latest';

export interface AiThreadSessionBinding {
  localThreadId: string;
  sessionMode: OcSessionMode;
  ocSessionId?: string;
}

interface Stored {
  version?: number; // F14：缺席＝v1 旧档（补版本字段前落的）——照认；≠当前版＝未来形状，当没有
  /** 存档时所在的工程根（load 只对得上才灌——换根/他窗＝诚实清空） */
  root: string;
  repo: ExportedMessageRepository;
  /**  opaque opencode 模型会话 id；缺席＝旧档按 latest 续。 */
  ocSessionId?: string;
  /** 新会话首轮创建；绑定后落 resume。 */
  sessionMode?: OcSessionMode;
  /** 用户改过的标题；后续消息与重开都保留，⛔ 被首条用户消息自动标题盖回。 */
  customTitle?: string;
}

interface StoredThreadMeta {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  messageCount: number;
}

interface StoredIndex {
  version: number;
  root: string;
  activeId: string;
  threads: StoredThreadMeta[];
}

export type AiThreadSummary = StoredThreadMeta;

export interface AiThreadList {
  activeId: string;
  threads: AiThreadSummary[];
}

export type AiThreadMutationFailure = 'root' | 'missing' | 'stale' | 'unbound' | 'last' | 'persist';

export type AiThreadForkResult =
  | { ok: true; localThreadId: string; repo: ExportedMessageRepository }
  | { ok: false; reason: AiThreadMutationFailure };

export type AiThreadDeleteResult =
  | { ok: true; nextActiveId: string }
  | { ok: false; reason: AiThreadMutationFailure };

export interface AiThreadStorage extends ThreadHistoryAdapter {
  /** LocalRuntime 靠 scopeId 识别会话切换：值一变就取消旧运行、清空并 load 新会话。 */
  readonly scopeId: string;
  listThreads(): Promise<AiThreadList>;
  createThread(): Promise<string | null>;
  activateThread(id: string): Promise<ExportedMessageRepository | null>;
  renameThread(id: string, title: string): Promise<boolean>;
  searchThreads(query: string): Promise<AiThreadList>;
  forkThread(localThreadId: string, expected: AiThreadSessionBinding, ocSessionId: string): Promise<AiThreadForkResult>;
  deleteThread(localThreadId: string, expected: AiThreadSessionBinding): Promise<AiThreadDeleteResult>;
  getSessionBinding(localThreadId: string): Promise<AiThreadSessionBinding | null>;
  bindOcSession(localThreadId: string, expected: AiThreadSessionBinding, ocSessionId: string, repo?: ExportedMessageRepository): Promise<boolean>;
  /** 全量重写（回滚截枝后的穿透写——见头注①）。R497 36§1：async 化——root 未解析时**等
   *  解析完再写**（旧同步版在这里静默不写＝CheckpointDock 起手早期的截枝穿透最可能丢的那笔）；
   *  解析不出根仍 ⛔ 写（⛔ 写一颗没归属的档）。 */
  saveNow(repo: ExportedMessageRepository): Promise<void>;
  /** R498-A：同窗换根的清场口（IdeShell applyRootSwap 调）——cachedRoot 失效重解析，
   *  根真变了才抹档＋广播（同根重开＝false 不动）。返回根是否真变。 */
  resetForRootSwap(): Promise<boolean>;
}

type ThreadResetListener = () => void;
const resetListeners = new Set<ThreadResetListener>();
/** R498-A：换根清线程的广播口（模块级——订阅在 AIPanel，触发在 IdeShell 的换根腿，
 * resetForRootSwap 根真变才发）。返回摘订阅函数。 */
export function subscribeAiThreadReset(cb: ThreadResetListener): () => void {
  resetListeners.add(cb);
  return () => { resetListeners.delete(cb); };
}

type ThreadPersistWarnListener = (reason: string) => void;
const persistWarnListeners = new Set<ThreadPersistWarnListener>();
/** F13（15 号档甲·持久化）：持久化失败的上屏口——threadStore 非 React 模块，console 那句
 * 只到开发者；面板（AIPanel 订阅）拿它 flashNote 到用户（⛔ 静默丢历史——丢至少留一句）。
 * 返回摘订阅函数。 */
export function subscribeAiThreadPersistWarn(cb: ThreadPersistWarnListener): () => void {
  persistWarnListeners.add(cb);
  return () => { persistWarnListeners.delete(cb); };
}
function warnPersist(reason: string, e: unknown): void {
  console.warn(`[vv-ai-thread] ${reason}：`, e);
  for (const cb of persistWarnListeners) { try { cb(reason); } catch { /* 一家炸 ⛔ 株连别家 */ } }
}

type ThreadListListener = () => void;
const threadListListeners = new Set<ThreadListListener>();
export function subscribeAiThreads(cb: ThreadListListener): () => void {
  threadListListeners.add(cb);
  return () => { threadListListeners.delete(cb); };
}
function notifyThreads(): void {
  for (const cb of threadListListeners) { try { cb(); } catch { /* 一家炸 ⛔ 株连别家 */ } }
}

const scopeOf = (root: string): string => encodeURIComponent(root);
/** UI-68：线程按规范化工程根分命名空间——A 根的历史在 A 的键里，换到 B 不再删 A。 */
const threadKey = (id: string, root: string): string => {
  const tail = id === DEFAULT_THREAD_ID ? '' : `:${id}`;
  return `${KEY}@${scopeOf(root)}${tail}`;
};
const indexKey = (root: string): string => `${INDEX_KEY}@${scopeOf(root)}`;
/** 换根前的旧全局键（无根作用域）——只作一次性收编源，按存档里的 root 对齐才认。 */
const legacyThreadKey = (id: string): string => id === DEFAULT_THREAD_ID ? KEY : `${KEY}:${id}`;
const legacyIndexKey = (): string => INDEX_KEY;
const emptyRepo = (): ExportedMessageRepository => ({ headId: null, messages: [] });
const newThreadId = (): string => {
  const random = globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
  return `thread-${random}`;
};
const messageText = (message: ExportedMessageRepositoryItem['message']): string => {
  const content = message.content as ReadonlyArray<{ type?: string; text?: unknown }>;
  return searchableTextOfParts(content);
};
const threadTitle = (repo: ExportedMessageRepository): string => {
  const firstUser = repo.messages.find(({ message }) => message.role === 'user');
  return firstUser ? messageText(firstUser.message).slice(0, 72) : '';
};
const threadMeta = (id: string, repo: ExportedMessageRepository | undefined, createdAt = 0): StoredThreadMeta => ({
  id,
  title: repo ? threadTitle(repo) : '',
  createdAt,
  updatedAt: 0,
  messageCount: repo?.messages.length ?? 0,
});
const sessionBindingOf = (id: string, stored: Stored | null): AiThreadSessionBinding => ({
  localThreadId: id,
  sessionMode: stored?.sessionMode ?? (stored?.ocSessionId ? 'resume' : 'latest'),
  ...(stored?.ocSessionId ? { ocSessionId: stored.ocSessionId } : {}),
});

export function makeThreadStorage(): AiThreadStorage {
  let cachedRoot: string | null = null;
  /** R667qe：同一波并发失败只喊一句——首屏多路 persist 同时起手时，旧形每路各广播一遍
   * 「工程根解析失败」，AIPanel 会连闪多条。只压提示，不共用解析（换线程语义保持独立）。 */
  let lastRootWarnAt = 0;
  let activeId = DEFAULT_THREAD_ID;
  /** F15（15 号档甲·竞窗）：换根世代——resetForRootSwap 动手即递增；挂起中的旧解析醒来
   * 发现世代变了＝作废（⛔ 旧结果盖新缓存——盖了＝后续写拿旧根写新窗）。 */
  let rootEpoch = 0;
  let activeEpoch = 0;
  let activeInitialized = false;
  const setActive = (id: string): void => {
    activeInitialized = true;
    if (activeId === id) return;
    activeId = id;
    activeEpoch += 1;
  };
  const rootOf = async (): Promise<string> => {
    if (cachedRoot !== null) return cachedRoot;
    const epoch = rootEpoch;
    // F13（15 号档甲·持久化）：瞬时失败＝同笔重试一次（bridgeStatus 一拍瞬断 ⛔ 丢这笔）；
    // 两试都断＝这笔跳过＋喊出来，缓存 ⛔ 钉空串（旧形：catch 把 '' 钉进缓存且永不失效＝
    // 起手一拍失败、整窗 upsert/saveNow/delete 全系拒写＝整窗聊天不落盘、关窗即逝、零提示）。
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const st = await bridgeStatus();
        if (epoch !== rootEpoch) return ''; // F15：挂起期间换根＝本次解析作废（根由换根腿自己重解析）
        cachedRoot = st?.projectRoot ?? '';
        return cachedRoot;
      } catch (e) {
        if (attempt === 0) continue;
        // R667qe：同一波并发失败只广播一句（2s 窗）——console 仍逐路留全量栈。
        const now = Date.now();
        if (now - lastRootWarnAt > 2000) {
          lastRootWarnAt = now;
          warnPersist(t('⚠ 工程根解析失败（这笔不落盘，下一笔自动重试）'), e);
        } else {
          console.warn('[vv-ai-thread] ⚠ 工程根解析失败（同波重复，已折叠上屏）：', e);
        }
        return '';
      }
    }
    return '';
  };
  const parseStored = (raw: string | null): Stored | null => {
    if (!raw) return null;
    try {
      const s = JSON.parse(raw) as Stored;
      if (!s || typeof s.root !== 'string' || !s.repo || !Array.isArray(s.repo.messages)) return null;
      // F14（15 号档甲·存档）：版本闸——未来形状＝当没有（⛔ 静默灌 runtime——诚实清空）。
      if (s.version !== undefined && s.version !== ARCHIVE_VERSION) return null;
      return s;
    } catch {
      return null; // 坏档档＝当没有（⛔ 一颗坏 JSON 炸掉整面板）
    }
  };
  const read = (id: string, root: string): Stored | null => {
    try {
      const scopedRaw = localStorage.getItem(threadKey(id, root));
      // 命名空间档一旦存在，就以它为准：坏档＝当没有，⛔ 回落到旧全局键的过期副本
      // （否则一次坏档会静默吞掉迁移后的新历史，复活旧内容）。
      if (scopedRaw !== null) {
        const scoped = parseStored(scopedRaw);
        return scoped && scoped.root === root ? scoped : null;
      }
      // UI-68 迁移：只在命名空间档尚不存在时收编旧全局键；属于别根就留原地。
      const legacy = parseStored(localStorage.getItem(legacyThreadKey(id)));
      if (!legacy || legacy.root !== root) return null;
      try { localStorage.setItem(threadKey(id, root), JSON.stringify(legacy)); } catch { /* 收编失败仍可读旧档，不阻断本次加载 */ }
      return legacy;
    } catch {
      return null;
    }
  };
  const write = (id: string, root: string, s: Stored): boolean => {
    try {
      localStorage.setItem(threadKey(id, root), JSON.stringify(s));
      return true;
    } catch (e) {
      warnPersist('⚠ 线程历史写不进本地存储（满了或被拒）——当前历史只在内存里，关闭后可能丢失。', e);
      return false;
    }
  };
  const readIndex = (root: string): StoredIndex | null => {
    try {
      const scoped = localStorage.getItem(indexKey(root));
      // 命名空间名单存在＝以它为准；坏档当没有，⛔ 回落到旧全局名单（防跨根/过期副本）。
      const raw = scoped !== null ? scoped : localStorage.getItem(legacyIndexKey());
      if (!raw) return null;
      const idx = JSON.parse(raw) as StoredIndex;
      if (idx?.version !== INDEX_VERSION || idx.root !== root || !Array.isArray(idx.threads)) return null;
      const threads = idx.threads.filter((meta) => meta && typeof meta.id === 'string' && meta.id.length > 0);
      const normalized = { ...idx, threads };
      if (scoped === null) {
        try { localStorage.setItem(indexKey(root), JSON.stringify(normalized)); } catch { /* 收编失败仍用旧档 */ }
      }
      return normalized;
    } catch {
      return null;
    }
  };
  const indexFor = (root: string): StoredIndex => {
    const idx = readIndex(root);
    if (idx) return idx;
    // 旧版只有 vv-ai-thread 一颗键；把它原样收编为 default，⛔ 搬迁或丢历史。
    return {
      version: INDEX_VERSION,
      root,
      activeId: DEFAULT_THREAD_ID,
      threads: [threadMeta(DEFAULT_THREAD_ID, read(DEFAULT_THREAD_ID, root)?.repo)],
    };
  };
  const writeIndex = (idx: StoredIndex): boolean => {
    try {
      localStorage.setItem(indexKey(idx.root), JSON.stringify(idx));
      return true;
    } catch (e) {
      warnPersist('⚠ 会话名单写不进本地存储（满了或被拒）——当前对话仍在内存里，关闭后可能丢失。', e);
      return false;
    }
  };
  const selectActive = (root: string): void => {
    const idx = indexFor(root);
    setActive(idx.threads.some((meta) => meta.id === idx.activeId) ? idx.activeId : (idx.threads[0]?.id ?? DEFAULT_THREAD_ID));
  };
  const persist = (
    root: string,
    id: string,
    repo: ExportedMessageRepository,
    createdAt?: number,
    binding?: AiThreadSessionBinding,
  ): boolean => {
    const storedPrevious = read(id, root);
    const current = storedPrevious?.root === root ? storedPrevious : null;
    const next = binding ?? sessionBindingOf(id, current);
    if (!write(id, root, {
      version: ARCHIVE_VERSION,
      root,
      repo,
      ...(current?.customTitle ? { customTitle: current.customTitle } : {}),
      ...(next.ocSessionId ? { ocSessionId: next.ocSessionId } : {}),
      ...(next.sessionMode === 'new' ? { sessionMode: 'new' } : {}),
    })) return false;
    const idx = indexFor(root);
    const previous = idx.threads.find((meta) => meta.id === id);
    const now = Date.now();
    const meta: StoredThreadMeta = {
      id,
      title: current?.customTitle ?? threadTitle(repo),
      createdAt: previous?.createdAt ?? createdAt ?? now,
      updatedAt: now,
      messageCount: repo.messages.length,
    };
    idx.threads = [meta, ...idx.threads.filter((item) => item.id !== id)];
    if (!idx.threads.some((item) => item.id === idx.activeId)) idx.activeId = activeId;
    writeIndex(idx);
    notifyThreads();
    return true;
  };
  /** F15（15 号档甲·竞窗）：写序闸——root 解析的 await 窗口内 resetForRootSwap 若已动手
   * （cachedRoot 被摘〔null〕或被换成新根），这笔写⛔ 落：旧形照写＝旧根档越窗续写（换根
   * 清场被竞窗翻盘——换回原根时跨根污染回魂）。写前再验 root＝15 号档处方。 */
  const rootStillCurrent = (root: string): boolean => cachedRoot === root;
  const upsert = async (item: ExportedMessageRepositoryItem): Promise<void> => {
    // R497 36§1：read 挪到 await rootOf() **之后**——await 窗口内别窗可能已写过同一颗键，
    // 旧序「先 read 后 await」拿的是窗口前的旧档，写回＝把那笔整颗盖掉（丢消息竞态）；
    // read→write 同步段内完成＝对 localStorage 原子。
    const epoch = activeEpoch;
    const root = await rootOf();
    if (!root || !rootStillCurrent(root) || activeEpoch !== epoch) return;
    if (!activeInitialized) selectActive(root);
    const id = activeId;
    const ownerEpoch = activeEpoch;
    const s = read(id, root);
    if (!rootStillCurrent(root) || activeId !== id || activeEpoch !== ownerEpoch) return;
    // F15 顺刀（15 号档甲·同族）：存档根对账——load/delete 都有根守卫，upsert 旧形没有：
    // 他窗/旧根档（s.root≠当前根）被 merge 进新根存档＝跨窗污染冒充（「诚实清空」只做了
    // load 那半）。对不上＝不 merge，从新档起笔。
    const messages = (s && s.root === root ? s.repo.messages : []).filter((m) => m.message.id !== item.message.id);
    messages.push(item);
    persist(root, id, { headId: item.message.id, messages });
  };
  return {
    get scopeId() { return activeId; },
    async listThreads() {
      const epoch = activeEpoch;
      const root = await rootOf();
      if (!root || !rootStillCurrent(root)) return { activeId: DEFAULT_THREAD_ID, threads: [] };
      if (activeEpoch === epoch) selectActive(root);
      const idx = indexFor(root);
      const threads = idx.threads.map((meta) => {
        const stored = read(meta.id, root);
        if (!stored || stored.root !== root) return meta;
        return { ...meta, title: stored.customTitle ?? threadTitle(stored.repo), messageCount: stored.repo.messages.length };
      }).sort((a, b) => b.updatedAt - a.updatedAt || b.createdAt - a.createdAt);
      return { activeId, threads };
    },
    async createThread() {
      const epoch = activeEpoch;
      const root = await rootOf();
      if (!root || !rootStillCurrent(root) || activeEpoch !== epoch) return null;
      const idx = indexFor(root);
      const id = newThreadId();
      if (!write(id, root, { version: ARCHIVE_VERSION, root, repo: emptyRepo(), sessionMode: 'new' })) return null;
      const now = Date.now();
      idx.threads.unshift({ id, title: '', createdAt: now, updatedAt: now, messageCount: 0 });
      idx.activeId = id;
      if (!writeIndex(idx)) {
        try { localStorage.removeItem(threadKey(id, root)); } catch { /* 自己刚写的孤儿键，删不掉也不影响当前会话 */ }
        return null;
      }
      setActive(id);
      notifyThreads();
      return id;
    },
    async activateThread(id) {
      const epoch = activeEpoch;
      const root = await rootOf();
      if (!root || !rootStillCurrent(root) || activeEpoch !== epoch) return null;
      const idx = indexFor(root);
      if (!idx.threads.some((meta) => meta.id === id)) return null;
      idx.activeId = id;
      if (!writeIndex(idx)) return null;
      setActive(id);
      notifyThreads();
      const stored = read(id, root);
      return stored?.root === root ? stored.repo : emptyRepo();
    },
    async renameThread(id, title) {
      const nextTitle = title.trim().replace(/\s+/g, ' ').slice(0, 72);
      if (!nextTitle) return false;
      const epoch = activeEpoch;
      const root = await rootOf();
      if (!root || !rootStillCurrent(root) || activeEpoch !== epoch) return false;
      const idx = indexFor(root);
      const meta = idx.threads.find((item) => item.id === id);
      if (!meta) return false;
      const stored = read(id, root);
      if (stored && stored.root === root && !write(id, root, { ...stored, customTitle: nextTitle })) return false;
      meta.title = nextTitle;
      if (!writeIndex(idx)) return false;
      notifyThreads();
      return true;
    },
    async searchThreads(query) {
      const epoch = activeEpoch;
      const root = await rootOf();
      if (!root || !rootStillCurrent(root)) return { activeId: DEFAULT_THREAD_ID, threads: [] };
      if (activeEpoch === epoch) selectActive(root);
      const idx = indexFor(root);
      const needle = query.trim().toLocaleLowerCase();
      const threads = idx.threads.map((meta) => {
        const stored = read(meta.id, root);
        if (!stored || stored.root !== root) return { meta, text: '' };
        return {
          meta: { ...meta, title: stored.customTitle ?? threadTitle(stored.repo), messageCount: stored.repo.messages.length },
          text: stored.repo.messages.map((item) => messageText(item.message)).join('\n').toLocaleLowerCase(),
        };
      }).filter(({ meta, text }) => !needle || meta.title.toLocaleLowerCase().includes(needle) || text.includes(needle))
        .map(({ meta }) => meta)
        .sort((a, b) => b.updatedAt - a.updatedAt || b.createdAt - a.createdAt);
      return { activeId, threads };
    },
    async forkThread(localThreadId, expected, ocSessionId) {
      if (!ocSessionId) return { ok: false, reason: 'unbound' };
      const epoch = activeEpoch;
      const root = await rootOf();
      if (!root || !rootStillCurrent(root) || activeEpoch !== epoch) return { ok: false, reason: 'root' };
      if (!activeInitialized) selectActive(root);
      if (activeId !== localThreadId) return { ok: false, reason: 'missing' };
      const ownerEpoch = activeEpoch;
      const stored = read(localThreadId, root);
      if (!stored || stored.root !== root || !rootStillCurrent(root) || activeId !== localThreadId || activeEpoch !== ownerEpoch) {
        return { ok: false, reason: 'missing' };
      }
      const current = sessionBindingOf(localThreadId, stored);
      if (!current.ocSessionId) return { ok: false, reason: 'unbound' };
      if (current.sessionMode !== expected.sessionMode || current.ocSessionId !== expected.ocSessionId) {
        return { ok: false, reason: 'stale' };
      }
      const id = newThreadId();
      const now = Date.now();
      if (!write(id, root, { version: ARCHIVE_VERSION, root, repo: stored.repo, ocSessionId, sessionMode: 'resume' })) {
        return { ok: false, reason: 'persist' };
      }
      const idx = indexFor(root);
      idx.threads.unshift({ id, title: threadTitle(stored.repo), createdAt: now, updatedAt: now, messageCount: stored.repo.messages.length });
      idx.activeId = id;
      if (!writeIndex(idx)) {
        try { localStorage.removeItem(threadKey(id, root)); } catch { /* 自己刚写的孤儿键，删不掉也会被名单遮住 */ }
        return { ok: false, reason: 'persist' };
      }
      setActive(id);
      notifyThreads();
      return { ok: true, localThreadId: id, repo: stored.repo };
    },
    async deleteThread(localThreadId, expected) {
      const epoch = activeEpoch;
      const root = await rootOf();
      if (!root || !rootStillCurrent(root) || activeEpoch !== epoch) return { ok: false, reason: 'root' };
      if (!activeInitialized) selectActive(root);
      if (activeId !== localThreadId) return { ok: false, reason: 'missing' };
      const ownerEpoch = activeEpoch;
      const idx = indexFor(root);
      if (!rootStillCurrent(root) || activeId !== localThreadId || activeEpoch !== ownerEpoch
          || !idx.threads.some((meta) => meta.id === localThreadId)) return { ok: false, reason: 'missing' };
      if (idx.threads.length <= 1) return { ok: false, reason: 'last' };
      const stored = read(localThreadId, root);
      if (stored && stored.root !== root) return { ok: false, reason: 'missing' };
      const current = sessionBindingOf(localThreadId, stored);
      if (current.sessionMode !== expected.sessionMode || current.ocSessionId !== expected.ocSessionId) {
        return { ok: false, reason: 'stale' };
      }
      const remaining = idx.threads.filter((meta) => meta.id !== localThreadId);
      const nextActiveId = remaining[0]?.id ?? DEFAULT_THREAD_ID;
      const nextIndex = { ...idx, activeId: nextActiveId, threads: remaining };
      if (!writeIndex(nextIndex)) return { ok: false, reason: 'persist' };
      setActive(nextActiveId);
      try { localStorage.removeItem(threadKey(localThreadId, root)); }
      catch (e) { warnPersist('⚠ 会话已从名单移除，但旧历史文件清理失败；它不会出现在会话列表中。', e); }
      // UI-68：旧全局键若属于本根，一并摘掉——否则删掉的会话会在命名空间档缺失时被
      // 迁移逻辑重新收编（删除后回魂）。
      try {
        const legacy = parseStored(localStorage.getItem(legacyThreadKey(localThreadId)));
        if (legacy?.root === root) localStorage.removeItem(legacyThreadKey(localThreadId));
      } catch { /* 旧键清理失败不影响名单移除 */ }
      notifyThreads();
      return { ok: true, nextActiveId };
    },
    async getSessionBinding(localThreadId) {
      const epoch = activeEpoch;
      const root = await rootOf();
      if (!root || !rootStillCurrent(root) || activeEpoch !== epoch) return null;
      if (!activeInitialized) selectActive(root);
      if (activeId !== localThreadId) return null;
      const ownerEpoch = activeEpoch;
      const stored = read(localThreadId, root);
      if (!stored || stored.root !== root || !rootStillCurrent(root) || activeId !== localThreadId || activeEpoch !== ownerEpoch) return null;
      return sessionBindingOf(localThreadId, stored);
    },
    async bindOcSession(localThreadId, expected, ocSessionId, repo) {
      if (!ocSessionId) return false;
      const epoch = activeEpoch;
      const root = await rootOf();
      if (!root || !rootStillCurrent(root) || activeEpoch !== epoch) return false;
      if (!activeInitialized) selectActive(root);
      if (activeId !== localThreadId) return false;
      const ownerEpoch = activeEpoch;
      const stored = read(localThreadId, root);
      if (!stored || stored.root !== root || !rootStillCurrent(root) || activeId !== localThreadId || activeEpoch !== ownerEpoch) return false;
      const current = sessionBindingOf(localThreadId, stored);
      if (current.sessionMode !== expected.sessionMode || current.ocSessionId !== expected.ocSessionId) return false;
      return persist(root, localThreadId, repo ?? stored.repo, undefined, {
        localThreadId,
        sessionMode: 'resume',
        ocSessionId,
      });
    },
    async load() {
      const epoch = activeEpoch;
      const root = await rootOf();
      if (!root || !rootStillCurrent(root)) return emptyRepo();
      if (activeEpoch === epoch) selectActive(root);
      const s = read(activeId, root);
      if (!s || s.root !== root) return emptyRepo();
      return s.repo;
    },
    append: upsert,
    update: upsert,
    async delete(items) {
      const epoch = activeEpoch;
      const root = await rootOf();
      if (!root || !rootStillCurrent(root) || activeEpoch !== epoch) return;
      if (!activeInitialized) selectActive(root);
      const id = activeId;
      const ownerEpoch = activeEpoch;
      const s = read(id, root);
      if (!s || s.root !== root || !rootStillCurrent(root) || activeId !== id || activeEpoch !== ownerEpoch) return;
      const dead = new Set(items.map((i) => i.message.id));
      const messages = s.repo.messages.filter((m) => !dead.has(m.message.id));
      const headId = s.repo.headId && dead.has(s.repo.headId)
        ? (messages[messages.length - 1]?.message.id ?? null)
        : (s.repo.headId ?? null);
      persist(root, id, { headId, messages });
    },
    async saveNow(repo) {
      // R497 36§1：等 root 解析完再写（见接口注）——解析不出根＝⛔ 写没归属的档。
      const epoch = activeEpoch;
      const root = await rootOf();
      if (!root || !rootStillCurrent(root) || activeEpoch !== epoch) return;
      if (!activeInitialized) selectActive(root);
      persist(root, activeId, repo);
    },
    async resetForRootSwap() {
      // R498-A／UI-68：失效重解析＋根真变才切 scope＋广播；⛔ 删除任何根的历史——
      // 各根线程已在 `vv-ai-thread@<root>` 命名空间里，切回原根仍能读回。
      const before = cachedRoot;
      cachedRoot = null;
      rootEpoch += 1; // F15（15 号档甲·竞窗）：世代递增在先——挂起中的旧 rootOf 醒来即作废
      const after = await rootOf();
      const changed = before !== null && before !== after;
      if (changed) {
        // UI-68：换根后按新根自己的 activeId 重选——必须把 initialized 落回 false（setActive
        // 会立刻置 true，旧形导致新根名单里的 activeId 永远轮不到 selectActive）。
        activeId = DEFAULT_THREAD_ID;
        activeEpoch += 1;
        activeInitialized = false;
        notifyThreads();
        for (const cb of resetListeners) { try { cb(); } catch { /* 一家炸 ⛔ 株连别家 */ } }
      }
      return changed;
    },
  };
}

/** 模块级单例（一窗一线程一工程——AIPanel 与 CheckpointDock 两头同一颗主人）。 */
export const aiThreadStorage = makeThreadStorage();
