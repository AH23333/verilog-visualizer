import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R763：首页设置出处/未识别提示进入 live region', () => {
  it('cfgLine 异步落到页面时被播报', () => {
    const s = readFileSync(resolve(process.cwd(), 'src/app/Home.tsx'), 'utf8').replace(/\r\n/g, '\n');
    expect(s).toContain('data-home-config role="status" aria-live="polite"');
  });
});
