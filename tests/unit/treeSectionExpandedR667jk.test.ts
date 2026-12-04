import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/app/UnifiedTree.tsx'), 'utf8');

describe('R667jk：资源树节头展开态', () => {
  it('节头折叠钮 aria-expanded 跟随 open', () => {
    const s = src();
    // R667sq：按钮后来补了 type="button"（c478 全仓扫荡），旧钉按无 type 的整串必红；
    // 语义未变——aria-expanded 仍跟随 open。
    expect(s).toContain('<button type="button" className="ide-sec-head-toggle" onClick={onToggleOpen} aria-expanded={open}');
  });
});
