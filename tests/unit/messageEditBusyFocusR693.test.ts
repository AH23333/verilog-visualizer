import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R693：消息编辑取消/保存忙碌期不夺焦', () => {
  const source = readFileSync(resolve(process.cwd(), 'src/app/AIPanel.tsx'), 'utf8');

  it('取消与保存都用 aria-disabled，不挂原生 disabled', () => {
    const at = source.indexOf('data-workbench-ai-message-edit-cancel');
    const block = source.slice(at, source.indexOf('data-workbench-ai-message-edit-save') + 420);
    expect(block).toContain('aria-disabled={branch?.busy || undefined}');
    expect(block).toContain('aria-disabled={branch?.busy || unchanged || undefined}');
    expect(block).not.toContain('disabled={branch?.busy}');
    expect(block).not.toContain('disabled={branch?.busy || unchanged}');
  });

  it('忙碌时两颗点击都短路，避免 aria-disabled 后仍触发', () => {
    expect(source).toContain('if (!branch?.busy) cancelEdit();');
    expect(source).toContain('if (unchanged || !branch || branch.busy) return;');
  });
});
