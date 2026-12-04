import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R707：画布助手运行/确认期不夺焦', () => {
  const source = readFileSync(resolve(process.cwd(), 'src/canvas/ChatPanel.tsx'), 'utf8');

  it('输入框改 readOnly，Enter 发送后焦点留在输入框', () => {
    expect(source).toContain('readOnly={busy || !agentStop.controller.canSend()}');
    expect(source).toContain('aria-disabled={busy || !agentStop.controller.canSend() || undefined}');
    expect(source).not.toContain('disabled={busy || !agentStop.controller.canSend()}');
  });

  it('发送/停止钮改 aria-disabled 且点击短路', () => {
    expect(source).toContain('if (!busy && agentStop.controller.canSend()) void send();');
    expect(source).toContain("if (agentStop.state.phase !== 'confirming') void stopRun();");
  });

  it('后端下拉与 Aider 模型框状态变化仍有闸', () => {
    expect(source).toContain('if (agent && !busy && agentStop.controller.canSend()) void switchBackend(e.target.value);');
    expect(source).toContain('readOnly={busy} aria-disabled={busy || undefined}');
    expect(source).toContain('if (!busy) setModelDraft(e.target.value);');
  });
});
