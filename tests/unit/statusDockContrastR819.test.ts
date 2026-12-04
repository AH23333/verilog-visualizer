import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R819：浅色主题运行角标不再被 85% 透明度压灰', () => {
  const s = (): string => readFileSync(resolve(process.cwd(), 'src/lib/host/statusDock.ts'), 'utf8').replace(/\r\n/g, '\n');

  it('两态样式都不再挂 opacity:.85', () => {
    expect(s()).not.toContain('opacity:.85');
    expect(s()).toContain('pointer-events:none;user-select:none');
  });
});
