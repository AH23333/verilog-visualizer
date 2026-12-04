import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R702：会话操作菜单/确认取消忙碌不夺焦', () => {
  const source = readFileSync(resolve(process.cwd(), 'src/app/AIPanel.tsx'), 'utf8');

  it('分叉菜单项改 aria-disabled，无历史时点击不进确认', () => {
    expect(source).toContain('aria-disabled={!bound || undefined}');
    expect(source).toContain('onClick={() => { if (bound) setPanel(\'fork\'); }}');
    expect(source).not.toContain('disabled={!bound}');
  });

  it('菜单环跳过 aria-disabled 项', () => {
    expect(source).toContain(':not([disabled]):not([aria-disabled="true"])');
  });

  it('确认取消钮改 aria-disabled，提交期不关窗', () => {
    expect(source).toContain('data-workbench-ai-thread-mutation-cancel="" autoFocus aria-disabled={submitting || busy || undefined}');
    expect(source).toContain('if (!submitting && !busy) closePanel();');
  });
});
