// sidecar 导出面的**类型皮**（tests/unit/opencodeBridge.test.ts 的 tsc 需要——sidecar 本体是零依赖
// 运行时 ESM，tsc 不扫它但 import 要声明）。纪律：改 sidecar 导出必同步本皮（tsc 当场抓分岔）；
// ⛔ 在这里写实现／⛔ 另抄一份逻辑——皮只描述形状，形状的对错由 opencodeBridge.test.ts 逐字段钉。

/** 模型名册一颗（块④：server /provider 现读的平铺形——datalist 数据源）。 */
export interface OcModelOption {
  id: string;        // "provider/model"（prompt_async 的 model 字段直用形）
  label: string;     // "provider名 / 模型名"（卡面人话）
  connected: boolean;// provider 已接（未接的点了也是 ProviderAuthError——摆出但排后）
  isDefault: boolean;// server 自己那颗默认（default 映射对上的）
}

/** AgentEvent 七型的 sidecar 侧形状（与 src/lib/host/agentHost.ts 对齐，⛔ import 它＝把前端链进运行时）。
 *  permission-settled＝sidecar 内部结算信号（R13·15 号档）：主循环拦下销账后 continue，
 *  ⛔ 进 emit——到不了前端流，也不入前端词表（agentEventShape 的 INTERNAL_ONLY 注记）。 */
export interface SidecarAgentEvent {
  type: 'text' | 'tool_use' | 'shell' | 'file_edit' | 'error' | 'done' | 'approval' | 'ready' | 'session-ready' | 'rewound' | 'branched' | 'permission-settled' | 'abort-ack' | 'abort-failed' | 'thread-fork-ack' | 'thread-delete-ack';
  text?: string;
  tool?: string;
  command?: string;
  stdout?: string;
  stderr?: string;
  exitCode?: number;
  path?: string;
  content?: string;
  old?: string;
  toolCallId?: string;  // tool_use/shell/file_edit（F2/F4·15 号档乙：opencode 的 callID 透传——前端配对真源；缺席＝合成 id＋command 旧形状配对）
  message?: string;
  approvalId?: string;
  title?: string;
  pattern?: string;
  facts?: unknown;
  cpId?: number;        // rewound（批②第二块：回滚落定的检查点号）
  userOrdinal?: number; // rewound/branched（分支或回滚定位到第 N 条用户消息）
  context?: string;     // error（'revert'＝回滚链路的失败，Rust 靠它清挂账；'branch'＝fork 失败；'model'＝模型族错误）
  ocSession?: string;   // ready（sidecar 的 server 会话 id——检查点名册「会话已断」判定用）
  ocSessionId?: string; // session-ready/rewound/branched（branched 为 fork 前的旧模型会话 id）
  newOcSessionId?: string; // branched（fork 出的新模型会话 id）
  localThreadId?: string; // session-ready/rewound/branched（前端本地线程 id）
  historyNote?: string;   // session-ready（历史消息数读取失败的可读说明）
  resumed?: boolean;    // ready/session-ready（true＝会话是从 opencode 磁盘存储续回来的）
  models?: OcModelOption[]; // ready（块④：server /provider 现读名册——Rust 缓存并转发面板 datalist）
  defaultModel?: string;    // ready（块④：内嵌默认模型——前端「一键换回默认」钮的显示面）
  modelsError?: string;     // ready（块④：名册现读失败原句——⛔ 静默空名册）
  userMessageCount?: number;// ready/session-ready/thread-fork-ack（server 现存用户消息数——Rust 回拨计数并按活跃边界复制检查点）
  requestId?: string;       // permission-settled／thread-*-ack（内部结算或整线程操作的请求身份）
  sessionId?: string;       // 全部出站帧的前端运行身份；abort-ack/abort-failed 即停止目标
  stopped?: boolean;        // abort-ack（true＝server 确认停止）
  ok?: boolean;             // thread-*-ack（true＝后端操作已落定）
  alreadyMissing?: boolean; // thread-delete-ack（后端本就不在；按幂等成功结算）
}

export interface Translator {
  ctx: { sessionId: string };
  translate(ev: unknown): SidecarAgentEvent[];
  flushPending(): SidecarAgentEvent[];
  resetRound(): void;
  pollRetryDeadline(): SidecarAgentEvent[];
  retryActive(): boolean;
}

/** makeTranslator 的旋钮：now/retryStallMs＝retry 封顶闸（块三 8951b20）的测试注口（⛔ 真等 5 分钟）。 */
export function makeTranslator(opts?: { rootDir?: string; now?: () => number; retryStallMs?: number }): Translator;
export const SUMMARY_CAP: number;
export function summarizeToolInput(tool: string, input: unknown): string;
export function tagSession(ev: SidecarAgentEvent, sessionId: string): SidecarAgentEvent & { sessionId: string };
/** 会话回滚定位（批②第二块）：消息列表里第 ordinal 条用户消息（1 基）；不足＝target:null。 */
export function pickRevertUserMessage(
  list: unknown,
  ordinal: number,
): { users: number; target: { info: { id: string; role: string } } | null };
export interface OcSessionSummary {
  id: string;
  directory: string;
  time?: { updated?: number };
}
/** 目录归一与显式校验（缺 directory＝不猜）。 */
export function normalizeOcDirectory(value: unknown): string;
export function ocSessionMatchesDirectory(session: unknown, cwd: string): boolean;
/** 会话恢复选择（批②第三块）：GET /session 列表里挑「本目录最近」；没有＝null（调用方新建）。 */
export function pickResumeSession(list: unknown, cwd: string): OcSessionSummary | null;
/** prepare 选择：new 新建／resume 指定 id 且校验目录／latest 本目录最近。 */
export function pickPrepareSession(
  list: unknown,
  cwd: string,
  sessionMode: string,
  ocSessionId?: string,
): OcSessionSummary | null;
/** 按 session.revert.messageID 截出当前活跃历史；边界那条及其后的消息不算当前线程。 */
export function activeOcMessages(session: unknown, list: unknown): unknown[];
/** server 会话现存用户消息数（R25·15 号档·重启断层）：ready 行回拨 prompt_count 的数据源；
 *  第二参可收 session 或兼容旧调用的 revert 边界 id。 */
export function countUserMessages(list: unknown, sessionOrRevertMessageId?: unknown): number;
export function parseListening(line: string): string | null;
/** spawn 配置形：permission 键值册（工程档合并盖内嵌）；model 仅工程档亲宣时在键；mcp 仅桥在场时挂（opencode V1 形状：mcp.<name>＝type/command 数组/enabled）。 */
export interface OpencodeConfigShape {
  permission: Record<string, string>;
  model?: string;
  mcp?: Record<string, unknown>;
  agent?: { build: { prompt: string; tools: Record<string, boolean> } };
  provider?: Record<string, {
    npm: string;
    name: string;
    options: { baseURL?: string; apiKey?: string };
    models: Record<string, { name: string }>;
  }>;
}
/** 用户级配置隔离根：把 opencode 的全局 MCP/agent/skill 挡在 AI 面板之外。 */
export function opencodeConfigHome(baseEnv?: Record<string, string | undefined>, platform?: NodeJS.Platform): string;
/** 完全访问只认精确的 bypassPermissions；其余值回默认。 */
export function normalizeOpencodePermissionMode(value: unknown): 'default' | 'bypassPermissions';
/** spawn 旋钮：默认保留工程 permission 优先；完全访问只盖 edit/write，bash 仍由独立 allowShell 决定。
 *  external_directory／doom_loop 与其余工程权限键不因完全访问而放宽。 */
export function buildOpencodeConfig(opts: {
  cwd: string; nodeBin: string; mcpBridge: string; mcpPipe?: string; allowShell?: boolean;
  permissionMode?: string; model?: string; apiKey?: string; baseUrl?: string;
}): OpencodeConfigShape;
export function resolveOpencodeBin(opts: { env?: NodeJS.ProcessEnv; repoRoot: string }): string;
export const DEFAULT_MODEL: string;
export function parseModelId(s: string): { providerID: string; modelID: string } | null;
export function resolveModel(opts?: { env?: NodeJS.ProcessEnv; argvModel?: string; cmdModel?: string }): { providerID: string; modelID: string } | null;
/** 模型名册解析（块④）：GET /provider 回包 → 平铺名册（已接/server默认靠前、id 字典序稳定）；形状不认＝error。 */
export function rosterFetchErrorText(e: unknown): string;
export function parseProviderRoster(json: unknown): { models: OcModelOption[]; error: string | null };
/** 模型族错误判定（块④）：session.error 的 name 属 Provider/Model 族 ⇒ 前端出「一键换回默认」出路钮。 */
export function isModelErrorName(name: string): boolean;
/** 模型族错误的整颗判（块二④ 665acae）：isModelErrorName ∨（1.19.5 真形 UnknownError＋模板前缀）。 */
export function isModelErrorShape(name: string, message: string): boolean;
/** abort 收尸（T5 085e952）：挂起 permission 全册 reject——「已停止」后尸卡点了＝查无此卡＝点不动盘子。 */
export function rejectPendingPermissions(opts: {
  post: (url: string, body?: unknown) => Promise<unknown>;
  baseUrl: string;
  sessionId: string;
  pending: Set<string>;
}): Promise<void>;
/** 现场块总帽（块⑤ §11.2）。 */
export const CONTEXT_BLOCK_CAP: number;
/** 工作现场排版（块⑤）：context 对象 → { block, summary } | null（全段缺席 ⇒ null＝prompt 原文照发）。 */
export function formatContextBlock(ctx: unknown): { block: string; summary: string } | null;
/** 上屏模型名：去掉 `vv-custom/` 内部前缀；外 provider 保留可核对身份。 */
export function displayModelName(model: { providerID?: string; modelID?: string } | null): string;
/** 首轮开场白（R667bs：只在新后端会话第一轮念一次）。 */
export const OC_INTRO_TEXT: string;
/** 一轮 ⚙ 读数：模型与工作上下文合并成一行；两段都空＝空串。 */
export function runMetaLine(
  model: { providerID?: string; modelID?: string } | null,
  ctxBlock: { summary?: string } | null,
): string;
/** 看门狗「进展」判定（P2-5②）：true＝这轮在动；心跳/session.status＝false（只证明连接活着）。 */
export function isProgressEvent(type: string): boolean;
export function redactSecrets(text: unknown, secrets: readonly unknown[]): string;
export function shouldForward(type: string): boolean;
/** SSE 模型会话 id 提取与前置过滤；无 id 的全局事件保持旧规则。 */
export function ocEventSessionId(ev: unknown): string;
export function ocEventBelongsToSession(ev: unknown, ocSessionId: string): boolean;
/** prompt 必须匹配 prepared 状态下的前端会话 id 与模型会话 id。 */
export function promptMatchesPreparedRun(
  run: { phase?: string; sessionId?: string; ocSessionId?: string } | null,
  cmd: { sessionId?: unknown; ocSessionId?: unknown },
): boolean;
export function abortTargetsActiveRun(opts: { busy: boolean; activeSessionId: string; targetSessionId: string }): boolean;
export const ABORT_TERMINAL_TIMEOUT_MS: number;
