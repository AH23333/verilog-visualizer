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
export interface AgentConfig { model?: string; apiKey?: string; command?: string; }

interface RunOpts { sessionId: string; prompt: string; cwd: string; extensionPath: string; }

/**
 * R161·agent 走统一调用层（用户令"都听你的"采纳 R3）：claude 原生支持 MCP——生成一份 mcp 配置
 * 指向**随扩展分发的** mcp-server（连本机活编辑器的桥），claude 由此面对 47 颗有闸有账的工具：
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
      'verilog-visualizer': { command: process.env.VV_NODE || 'node', args: [serverPath, '--project', cwd] },
    },
  }, null, 2));
  return ['--mcp-config', file, '--strict-mcp-config'];
}

let current: { backend: AgentBackend; config: AgentConfig } = { backend: 'mock', config: {} };
export function setAgentConfig(backend: AgentBackend, config: AgentConfig): void { current = { backend, config }; }

export function runAgent(opts: RunOpts, onEvent: (e: AgentEvent) => void): void {
  const backend = current.backend;
  const config = current.config;
  const emit = (e: Partial<AgentEvent>) => onEvent({ sessionId: opts.sessionId, ...e } as AgentEvent);

  let cmd: string;
  let args: string[];
  if (backend === 'mock') {
    cmd = config.command || process.execPath;
    args = [path.join(opts.extensionPath, 'scripts', 'mock-agent.mjs'), opts.prompt, opts.cwd];
  } else if (backend === 'aider') {
    cmd = config.command || 'aider';
    const modelFlag = config.model ? ['--model', config.model] : [];
    args = [...modelFlag, '--yes-always', '--no-auto-commits', '--message', opts.prompt];
  } else if (backend === 'claude') {
    cmd = config.command || 'claude';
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
        text: process.env.VV_DISABLE_MCP
          ? t('已按 VV_DISABLE_MCP 摘掉统一调用层桥：本轮 agent 走原生工具，改动不进门禁、不落 .vv/audit。')
          : t('统一调用层桥不在场（mcp-server 未随包）：本轮 agent 走原生工具，改动不进门禁、不落 .vv/audit。'),
      });
    }
    args = ['-p', opts.prompt, '--output-format', 'stream-json', '--permission-mode', 'bypassPermissions',
      ...mcpArgs];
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

  // 子进程按行吐 NDJSON；逐行 JSON.parse 成事件。缓冲跨块换行。
  let buf = '';
  let doneReceived = false;
  const flush = (data: string) => {
    buf += data;
    let idx: number;
    while ((idx = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, idx).trim();
      buf = buf.slice(idx + 1);
      if (!line) continue;
      try {
        const e = JSON.parse(line);
        if (e && e.type === 'done') doneReceived = true;
        emit(e);
      } catch { /* 非 JSON 噪声行忽略 */ }
    }
  };
  child.stdout?.on('data', (d) => flush(d.toString()));
  child.stderr?.on('data', (d) => { const s = d.toString(); if (s.trim()) emit({ type: 'text', text: s }); });
  child.on('error', (e) => emit({ type: 'error', message: e.message }));
  child.on('close', (code) => {
    if (buf.trim()) {
      try {
        const e = JSON.parse(buf.trim());
        if (e && e.type === 'done') doneReceived = true;
        emit(e);
      } catch { /* ignore */ }
    }
    // 终态只发一次：子进程自己发了 done 就不再补；否则由 close 兜底。
    if (!doneReceived) emit({ type: 'done', exitCode: code ?? 0 });
  });
}
