import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667mb：门台活动栏四钮汉化收口', () => {
  const read = (p: string) => readFileSync(resolve(process.cwd(), p), 'utf8');

  it('四颗钮走 t()，层次词条在英文表', () => {
    const s = read('src/gates/GateHarness.tsx');
    for (const k of ['文件', '部件', '层次', '沙盒']) expect(s).toContain(`t('${k}')`);
    expect(read('src/i18n/en.ts')).toContain("'层次': 'Hierarchy'");
  });
});
