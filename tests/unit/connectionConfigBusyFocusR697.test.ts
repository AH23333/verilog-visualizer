import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R697：连接配置测试/保存忙碌期不夺焦', () => {
  const source = readFileSync(resolve(process.cwd(), 'src/app/AgentConnectionConfig.tsx'), 'utf8');

  it('两颗按钮用 aria-disabled，不挂原生 disabled', () => {
    const at = source.indexOf('data-workbench-ai-connection-test=');
    const block = source.slice(at, source.indexOf('data-workbench-ai-connection-save-status'));
    expect(block).toContain('aria-disabled={controlsDisabled || clearPending || (custom && !draft.baseUrl.trim()) || undefined}');
    expect(block).toContain('aria-disabled={controlsDisabled || undefined}');
    expect(block).not.toContain('disabled={controlsDisabled}');
    expect(block).not.toContain('disabled={controlsDisabled || (custom && !draft.baseUrl.trim())}');
  });

  it('内部 busyRef 闸仍在，aria 态不会重复发起', () => {
    expect(source).toContain('if (disabled || clearPending || busyRef.current || (custom && !draft.baseUrl.trim())) return;');
    expect(source).toContain('if (disabled || busyRef.current) return;');
    expect(source).toContain("button[aria-disabled='true']");
  });
});
