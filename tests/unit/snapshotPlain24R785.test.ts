import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R785：快照弹窗退回/关闭补 24px 点击地板', () => {
  it('每行「退回这一版」与页脚「关闭」都带 minHeight: 24', () => {
    const s = readFileSync(resolve(process.cwd(), 'src/components/SnapshotDialog.tsx'), 'utf8').replace(/\r\n/g, '\n');
    expect(s).toContain('className="plain" style={{ minHeight: 24, flex: \'none\', whiteSpace: \'nowrap\' }} data-snap-restore');
    expect(s).toContain('className="plain" style={{ minHeight: 24 }} data-snap-close');
  });
});
