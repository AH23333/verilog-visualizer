/**
 * `sys.exec` 那一枪的**回退点事实**（#178 第一件／§10.4）——一句"这一枪之前仓库在哪"的渲染主人。
 *
 * 为什么要有这颗文件（三条独立现读）：
 *  ① **逃生舱⛔ 有回退网＝把风险留给用户猜**。`verilogViz.agent.allowShell` 是用户手动开的、每一枪还要
 *    人在审批卡上点头，但这两道门挡的是"要不要跑"，⛔ 挡"跑坏了怎么回去"。命令改掉了工作树，
 *    而账上只留着"谁在什么时候跑了什么句"——事后想恢复到那一枪之前，连那颗 commit 都查不到。
 *    所以：**上账之前先记回退点**（`head` ＋工作树脏位），两壳同一发数。
 *  ② 句子要**一份主人**：账本那行是审计读的东西（`sys.readAudit`／人翻 `.vv/audit/trace-*.jsonl`），
 *    两壳各写一遍＝同一个事实在两份账里长两个样（与 `GRANTS_FAIL_OPEN_TAIL`／`approvalFacts` 同一族病）。
 *    成对夹具＝`shared/rollbackFixtures.json`（TS 侧 `tests/unit/rollbackFacts.test.ts`，
 *    桌面侧 `src-tauri/src/mcpserver.rs::rollback_note_matches_shared_fixtures`）。
 *  ③ **拿不到也要如实说**：没有 git、不是仓库、git 不在 PATH、超时——一律 `head:null` 带一句 `why`，
 *    ⛔ 让"查不到"读成"干净"（`dirty:null`＝未知，⛔ 折成 false）。这是本仓反复登记的那一族：
 *    缺席与"在场但空"是两种下落（`VVGrantsFold.present/active` 同口径）。
 *
 * ⚠ 账本⛔ 记原值（R218 那条纪律）：这里进账的只有 sha／脏位／失败原因的**短摘要**，命令正文与输出⛔ 进 note。
 */

/** 一发的回退点事实：三颗都可⛔ 得，⛔ 一颗都不许假装知道。 */
/** 保留最近几版（每版一颗目录）。帽是产品裁量：够退回"刚才那一步"，⛔ 让 `.vv/` 长成盘洞。
 *  两实现共读这颗（桌面 `snapshots.rs` 的字面量由 tauriMirror 同值钉，漂了当场红）。 */
export const KEEP_SNAPSHOTS = 20;

/** 快照槽的**布局名册**（#191：写侧与读侧必须同一颗主人）。
 *  为什么此刻才收：R278/R280 只有写侧，字面串散在那两颗档里各拼一遍而没人问过"读的那头认不认得"；
 *  消费端一出场，`.vv/snapshots` 与 `index.jsonl` 就变成**协议**——协议⛔ 两处各写一遍。
 *  桌面 Rust 的同名两颗住 `src-tauri/src/snapshots.rs`，由 tauriMirror 同值钉。 */
export const SNAP_DIR_SEGMENTS: readonly string[] = ['.vv', 'snapshots'];
export const SNAPSHOT_INDEX_NAME = 'index.jsonl';



export interface VVRollbackFacts {
  /** `git rev-parse HEAD` 交回的那颗 sha（拿不到＝null，⛔ 空串——空串在账上读成"仓库没有 commit"）。 */
  head: string | null;
  /** 工作树脏不脏（`git status --porcelain` 有首行＝true）；⛔ 测到＝null（⛔ 折成 false＝把"没看见"说成"干净"）。 */
  dirty: boolean | null;
  /** 为什么拿不到（探到的那一拍的短原因，只留前 60 字）；一切正常＝null。 */
  why: string | null;
}

/** 账本／回包里那一句的**唯一渲染**。键名固定 ASCII（`rollback`／`head=`／`dirty=`），人翻账和 agent 回看都 grep 得到。 */
export function renderRollback(r: VVRollbackFacts): string {
  // `||` 而⛔ `??`：空串 sha 也一律说 unknown（夹具 `_形状规矩` 那条——账上出现 `head=` 空值＝读成"仓库没有 commit"）
  const head = r.head || 'unknown';
  const dirty = r.dirty === null ? 'unknown' : String(r.dirty);
  // 帽 60＝**码点**颗数（⛔ 用 `String.slice` 的 UTF-16 单位：一颗 emoji 会让两壳切出两种长度，
  //  名册 921～924"单位没名字"那一族；桌面镜像 `render_rollback` 走 `chars().take(60)` 同一口径）。
  const why = r.why ? ` why=${[...r.why.replace(/[\r\n]+/g, ' ')].slice(0, 60).join('')}` : '';
  return `rollback head=${head} dirty=${dirty}${why}`;
}

/**
 * 从工具回包里取那颗事实，交回执行器写进**成功那行**的 note（`executeTool` 是唯一读者）。
 * 规则要窄：⛔ 有 `rollback` 这颗的工具一律交回 undefined＝⛔ 给所有工具凭空造一句；
 * 形状不合（缺字段／类型不对）时宁可交回渲染器管的默认（head/dirty 都 unknown）也⛔ 静默丢掉——
 * "这一枪没记回退点"本身就是要看得见的事实。
 */
export function rollbackNoteOf(out: unknown): string | undefined {
  const raw = (out && typeof out === 'object') ? (out as Record<string, unknown>).rollback : undefined;
  if (!raw || typeof raw !== 'object') return undefined;
  const r = raw as Record<string, unknown>;
  return renderRollback({
    head: typeof r.head === 'string' && r.head ? r.head : null,
    dirty: typeof r.dirty === 'boolean' ? r.dirty : null,
    why: typeof r.why === 'string' ? r.why : null,
  });
}

/* ── 2026-11-05 面④缺口收口（用户派单）：审计账记**受力路径**，不只记散列 ─────────────────
 * 边界（写死在这，两壳同一条）：进账的只有回包里**声明过的路径键**——`uri`（单颗产物）与 `written`（导入清单）。
 *   · 可入账：这两颗键的值（路径本来就是用户盘上的落点名，⛔ 是机密）。
 *   · 永⛔ 入账：args 里的任何东西（content/base64/command/正文原值——R218 那条纪律），
 *     以及回包的其它键（snapshot 槽号是数、ok/bytes 是数，它们⛔ 是"动了哪颗档"）。
 * 工程内 ⇒ 账上写**根相对**名（根串由调用方给：扩展壳 projectRoot(ctx).fsPath、桌面 handle_line 的 root——
 *   同一颗工程在两份账里长同一颗名）；工程外 ⇒ 照写绝对形（outsideMark 那一维已经这么干）。
 * 成对夹具＝`shared/rollbackFixtures.json` 的 `targetCases` 段（TS 侧 tests/unit/rollbackFacts.test.ts，
 * 桌面镜像 `mcpserver.rs::target_note_of` 由 target_note_matches_shared_fixtures 吃同一张表）。 */
export function targetNoteOf(out: unknown, rootFsPath?: string): string | undefined {
  if (!out || typeof out !== 'object') return undefined;
  const o = out as Record<string, unknown>;
  const paths: string[] = [];
  if (typeof o.uri === 'string' && o.uri) paths.push(o.uri);
  if (Array.isArray(o.written)) for (const w of o.written) { if (typeof w === 'string' && w) paths.push(w); }
  if (!paths.length) return undefined;   // ⛔ 给没产物的工具凭空造一句（与 rollbackNoteOf 同一条窄规则）
  const rootn = (rootFsPath ?? '').replace(/\\/g, '/').replace(/\/+$/, '');
  const rel = (p: string): string => {
    const n = p.replace(/\\/g, '/');
    if (rootn && n.toLowerCase().startsWith(rootn.toLowerCase() + '/')) return n.slice(rootn.length + 1);
    return n;   // 工程外（或没给根）＝绝对形照写（「工程外：」那颗 note 的既有口径）
  };
  return `目标：${paths.map(rel).join('；')}`;
}
