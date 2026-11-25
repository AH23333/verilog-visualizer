import { describe, it, expect, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

vi.mock('../../src/i18n', () => ({ t: vi.fn((key: string) => key) }));
vi.mock('../../src/lib/host/approvalClient', () => ({
  claimApprovalSurface: vi.fn(),
  onApprovalSettled: () => () => {},
  subscribeInlineApprovals: () => () => {},
  getInlineApprovalSnapshot: () => [],
  subscribeApprovalSurface: () => () => {},
  getApprovalSurfaceSnapshot: () => 'chatpanel',
}));

import { AgentToolCard } from '../../src/app/AgentToolCard';
import { applyChatToolEvent, settlePendingChatTools, type Msg } from '../../src/canvas/ChatPanel';
import type { AgentEvent } from '../../src/lib/host/agentHost';

const event = (value: Partial<AgentEvent> & Pick<AgentEvent, 'type'>): AgentEvent => ({ sessionId: 's', ...value });

describe('Agent 消息流：工具卡默认紧凑', () => {
  it('默认只渲染单行摘要，完整输出不挂载', () => {
    const html = renderToStaticMarkup(createElement(AgentToolCard, {
      toolName: 'shell',
      args: { command: 'pnpm test' },
      result: { stdout: 'FULL-OUTPUT-MUST-NOT-RENDER', exitCode: 0 },
    }));
    expect(html).toContain('aria-expanded="false"');
    expect(html).toContain('data-workbench-ai-expand');
    expect(html).toContain('pnpm test');
    expect(html).toContain('已完成');
    expect(html).not.toContain('FULL-OUTPUT-MUST-NOT-RENDER');
    expect(html).not.toContain('data-workbench-ai-tool-detail');
  });
});

describe('Agent 消息流：MCP 工具卡不重复工具名', () => {
  it('command 等于工具名时只渲染一次（标签 + data 属性），不再当摘要回显第二遍', () => {
    const name = 'compile.compileAndShow';
    const html = renderToStaticMarkup(createElement(AgentToolCard, {
      toolName: name,
      args: { command: name },
      result: { stdout: 'graph-ok', exitCode: 0 },
    }));
    // 去重生效：name 仅出现在 data-workbench-ai-tool 与标签 span 各一次＝2；
    // 若回归（摘要再回显一遍）会变成 4（多出摘要文本 + 摘要 title）。
    expect(html.split(name).length - 1).toBe(2);
    expect(html).not.toContain(`title="${name}"`);
  });

  it('普通命令卡仍显示命令摘要，不被去重误伤', () => {
    const html = renderToStaticMarkup(createElement(AgentToolCard, {
      toolName: 'shell',
      args: { command: 'ls -la' },
      result: { stdout: 'x', exitCode: 0 },
    }));
    expect(html).toContain('执行命令');
    expect(html).toContain('ls -la');
  });
});

describe('Agent 消息流：ChatPanel 工具事件配对', () => {
  it('toolCallId 回填对应在途卡，结果与 pending 状态同时落地', () => {
    const pending = applyChatToolEvent([], event({ type: 'tool_use', tool: 'bash', toolCallId: 'c1', command: 'make' }));
    const done = applyChatToolEvent(pending, event({ type: 'shell', toolCallId: 'c1', command: 'make', stdout: 'ok', exitCode: 0 }));
    expect(done).toHaveLength(1);
    expect(done[0]).toMatchObject({ kind: 'tool', toolName: 'shell', pending: false, result: { stdout: 'ok', exitCode: 0 } });
  });

  it('同命令并发按 id 分开，绝不互相收口', () => {
    let log = applyChatToolEvent([], event({ type: 'tool_use', tool: 'bash', toolCallId: 'a', command: 'make' }));
    log = applyChatToolEvent(log, event({ type: 'tool_use', tool: 'bash', toolCallId: 'b', command: 'make' }));
    log = applyChatToolEvent(log, event({ type: 'shell', toolCallId: 'b', command: 'make', stdout: 'B', exitCode: 0 }));
    expect(log[0].pending).toBe(true);
    expect(log[1].result?.stdout).toBe('B');
  });

  it('旧 mock/Claude 无 id shell 才按命令回填', () => {
    const pending = applyChatToolEvent([], event({ type: 'tool_use', tool: 'bash', command: 'make test' }));
    const done = applyChatToolEvent(pending, event({ type: 'shell', command: 'make test', stdout: 'ok', exitCode: 0 }));
    expect(done).toHaveLength(1);
    expect(done[0].pending).toBe(false);
  });

  it('file_edit 带 id 时回填并带上全文/旧文', () => {
    const pending = applyChatToolEvent([], event({ type: 'tool_use', tool: 'edit', toolCallId: 'e1' }));
    const done = applyChatToolEvent(pending, event({ type: 'file_edit', toolCallId: 'e1', path: 'top.v', old: 'old', content: 'new' }));
    expect(done).toHaveLength(1);
    expect(done[0]).toMatchObject({ toolName: 'file_edit', path: 'top.v', pending: false, result: { old: 'old', content: 'new' } });
  });

  it('轮终无结果的在途卡就地收口，不再永远运行中', () => {
    const log: Msg[] = [{ role: 'agent', kind: 'tool', text: '', toolName: 'bash', pending: true }];
    const done = settlePendingChatTools(log);
    expect(done[0].pending).toBe(false);
    expect(done[0].result?.why).toBe('这一轮在结果回来前就结束了。');
    expect(log[0].pending).toBe(true);
  });
});
