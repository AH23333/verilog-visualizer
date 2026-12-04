import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R744：底部面板空态进入 live region', () => {
  const src = (): string => readFileSync(resolve(process.cwd(), 'src/app/BottomPanel.tsx'), 'utf8').replace(/\r\n/g, '\n');

  it('问题空态、过滤空态、输出空态三处都带 role=status', () => {
    const s = src();
    expect(s).toContain('data-workbench-panel-empty role="status"');
    expect(s).toContain('data-workbench-panel-empty-filtered role="status"');
    expect((s.match(/data-workbench-panel-empty role="status"/g) ?? []).length).toBe(2);
  });
});
