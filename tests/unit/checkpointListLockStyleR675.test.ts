import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R675：检查点册子有列表语义，锁定态看起来也锁了', () => {
  const source = readFileSync(resolve(process.cwd(), 'src/app/CheckpointInbox.tsx'), 'utf8');
  const at = source.indexOf('data-vv-cp-rows');
  const block = source.slice(at, at + 2600);

  it('名册是 list，每行是 listitem', () => {
    expect(block).toContain('role="list"');
    expect(block).toContain('aria-label={t(\'检查点回滚\')}');
    expect(block).toContain('role="listitem"');
  });

  it('锁定钮降透明、去手型；三颗都走同一把锁样式', () => {
    expect(source).toContain('opacity: 0.55');
    expect(source).toContain("cursor: 'default'");
    expect((source.match(/style=\{lockedButtonStyle\(/g) ?? []).length).toBe(3);
  });
});
