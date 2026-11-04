// sidecar 导出面的**类型皮**（tests/unit/opencodeBridge.test.ts 的 tsc 需要——sidecar 本体是零依赖
// 运行时 ESM，tsc 不扫它但 import 要声明）。纪律：改 sidecar 导出必同步本皮（tsc 当场抓分岔）；
// ⛔ 在这里写实现／⛔ 另抄一份逻辑——皮只描述形状，形状的对错由 opencodeBridge.test.ts 逐字段钉。

/** AgentEvent 七型的 sidecar 侧形状（与 src/lib/host/agentHost.ts 对齐，⛔ import 它＝把前端链进运行时）。 */
export interface SidecarAgentEvent {
  type: 'text' | 'tool_use' | 'shell' | 'file_edit' | 'error' | 'done' | 'approval' | 'ready';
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
export function parseListening(line: string): string | null;
export function buildOpencodeConfig(opts: { cwd: string; nodeBin: string; mcpBridge: string }): Record<string, unknown>;
export function resolveOpencodeBin(opts: { env?: NodeJS.ProcessEnv; repoRoot: string }): string;
export const DEFAULT_MODEL: string;
export function parseModelId(s: string): { providerID: string; modelID: string } | null;
export function resolveModel(opts?: { env?: NodeJS.ProcessEnv; argvModel?: string; cmdModel?: string }): { providerID: string; modelID: string } | null;
