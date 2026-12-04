import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R818：浅色主题未激活分组的 tab 文字补足对比', () => {
  const css = (): string => readFileSync(resolve(process.cwd(), 'src/app/ide.css'), 'utf8').replace(/\r\n/g, '\n');

  it('inactive group 的两种 tab 前景都吃 chrome-muted', () => {
    expect(css()).toContain('--dv-inactivegroup-visiblepanel-tab-color: var(--ide-chrome-muted);');
    expect(css()).toContain('--dv-inactivegroup-hiddenpanel-tab-color: var(--ide-chrome-muted);');
    expect(css()).not.toContain('--dv-inactivegroup-visiblepanel-tab-color: var(--ide-chrome-inactive);');
  });
});
