import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R747：快照弹窗空态进入 live region', () => {
  it('索引缺失与零版本两处空话都带 role=status', () => {
    const s = readFileSync(resolve(process.cwd(), 'src/components/SnapshotDialog.tsx'), 'utf8').replace(/\r\n/g, '\n');
    expect((s.match(/data-snap-empty role="status"/g) ?? []).length).toBe(2);
  });
});
