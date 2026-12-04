import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R775：AI 状态行两颗文字钮 24px 点击地板', () => {
  const read = (): string => readFileSync(resolve(process.cwd(), 'src/app/AIPanel.tsx'), 'utf8').replace(/\r\n/g, '\n');

  it('「上下文」开关带 minHeight: 24', () => {
    const s = read();
    const block = s.match(/function ContextToggle\(\)[\s\S]*?data-workbench-ai-context-toggle[\s\S]*?style=\{\{[\s\S]*?\n      \}\}/)?.[0] ?? '';
    expect(block).toContain('minHeight: 24');
  });

  it('「API 配置」钮带 minHeight: 24', () => {
    const s = read();
    expect(s).toMatch(/data-workbench-ai-config-toggle[\s\S]*?style=\{\{ flex: 'none', padding: '3px 9px', minHeight: 24,/);
  });
});
