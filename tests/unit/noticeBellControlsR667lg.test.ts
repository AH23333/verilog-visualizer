import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667lg：通知铃铛补管辖域', () => {
  it('铃铛 aria-controls 只在开盖时指向面板', () => {
    const s = readFileSync(resolve(process.cwd(), 'src/app/StatusBar.tsx'), 'utf8');
    expect(s).toContain("aria-controls={open ? 'vv-notice-center' : undefined}");
    expect(s).toContain('id="vv-notice-center"');
  });
});
