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

const KEY = 'vv-ai-thread';

interface Stored {
  /** 存档时所在的工程根（load 只对得上才灌——换根/他窗＝诚实清空） */
  root: string;
  repo: ExportedMessageRepository;
}

export interface AiThreadStorage extends ThreadHistoryAdapter {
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
 *  resetForRootSwap 根真变才发）。返回摘订阅函数。 */
export function subscribeAiThreadReset(cb: ThreadResetListener): () => void {
  resetListeners.add(cb);
  return () => { resetListeners.delete(cb); };
}

export function makeThreadStorage(): AiThreadStorage {
  let cachedRoot: string | null = null;
  const rootOf = async (): Promise<string> => {
    if (cachedRoot !== null) return cachedRoot;
    try {
      const st = await bridgeStatus();
      cachedRoot = st?.projectRoot ?? '';
    } catch {
      cachedRoot = '';
    }
    return cachedRoot;
  };
  const read = (): Stored | null => {
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) return null;
      const s = JSON.parse(raw) as Stored;
      if (!s || typeof s.root !== 'string' || !s.repo || !Array.isArray(s.repo.messages)) return null;
      return s;
    } catch {
      return null; // 坏档档＝当没有（⛔ 一颗坏 JSON 炸掉整面板）
    }
  };
  const write = (s: Stored): void => {
    try {
      localStorage.setItem(KEY, JSON.stringify(s));
    } catch (e) {
      console.warn('[vv-ai-thread] 线程历史写不进 localStorage（满了/被拒）——本轮起历史只在内存里：', e);
    }
  };
  const upsert = async (item: ExportedMessageRepositoryItem): Promise<void> => {
    // R497 36§1：read 挪到 await rootOf() **之后**——await 窗口内别窗可能已写过同一颗键，
    // 旧序「先 read 后 await」拿的是窗口前的旧档，写回＝把那笔整颗盖掉（丢消息竞态）；
    // read→write 同步段内完成＝对 localStorage 原子。
    const root = await rootOf();
    const s = read();
    if (!root) return; // 根没解析到＝⛔ 写（⛔ 造一颗没归属的存档，下窗对不上又说不清为什么）
    const messages = (s?.repo.messages ?? []).filter((m) => m.message.id !== item.message.id);
    messages.push(item);
    const headId = item.message.id;
    write({ root, repo: { headId, messages } });
  };
  return {
    async load() {
      const root = await rootOf();
      const s = read();
      if (!s || !root || s.root !== root) return { headId: null, messages: [] };
      return s.repo;
    },
    append: upsert,
    update: upsert,
    async delete(items) {
      const root = await rootOf();
      const s = read();
      if (!s || !root || s.root !== root) return;
      const dead = new Set(items.map((i) => i.message.id));
      const messages = s.repo.messages.filter((m) => !dead.has(m.message.id));
      const headId = s.repo.headId && dead.has(s.repo.headId)
        ? (messages[messages.length - 1]?.message.id ?? null)
        : (s.repo.headId ?? null);
      write({ root, repo: { headId, messages } });
    },
    async saveNow(repo) {
      // R497 36§1：等 root 解析完再写（见接口注）——解析不出根＝⛔ 写没归属的档。
      const root = await rootOf();
      if (!root) return;
      write({ root, repo });
    },
    async resetForRootSwap() {
      // R498-A：见接口注——失效重解析＋根真变才抹档＋广播。
      const before = cachedRoot;
      cachedRoot = null;
      const after = await rootOf();
      const changed = before !== null && before !== after;
      if (changed) {
        try { localStorage.removeItem(KEY); } catch { /* 删不掉＝load 对不上新根也会诚实清空（双保险） */ }
        for (const cb of resetListeners) { try { cb(); } catch { /* 一家炸 ⛔ 株连别家 */ } }
      }
      return changed;
    },
  };
}

/** 模块级单例（一窗一线程一工程——AIPanel 与 CheckpointDock 两头同一颗主人）。 */
export const aiThreadStorage = makeThreadStorage();
