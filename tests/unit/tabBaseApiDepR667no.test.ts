import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667no：改名后基名重算依赖 api.id', () => {
  it('路径 effect 的依赖含 props.api.id', () => {
    const src = readFileSync(resolve(process.cwd(), 'src/app/IdeShell.tsx'), 'utf8');
    const i = src.indexOf('baseTitleRef.current = tabBaseFor(props.api.id');
    expect(i).toBeGreaterThan(-1);
    const tail = src.slice(i, i + 1400);
    expect(tail).toContain('}, [path, syncDirtyTitle, props.api.id]);');
  });
});
