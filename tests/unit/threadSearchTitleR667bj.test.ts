import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = join(__dirname, '..', '..');
const read = (p: string) => readFileSync(join(root, p), 'utf8');

describe('R667bj 会话搜索结果悬停念全名', () => {
  it('可用结果的 title 给全名，不再只有禁用原因', () => {
    const s = read('src/app/AIPanel.tsx');
    const i = s.indexOf('data-workbench-ai-thread-result=""');
    const block = s.slice(i, s.indexOf('</button>', i));
    expect(block).toContain("title={blocked ? reason : (meta.title || (meta.id === 'default' ? t('默认会话') : t('新会话')))}");
    expect(block).not.toContain('title={blocked ? reason : undefined}');
  });
});
