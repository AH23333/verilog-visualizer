import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/components/SnapshotDialog.tsx'), 'utf8');

describe('R667hm：快照清单错误/加载可被屏读播报', () => {
  it('错误是 alert，加载是 polite 状态区', () => {
    const s = src();
    expect(s).toContain('data-snap-error role="alert"');
    expect(s).toContain('data-snap-loading role="status" aria-live="polite"');
  });
});
