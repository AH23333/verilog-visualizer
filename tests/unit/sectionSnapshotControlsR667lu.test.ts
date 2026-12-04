import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667lu：节头与快照开合补管辖域', () => {
  const read = (p: string) => readFileSync(resolve(process.cwd(), p), 'utf8');

  it('资源树节头只在展开时指向本节树体，树体有对应 id', () => {
    const s = read('src/app/UnifiedTree.tsx');
    expect(s).toContain('aria-controls={open ? `vv-sec-body-${sectionId ?? \'u\'}` : undefined}');
    expect(s).toContain('id={`vv-sec-body-${sectionId ?? \'u\'}`}');
  });

  it('快照入口只在对话框开着时指向对话框，对话框有对应 id', () => {
    expect(read('src/components/SnapshotEntry.tsx')).toContain("aria-controls={dock.open ? 'vv-snapshot-dialog' : undefined}");
    expect(read('src/components/SnapshotDialog.tsx')).toContain('id="vv-snapshot-dialog"');
  });
});
