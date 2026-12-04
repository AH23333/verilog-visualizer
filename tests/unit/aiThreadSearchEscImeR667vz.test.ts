import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667vz：会话搜索框 Esc 让位输入法且只收搜索层', () => {
  const src = readFileSync(resolve(process.cwd(), 'src/app/AIPanel.tsx'), 'utf8');

  it('组合态直接返回；普通 Esc 先断冒泡再 closePanel', () => {
    const at = src.indexOf('data-workbench-ai-thread-search-input');
    const block = src.slice(at, at + 1500);
    expect(block).toContain('if (searchComposingRef.current || e.nativeEvent.isComposing || e.keyCode === 229) return;');
    expect(block).toContain("if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closePanel(); }");
  });
});
