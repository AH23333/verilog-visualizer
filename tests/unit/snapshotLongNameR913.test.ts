import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const src = readFileSync(resolve(process.cwd(), 'src/components/SnapshotDialog.tsx'), 'utf8').replace(/\r\n/g, '\n');

describe('R913：快照弹窗长档名横向溢出', () => {
  it('档名单行省略、全名走 title，不再撑宽面板', () => {
    expect(src).toContain('data-snap-doc');
    expect(src).toContain('title={docName}');
    expect(src).toContain("overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap'");
  });
});
