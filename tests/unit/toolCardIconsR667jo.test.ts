import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/app/AgentToolCard.tsx'), 'utf8');

describe('R667jo：工具卡图标隐藏', () => {
  it('工具族图标、展开箭头、源码格图标均 aria-hidden', () => {
    const spans = src().split('\n').filter((l) => l.includes('<span') && l.includes('codicon'));
    expect(spans.length).toBeGreaterThanOrEqual(3);
    for (const line of spans) expect(line).toContain('aria-hidden');
  });
});
