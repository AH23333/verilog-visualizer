import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667wo：输出日志区可键盘聚焦滚动', () => {
  const tsx = readFileSync(resolve(process.cwd(), 'src/app/BottomPanel.tsx'), 'utf8');
  const css = readFileSync(resolve(process.cwd(), 'src/app/ide.css'), 'utf8');

  it('输出 tabpanel 带 tabIndex=0，且有可见焦点环', () => {
    expect(tsx).toContain('id="vv-bp-output-body" aria-labelledby="vv-bp-tab-output" ref={outBodyRef}');
    expect(tsx).toContain('tabIndex={0}');
    expect(css).toContain('.vv-bp-body:focus-visible { outline: 2px solid var(--ide-accent, #4daafc); outline-offset: -2px; }');
  });
});
