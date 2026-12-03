import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/app/AgentComposerControls.tsx'), 'utf8');

describe('R667jn：AI 输入坞装饰图标全部隐藏', () => {
  it('十颗 codicon（选中勾、添加文件/路径、附件、摘除、权限盾/箭头、模型星芒/箭头、模型管理）均 aria-hidden', () => {
    const spans = src().split('\n').filter((l) => l.includes('<span') && l.includes('codicon'));
    expect(spans.length).toBeGreaterThanOrEqual(10);
    for (const line of spans) expect(line).toContain('aria-hidden');
  });
});
