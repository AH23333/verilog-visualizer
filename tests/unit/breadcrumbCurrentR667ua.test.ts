import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const crumbs = () => readFileSync(resolve(process.cwd(), 'src/app/Breadcrumbs.tsx'), 'utf8');
const en = () => readFileSync(resolve(process.cwd(), 'src/i18n/en.ts'), 'utf8');

describe('R667ua：面包屑末段报当前文件', () => {
  it('叶段（当前文件）带 aria-current=page 与可读 title', () => {
    const s = crumbs();
    expect(s).toContain('data-workbench-crumb-leaf');
    expect(s).toContain('aria-current="page"');
    expect(s).toContain('title={s}');
  });

  it('英文词条到位', () => {
    expect(en()).toContain("'面包屑': 'Breadcrumbs'");
  });
});
