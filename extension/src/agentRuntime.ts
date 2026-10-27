/**
 * agent 运行时：在宿主后端（Extension Host / 未来 Tauri Rust）spawn 一个现成 coding agent 子进程，
 * 把它流式吐出的 NDJSON 事件解析成 AgentEvent 回传。
 *
 * 这是「可插拔双后端」的落地点：mock（默认，extension/scripts/mock-agent.mjs，免依赖可演示）/ aider / claude。
 * 本文件⛔ 依赖 vscode（保持可被 Node 单测）：cwd/命令由调用方（dispatch）按 context 算好传进来。
 */
import { t } from './i18n';   // R161 差闸抓出：这两颗 error 会上 ChatPanel——可见面
import { spawn, type ChildProcess } from 'child_process';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { availabilityRows, backendRow, type AgentAvailabilityRow } from '../../shared/agentBackends';
import { MAX_LINE, frameLines } from '../../shared/lineFraming';   // R270／#186：分帧与单行帽的一颗主人（与命名管道那条同一颗）

export type AgentEventType = 'text' | 'tool_use' | 'shell' | 'file_edit' | 'error' | 'done';
export interface AgentEvent {
  sessionId: string;
  type: AgentEventType;
  text?: string;
  tool?: string;
  command?: string;
  stdout?: string;
  stderr?: string;
  exitCode?: number;
  path?: string;
  content?: string;
  message?: string;
}

export type AgentBackend = 'mock' | 'aider' | 'claude';
/**
 * ⚠ 这里**没有** `command`（R200／#139 摘掉的，两壳同一刀）：那颗原本能原样进 `spawn()` 的可执行位，
 * 等于让任何能发 RPC 的页面把"跑哪颗程序"交进来。桌面壳⛔ "工作区信任"那颗概念可借的力气，
 * 所以正这条路直接关掉：可执行文件＝固定表，换路径走机器本地环境变量（`VV_NODE`／`VV_AIDER_BIN`／`VV_CLAUDE_BIN`）。
 */
export interface AgentConfig { model?: string; apiKey?: string; permissionMode?: string; }

/** 后端 → 可执行文件（表定死；覆盖只走 env）。桌面 `agent.rs::executable_for` 是同一张表，等式由 tauriMirror 钉。 */
export function backendExecutable(backend: AgentBackend, env: NodeJS.ProcessEnv = process.env): string {
  const key = backend === 'aider' ? 'VV_AIDER_BIN' : backend === 'claude' ? 'VV_CLAUDE_BIN' : 'VV_NODE';
  const fallback = backend === 'aider' ? 'aider' : backend === 'claude' ? 'claude' : 'node';
  const v = (env[key] ?? '').trim();
  return v !== '' ? v : fallback;
}

/** `--permission-mode` 认得的档位（2026-10-22 现读官方 docs/en/permission-modes 那一页的名单）。
 *  ⚠ 这份名单**随 CLI 版本漂**（现读 GitHub anthropics/claude-code#54080：不同版本 `--permission-mode` 的 choice 集不同）
 *  ⇒ ⛔ 在这里"猜应该还有哪一档"；名单外的字符串一律回落 `default` 并上屏说一句。
 *  把一颗拼错变成"整轮 agent 起不来"是更坏的形状（用户只会认为产品坏了），而默默收下拼错＝那道闸不存在。 */
export const PERMISSION_MODES = ['default', 'acceptEdits', 'plan', 'auto', 'dontAsk', 'bypassPermissions'] as const;

/** 有闸姿态下摘掉的原生工具面。⚠ `--disallowedTools` 收的是**空格分隔的一串 token**（现读 docs/en/cli-reference 的用法行
 *  `--disallowedTools "Edit" "*"`），⛔ 拼成 `'Edit,Write'` 一坨交出去——那会被当成**一颗**⛔ 存在的工具名，
 *  一条都不命中＝看起来收窄了而⛔ 收窄（fail-open，正是 §4#13 那句话里"无工具面收窄"的另一副脸）。 */
export const NATIVE_WRITE_TOOLS = ['Edit', 'MultiEdit', 'Write', 'NotebookEdit', 'Bash'];

export interface AgentPosture {
  backend: AgentBackend;
  mode: string;           // 真交给 CLI 的那一档（仅 claude 有意义）
  requested: string;      // 配置里那颗原文（⛔ 认识时也留着，那句话要说得出用户写了什么）
  unknown: boolean;       // 档位⛔ 在名单里 ⇒ 已回落
  nativeTools: boolean;   // 这一路 agent 手上有没有原生读写面（mock＝无）
  gated: boolean;         // true＝本轮摘原生写面，写只能走统一调用层（有闸有账）
}

/** 这一轮 agent 到底被给了多大面——**唯一的一份判据**（`dispatch.ts` 落账那句与这里拼 argv 用的是同一颗函数，
 *  ⛔ 两处各算一次＝屏幕上说的与账上记的对不上）。 */
export function agentPosture(backend: AgentBackend, config: AgentConfig): AgentPosture {
  const requested = String(config.permissionMode ?? 'default');
  const known = (PERMISSION_MODES as readonly string[]).includes(requested);
  const mode = known ? requested : 'default';
  if (backend === 'claude') return { backend, mode, requested, unknown: !known, nativeTools: true, gated: mode !== 'bypassPermissions' };
  // aider 那颗 `--yes-always` 就是"改动全部自动同意"，且它⛔ 接我们的桥 ⇒ 天生无闸（gated:false 如实）
  if (backend === 'aider') return { backend, mode: '--yes-always', requested, unknown: !known, nativeTools: true, gated: false };
  return { backend, mode: 'n/a', requested, unknown: false, nativeTools: false, gated: true };
}

interface RunOpts { sessionId: string; prompt: string; cwd: string; extensionPath: string; }

/**
 * R161·agent 走统一调用层（用户令"都听你的"采纳 R3）：claude 原生支持 MCP——生成一份 mcp 配置
 * 指向**随扩展分发的** mcp-server（连本机活编辑器的桥），claude 由此面对一整套有闸有账的工具（名单与颗数一律由 `sys.listTools` 现报，⛔ 在这里抄数）：
 * 权限面闸/授权档案/HITL/审计账/绑定表纪律全复用，⛔ 让模型绕过纪律裸改工程文件。
 * --strict-mcp-config 只认这一份，⛔ 顺带加载用户全局 mcp 污染环境。
 * mcp-server 不在场（旧包/未同步）＝回退无桥——console 是开发面不上屏（可见面上屏串归差闸管）。
 */
export function buildClaudeMcpArgs(cwd: string, serverPath: string, tmpDir: string = os.tmpdir()): string[] {
  if (!fs.existsSync(serverPath)) {
    console.warn(`[vv-agent] mcp-server 不在场（${serverPath}），claude 将以无桥裸模式运行`);
    return [];
  }  const file = path.join(tmpDir, `vv-claude-mcp-${process.pid}.json`);
  fs.writeFileSync(file, JSON.stringify({
    mcpServers: {
      'verilog-visualizer': { command: backendExecutable('mock'), args: [serverPath, '--project', cwd] },
    },
  }, null, 2));
  return ['--mcp-config', file, '--strict-mcp-config'];
}

let current: { backend: AgentBackend; config: AgentConfig } = { backend: 'mock', config: {} };
export function setAgentConfig(backend: AgentBackend, config: AgentConfig): void { current = { backend, config }; }

/** 当前后端与配置（`dispatch.ts` 在 agentRun 落账那句要用它算同一份 posture——⛔ 让账上记的与 argv 里拼的是两副判断）。 */
export function getAgentState(): { backend: AgentBackend; config: AgentConfig } { return current; }

/**
 * 把设置里点名的那颗后端落到运行期（R200／#115 后半：那颗键⛔ 是"写了没人吃"的第四颗——#121／#136 那一族）。
 * 交进来的原值＝`vscode.workspace.getConfiguration('verilogViz').get('agent.backend')`；
 * 认不到（拼错／缺席／非字符串）一律**不动**当前那颗——"没认"那句话由 `getConfig` 的 `ignored` 出口上屏，
 * ⛔ 在这里静默折回 mock（屏幕上那句"谁在答"就成假话）。名单主人＝`shared/agentBackends.json`。
 */
export function applyBackendFromSettings(raw: unknown): { applied: boolean; backend: AgentBackend } {
  const id = typeof raw === 'string' ? raw : '';
  const row = backendRow(id);
  if (!row) return { applied: false, backend: current.backend };
  // 那颗键只管"谁在答"：model／apiKey／permissionMode 留给面板那一次 configure（⛔ 一次改设置就把密钥抹平）
  current = { backend: id as AgentBackend, config: current.config };
  return { applied: true, backend: current.backend };
}

/**
 * 现在哪颗后端在答 ＋ 这台机器跑得动哪几颗（R200／#115：面板那句"AI 助手"从此有真值可念）。
 * 名册与判据都住 `shared/agentBackends.ts`——桌面 `agent.rs::readout` 吃**同一份** JSON、跑同一批
 * `availabilityCases`（等式两头各有一把尺：cargo `backend_availability_matches_the_shared_owner` ＋ vitest `agentBackends`）。
 * ⚠ 这里⛔ spawn 进程探路：这颗读数经 `status` 出口交回，而 `status` 每读必进账（§9.5），
 *    一次探测＝灌一行账，打包壳还可能弹控制台——所以只看"PATH 目录里有没有那个文件名"。
 * ⚠ `exists` 与 Rust 的 `Path::exists` 同口径（目录也算"在"）：宁可两壳一样钝，也⛔ 一样精而不同。
 */
export function agentReadout(env: NodeJS.ProcessEnv = process.env, isWindows: boolean = process.platform === 'win32'): {
  backend: AgentBackend; model: string | null; apiKeyPresent: boolean; rows: AgentAvailabilityRow[];
} {
  return {
    backend: current.backend,
    model: current.config.model ?? null,
    apiKeyPresent: (current.config.apiKey ?? '').trim() !== '',
    rows: availabilityRows(env, env.PATH, (p) => fs.existsSync(p), isWindows),
  };
}

/** claude 那一路的 argv（收成一颗纯函数＝证人能直接问"交出去的是哪几颗 token"，⛔ 必真起一颗外部进程才看得见）。
 *  ⚠ `--disallowedTools` 后面**一颗工具名一个 token**（官方用法行 `--disallowedTools "Edit" "*"`）：
 *  把五颗拼成 `'Edit,MultiEdit,…'` 一坨交出去，那会被当成一颗⛔ 存在的工具名＝一条都不命中＝看起来收窄了而⛔ 收窄。 */
export function claudeArgs(prompt: string, posture: AgentPosture, mcpArgs: string[]): string[] {
  const a = ['-p', prompt, '--output-format', 'stream-json', '--permission-mode', posture.mode];
  if (posture.gated) a.push('--disallowedTools', ...NATIVE_WRITE_TOOLS);
  return [...a, ...mcpArgs];
}

export function runAgent(opts: RunOpts, onEvent: (e: AgentEvent) => void): void {
  const backend = current.backend;
  const config = current.config;
  const emit = (e: Partial<AgentEvent>) => onEvent({ sessionId: opts.sessionId, ...e } as AgentEvent);

  const posture = agentPosture(backend, config);
  let cmd: string;
  let args: string[];
  if (backend === 'mock') {
    cmd = process.execPath;   // ⛔ 用线上来的一颗（#139）：mock 跑的是自家打包脚本，宿主自己的运行时最准
    args = [path.join(opts.extensionPath, 'scripts', 'mock-agent.mjs'), opts.prompt, opts.cwd];
  } else if (backend === 'aider') {
    // R188（§4#13）：这一路⛔ 我们的闸，也说给用户听——旧行为是安静地 spawn 一颗"改动全自动接受"的进程。
    emit({ type: 'text', text: t('aider 后端本轮走 --yes-always：文件改动自动接受，⛔ 经统一调用层的四道闸，也不落 .vv/audit 账。') });
    cmd = backendExecutable('aider');
    const modelFlag = config.model ? ['--model', config.model] : [];
    args = [...modelFlag, '--yes-always', '--no-auto-commits', '--message', opts.prompt];
  } else if (backend === 'claude') {
    cmd = backendExecutable('claude');
    // 桥默认可用（server 在场就挂闸上账），env 可 VV_DISABLE_MCP=1 摘桥对比行为
    const mcpArgs = process.env.VV_DISABLE_MCP ? []
      : buildClaudeMcpArgs(opts.cwd, path.join(opts.extensionPath, 'mcp', 'mcp-server.cjs'));
    // 摘桥/桥不在场＝claude 只剩原生工具（无闸无账）。这一句**必须上屏**：
    // 旧行为只在 console 留痕（`buildClaudeMcpArgs` 那句 warn），用户与面板都看不见，
    // 于是"agent 走的是有闸有账的统一调用层"这句话在桥缺席时就成了假安全（PRODUCT_FORM §4#13/#14 同族）。
    if (!mcpArgs.length) {
      // ⚠ 两颗 `t('字面量')` 各写一次：i18n 完备闸扫的是 `t('…')` 的字面量使用点，
      //   把三元塞进 `t(cond ? 'A' : 'B')` 里，两颗键就都成了"表里有、没人用"的孤儿（当场红给我看过）。
      emit({
        type: 'text',
        text: posture.gated
          ? t('统一调用层桥不在场（mcp-server 未随包），且本轮已收窄原生写面：这一轮 agent 只能读，⛔ 改得了文件。')
          : process.env.VV_DISABLE_MCP
            ? t('已按 VV_DISABLE_MCP 摘掉统一调用层桥：本轮 agent 走原生工具，改动不进门禁、不落 .vv/audit。')
            : t('统一调用层桥不在场（mcp-server 未随包）：本轮 agent 走原生工具，改动不进门禁、不落 .vv/audit。'),
      });
    }
    // R188（§4#13 那颗安全账）：默认档位＝`default`。⛔ 再一路 `bypassPermissions`——那一档按官方说法
    // "skips all safety checks"，而 -p（无头）里没人能答允：等于把这四道闸与账整个绕过去，账上还看不出来。
    // 有闸姿态额外摘掉原生写面：写只能经 MCP 桥发，才吃得到闸与账（`--disallowedTools` 一颗一个 token）。
    if (posture.unknown) {
      emit({ type: 'text', text: t('permissionMode:{requested} ⛔ 在 Claude Code 认得的档位名单里（现读：{list}）；本轮按 {mode} 起。', { requested: posture.requested, list: PERMISSION_MODES.join(' / '), mode: posture.mode }) });
    }
    emit({
      type: 'text',
      text: posture.gated
        ? t('本轮已收窄 agent 的原生写面（Edit／Write／NotebookEdit／Bash 一律拒绝）：要改文件请走统一调用层＝有闸有账。')
        : t('⚠ 本轮 agent 以 bypassPermissions 运行：原生工具不做任何安全确认，改动绕开统一调用层的四道闸，也⛔ 进 .vv/audit 那本账。'),
    });
    args = claudeArgs(opts.prompt, posture, mcpArgs);
    if (config.apiKey) (process.env as Record<string, string>).ANTHROPIC_API_KEY = config.apiKey;
  } else {
    emit({ type: 'error', message: t('未知 agent 后端：{backend}', { backend }) });
    return;
  }

  let child: ChildProcess;
  try {
    child = spawn(cmd, args, { cwd: opts.cwd, env: { ...process.env }, stdio: ['ignore', 'pipe', 'pipe'] });
  } catch (e) {
    emit({ type: 'error', message: t('启动 agent 失败：{reason}', { reason: (e as Error).message }) });
    return;
  }

  // 子进程按行吐 NDJSON；逐行 JSON.parse 成事件。⚠ 缓冲攒**字节**（R270／#186）：旧形＝每来一块就
  // `d.toString()` 整块解码再拼字符串——一颗中文（3 字节）被两块写切开＝两边各一个 U+FFFD＝agent 的中文
  // 正文带着坏字上屏，而这一路⛔ 过命名管道那把 `byteUnits` 尺的射程（同一族第三个方向）。
  // 主人＝`shared/lineFraming.ts`，与扩展壳那条命名管道吃同一颗（⛔ 第二份实现）。
  const outState = { pending: Buffer.alloc(0) };
  const errState = { pending: Buffer.alloc(0) };
  let doneReceived = false;
  const consume = (lines: string[]) => {
    for (const raw of lines) {
      const line = raw.trim();
      if (!line) continue;
      try {
        const e = JSON.parse(line);
        if (e && e.type === 'done') doneReceived = true;
        emit(e);
      } catch { /* 非 JSON 噪声行忽略 */ }
    }
  };
  child.stdout?.on('data', (d: Buffer) => {
    const lines = frameLines(outState, d);
    if (lines === null) {
      child.kill();
      emit({ type: 'error', message: t('agent 后端交回的一行超出 {cap} 字节帽，已掐断这一路。', { cap: MAX_LINE }) });
      return;
    }
    consume(lines);
  });
  child.stderr?.on('data', (d: Buffer) => {
    const lines = frameLines(errState, d);
    if (lines === null) { errState.pending = Buffer.alloc(0); return; }
    for (const s of lines) if (s.trim()) emit({ type: 'text', text: s });
  });
  child.on('error', (e) => emit({ type: 'error', message: e.message }));
  child.on('close', (code) => {
    // 尾上那一截没带换行的也要说出来（旧形同样做，本批改的只是缓冲的单位）
    const tail = outState.pending.toString('utf8').trim();
    if (tail) {
      try {
        const e = JSON.parse(tail);
        if (e && e.type === 'done') doneReceived = true;
        emit(e);
      } catch { /* ignore */ }
    }
    const errTail = errState.pending.toString('utf8');
    if (errTail.trim()) emit({ type: 'text', text: errTail });
    // 终态只发一次：子进程自己发了 done 就不再补；否则由 close 兜底。
    if (!doneReceived) emit({ type: 'done', exitCode: code ?? 0 });
  });
}
