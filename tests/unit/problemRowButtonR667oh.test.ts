import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667oh：问题行主操作改原生按钮，复制钮不再嵌进 role=button', () => {
  const src = readFileSync(resolve(process.cwd(), 'src/app/BottomPanel.tsx'), 'utf8');
  const css = readFileSync(resolve(process.cwd(), 'src/app/ide.css'), 'utf8');

  it('行是 li 容器，主操作按钮与复制按钮同级', () => {
    const i = src.indexOf('className="vv-bp-row"');
    expect(i).toBeGreaterThan(-1);
    const block = src.slice(i, i + 2200);
    expect(block).not.toContain('role="button"');
    expect(block).toContain('className="vv-bp-row-main" data-workbench-panel-row');
    expect(block.indexOf('</button>')).toBeLessThan(block.indexOf('data-workbench-problem-copy'));
  });

  it('主按钮铺满行且焦点环落在 li 上', () => {
    expect(css).toContain('.vv-bp-row-main {');
    expect(css).toContain('.vv-bp-row:focus, .vv-bp-row:focus-within');
  });
});
