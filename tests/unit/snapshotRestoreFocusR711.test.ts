import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = readFileSync(resolve(process.cwd(), 'src/components/SnapshotDialog.tsx'), 'utf8').replace(/\r\n/g, '\n');

describe('R711：快照退回钮忙碌期保留焦点', () => {
  it('退回钮改 aria-disabled，退回落盘期间点击短路', () => {
    expect(src).toContain('data-snap-restore={String(v.seq)} aria-disabled={busySeq !== null || undefined}');
    expect(src).toContain('if (busySeq === null) onRestore(v.seq);');
    expect(src).not.toContain('disabled={busySeq !== null}');
  });
});
