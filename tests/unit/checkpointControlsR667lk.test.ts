import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667lk：检查点入口补管辖域', () => {
  it('入口 aria-controls 只在开盖时指向收件箱', () => {
    const dock = readFileSync(resolve(process.cwd(), 'src/app/CheckpointDock.tsx'), 'utf8');
    const inbox = readFileSync(resolve(process.cwd(), 'src/app/CheckpointInbox.tsx'), 'utf8');
    expect(dock).toContain("aria-controls={open ? 'vv-cp-inbox' : undefined}");
    expect(inbox).toContain('id="vv-cp-inbox"');
  });
});
