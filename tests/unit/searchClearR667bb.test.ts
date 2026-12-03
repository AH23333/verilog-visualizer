import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = join(__dirname, '..', '..');
const read = (p: string) => readFileSync(join(root, p), 'utf8');

describe('R667bb 搜索框可一键清空', () => {
  it('有查询才出清空钮，清空同时丢掉旧回包与替换读数', () => {
    const s = read('src/app/SearchView.tsx');
    expect(s).toContain('data-workbench-search-clear');
    expect(s).toContain("{session.query !== '' && (");
    expect(s).toContain("onPatch({ query: '', receipt: null, error: null, busy: false, runStamp: null, stale: false, replaceNote: null })");
    expect(s).toContain('seq.current++;');
    expect(read('src/i18n/en.ts')).toContain("'清空搜索': 'Clear Search'");
  });
});
