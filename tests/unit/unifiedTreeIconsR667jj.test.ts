import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/app/UnifiedTree.tsx'), 'utf8');

describe('R667jj：资源树图标与节头动作钮', () => {
  it('所有 codicon 隐藏，四个节头动作钮有 aria-label', () => {
    const s = src();
    const spans = s.split('\n').filter((l) => l.includes('<span') && l.includes('codicon'));
    expect(spans.length).toBeGreaterThanOrEqual(10);
    for (const line of spans) expect(line).toContain('aria-hidden');
    for (const id of ['new-file', 'new-folder', 'refresh', 'collapse-all']) {
      expect(s).toContain(`data-workbench-${id === 'new-file' ? 'op-new-file' : id === 'new-folder' ? 'op-new-folder' : id === 'refresh' ? 'u-refresh' : 'collapse-all'}`);
    }
    expect(s).toContain(`aria-label={t('新建文件夹')}`);
    expect(s).toContain(`aria-label={t('刷新')}`);
    expect(s).toContain(`aria-label={t('全部折叠')}`);
  });
});
