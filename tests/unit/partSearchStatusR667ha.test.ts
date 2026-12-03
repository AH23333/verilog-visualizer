import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/components/PartSearchDialog.tsx'), 'utf8');

describe('R667ha：部件搜索命中数会被屏读播报', () => {
  it('结果计数行是 polite 状态区', () => {
    expect(src()).toContain('role="status" aria-live="polite"');
  });
});
