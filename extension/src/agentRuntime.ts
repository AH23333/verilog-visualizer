/**
 * agent 运行时：在宿主后端（Extension Host / 未来 Tauri Rust）spawn 一个现成 coding agent 子进程，
 * 把它流式吐出的 NDJSON 事件解析成 AgentEvent 回传。
 *
 * 这是「可插拔双后端」的落地点：mock（默认，extension/scripts/mock-agent.mjs，免依赖可演示）/ aider / claude。
 * 本文件⛔ 依赖 vscode（保持可被 Node 单测）：cwd/命令由调用方（dispatch）按 context 算好传进来。
 */
import { t } from './i18n';   // R161 差闸抓出：这两颗 error 会上 ChatPanel——可见面
import { spawn, type ChildProcess } from 'child_process';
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
    args = ['-p', opts.prompt, '--output-format', 'stream-json', '--permission-mode', 'bypassPermissions'];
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
