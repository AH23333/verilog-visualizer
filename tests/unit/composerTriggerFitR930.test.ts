import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const source = (): string => readFileSync(resolve(process.cwd(), 'src/app/AgentComposerControls.tsx'), 'utf8').replace(/\r\n/g, '\n');

describe('R930：280 档 AI 坞权限/模型标签截断', () => {
  it('触发钮内距与图标间距收紧，给「权限不适用/模型不适用」留出整字宽', () => {
    const s = source();
    expect(s).toContain("gap: 3,\n  padding: '1px 4px'");
  });

  it('标签 span 挂自身全文 title，任何宽度下悬停仍可读全名', () => {
    const s = source();
    expect(s).toContain('<span data-vv-trigger-label="" title={permissionFace}');
    expect(s).toContain('<span data-vv-trigger-label="" title={modelFace(modelLabel)}');
  });
});
