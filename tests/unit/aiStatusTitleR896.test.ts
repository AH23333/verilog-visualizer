import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const source = (): string => readFileSync(resolve(process.cwd(), 'src/app/AIPanel.tsx'), 'utf8').replace(/\r\n/g, '\n');

describe('R896 AI 状态失败文案省略号截尾无全称', () => {
  it('状态行保留 nowrap/ellipsis，同时把 title 补成完整 statusNote', () => {
    const s = source();
    expect(s).toContain('<span role="status" title={statusNote} style={{ flex: \'1 1 auto\', minWidth: 0, whiteSpace: \'nowrap\', overflow: \'hidden\', textOverflow: \'ellipsis\' }}>');
    expect(s).toContain('{statusNote}');
  });

  it('失败文案原文仍是那句「请稍后重试」，没有为塞下而改短', () => {
    const s = source();
    expect(s).toContain("? t('暂时读不到 AI 服务状态，请稍后重试。')");
  });
});
