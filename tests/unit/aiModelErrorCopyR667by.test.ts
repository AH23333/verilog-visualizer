import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = join(__dirname, '..', '..');
const read = (p: string) => readFileSync(join(root, p), 'utf8');

describe('R667by AI 模型错误出路说人话', () => {
  it('用户可见文案不再出现 sidecar／内嵌默认／清回', () => {
    const panel = read('src/app/AIPanel.tsx');
    const strings = [...panel.matchAll(/t\('([^']*)'/g)].map((m) => m[1]);
    const jargon = strings.filter((s) => s.includes('sidecar') || s.includes('内嵌默认') || s.includes('清回'));
    expect(jargon, `内部术语漏到用户可见文案：${jargon.join(' / ')}`).toEqual([]);
    expect(strings).toContain('换回内置默认模型');
    expect(strings).toContain('清空模型设置＝使用内置默认模型');
  });
});

