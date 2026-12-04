import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667vt：会话搜索让位输入法组合态', () => {
  const src = readFileSync(resolve(process.cwd(), 'src/app/AIPanel.tsx'), 'utf8');

  it('组合态只回显不发请求，组合结束再搜', () => {
    expect(src).toContain('const searchComposingRef = useRef(false);');
    const run = src.slice(src.indexOf('const runSearch = (value: string): void => {'), src.indexOf('const openSearch'));
    expect(run).toContain('setQuery(value);');
    expect(run.indexOf('setQuery(value);')).toBeLessThan(run.indexOf('searchComposingRef.current'));
    expect(src).toContain('onCompositionStart={() => {');
    expect(src).toContain('onCompositionEnd={(e) => {');
    expect(src).toContain('void runSearch(e.currentTarget.value);');
  });

  it('组合开始清掉在途防抖，避免旧词打后端', () => {
    const at = src.indexOf('onCompositionStart', src.indexOf('data-workbench-ai-thread-search-input'));
    const block = src.slice(at, at + 260);
    expect(block).toContain('clearTimeout(searchTimer.current)');
    expect(block).toContain('setSearching(false)');
  });
});
