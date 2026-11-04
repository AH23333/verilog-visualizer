// sidecar 导出面的**类型皮**（tests/unit/opencodeBridge.test.ts 的 tsc 需要——sidecar 本体是零依赖
// 运行时 ESM，tsc 不扫它但 import 要声明）。纪律：改 sidecar 导出必同步本皮（tsc 当场抓分岔）；
// ⛔ 在这里写实现／⛔ 另抄一份逻辑——皮只描述形状，形状的对错由 opencodeBridge.test.ts 逐字段钉。

/** AgentEvent 七型的 sidecar 侧形状（与 src/lib/host/agentHost.ts 对齐，⛔ import 它＝把前端链进运行时）。 */
export interface SidecarAgentEvent {
  type: 'text' | 'tool_use' | 'shell' | 'file_edit' | 'error' | 'done' | 'approval' | 'ready' | 'rewound';
  text?: string;
  tool?: string;
  command?: string;
  stdout?: string;
  stderr?: string;
  exitCode?: number;
  path?: string;
  content?: string;
  old?: string;
  message?: string;
  approvalId?: string;
  title?: string;
  pattern?: string;
  facts?: unknown;
  cpId?: number;        // rewound（批②第二块：回滚落定的检查点号）
  userOrdinal?: number; // rewound（会话退到第 N 条用户消息前）
  context?: string;     // error（'revert'＝回滚链路的失败——Rust 靠它清挂账）
  ocSession?: string;   // ready（sidecar 的 server 会话 id——检查点名册「会话已断」判定用）
  resumed?: boolean;    // ready（批②第三块：true＝会话是从 opencode 磁盘存储续回来的）
}

export interface Translator {
  ctx: { sessionId: string };
  translate(ev: unknown): SidecarAgentEvent[];
  flushPending(): SidecarAgentEvent[];
  resetRound(): void;
}

export function makeTranslator(opts?: { rootDir?: string }): Translator;
export const SUMMARY_CAP: number;
export function summarizeToolInput(tool: string, input: unknown): string;
export function tagSession(ev: SidecarAgentEvent, sessionId: string): SidecarAgentEvent & { sessionId: string };
/** 会话回滚定位（批②第二块）：消息列表里第 ordinal 条用户消息（1 基）；不足＝target:null。 */
export function pickRevertUserMessage(
  list: unknown,
  ordinal: number,
): { users: number; target: { info: { id: string; role: string } } | null };
/** 会话恢复选择（批②第三块）：GET /session 列表里挑「本目录最近」；没有＝null（调用方新建）。 */
export function pickResumeSession(
  list: unknown,
  cwd: string,
): { id: string; directory: string; time?: { updated?: number } } | null;
export function parseListening(line: string): string | null;
export function buildOpencodeConfig(opts: { cwd: string; nodeBin: string; mcpBridge: string }): Record<string, unknown>;
export function resolveOpencodeBin(opts: { env?: NodeJS.ProcessEnv; repoRoot: string }): string;
export const DEFAULT_MODEL: string;
export function parseModelId(s: string): { providerID: string; modelID: string } | null;
export function resolveModel(opts?: { env?: NodeJS.ProcessEnv; argvModel?: string; cmdModel?: string }): { providerID: string; modelID: string } | null;
