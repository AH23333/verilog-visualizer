import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667mc：无用初值清理', () => {
  const read = (p: string) => readFileSync(resolve(process.cwd(), p), 'utf8');

  it('快照列表与两份 localStorage 原始串不再先赋无用初值', () => {
    expect(read('src/app/ExplorerOps.tsx')).toContain('let list: SnapshotList;');
    const store = read('src/store/sandboxStore.ts');
    expect(store).not.toContain('let raw: string | null = null;');
    expect((store.match(/let raw: string \| null;/g) ?? []).length).toBe(2);
  });
});
