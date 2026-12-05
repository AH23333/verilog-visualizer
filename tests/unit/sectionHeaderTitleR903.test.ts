import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const source = (): string => readFileSync(resolve(process.cwd(), 'src/app/UnifiedTree.tsx'), 'utf8').replace(/\r\n/g, '\n');

describe('R903 侧栏节标题被省略号截断且无全称', () => {
  it('节头按钮带完整节名 title，鼠标悬停可读', () => {
    const s = source();
    expect(s).toContain('className="ide-sec-head-toggle" onClick={onToggleOpen} aria-expanded={open}');
    expect(s).toContain("title={sectionName ?? t('资源管理器')}");
    expect(s).toContain('aria-controls={open ? `vv-sec-body-${sectionId ?? \'u\'}` : undefined}');
  });
});
