import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/app/UnifiedTree.tsx'), 'utf8');

describe('R667jk：资源树节头展开态', () => {
  it('节头折叠钮 aria-expanded 跟随 open', () => {
    const s = src();
    expect(s).toContain('<button className="ide-sec-head-toggle" onClick={onToggleOpen} aria-expanded={open}>');
  });
});
