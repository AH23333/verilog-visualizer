import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R1017：窄档状态栏计数只许视觉收起，不许踢出无障碍树', () => {
  const css = readFileSync(resolve(process.cwd(), 'src/app/ide.css'), 'utf8').replace(/\r\n/g, '\n');
  const start = css.indexOf('@media (max-width: 420px) {');
  const block = css.slice(start, css.indexOf('}', start) + 1);

  it('420 及以下不用 display:none，改 1×1 裁切', () => {
    expect(start).toBeGreaterThan(-1);
    expect(block).not.toContain('display: none');
    expect(block).toContain('position: absolute');
    expect(block).toContain('width: 1px');
    expect(block).toContain('height: 1px');
    expect(block).toContain('clip: rect(0, 0, 0, 0)');
    expect(block).toContain('white-space: nowrap');
  });

  it('读屏状态节点仍带 role=status', () => {
    const shell = readFileSync(resolve(process.cwd(), 'src/app/IdeShell.tsx'), 'utf8').replace(/\r\n/g, '\n');
    expect(shell).toContain('<span role="status" data-workbench-status-counts>');
  });
});
