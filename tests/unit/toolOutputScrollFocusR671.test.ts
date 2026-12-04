import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R671：工具输出可键盘滚动', () => {
  const source = readFileSync(resolve(process.cwd(), 'src/app/AgentToolCard.tsx'), 'utf8');
  const at = source.indexOf('data-workbench-ai-output');
  const block = source.slice(at, at + 420);

  it('360px 裁区的 pre 进 Tab 序', () => {
    expect(block).toContain('tabIndex={0}');
  });

  it('可聚焦滚动区有区域名，读屏知道这是输出', () => {
    expect(block).toContain('role="region"');
    expect(block).toContain("aria-label={t('输出')}");
  });
});
