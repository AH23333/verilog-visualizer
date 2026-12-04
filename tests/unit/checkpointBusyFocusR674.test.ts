import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R674：检查点回滚按钮忙碌期不夺焦', () => {
  const source = readFileSync(resolve(process.cwd(), 'src/app/CheckpointInbox.tsx'), 'utf8');
  const at = source.indexOf('data-vv-cp-rewind={`${c.id}:session`}');
  const block = source.slice(at, at + 1900);

  it('三颗回滚钮都用 aria-disabled，不用原生 disabled', () => {
    expect((block.match(/aria-disabled=/g) ?? []).length).toBe(3);
    expect(block).not.toContain(' disabled={busyId !== null');
  });

  it('锁定期点击短路，焦点留在原按钮', () => {
    expect(block).toContain('if (busyId === null && canSession) onRewind(c.id, \'session\')');
    expect(block).toContain('if (busyId === null && canCode) onRewind(c.id, \'code\')');
    expect(block).toContain('if (busyId === null && canSession && canCode) onRewind(c.id, \'both\')');
  });
});
