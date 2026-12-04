import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667nz：模型错误活区只包错误句，恢复钮同级', () => {
  const src = readFileSync(resolve(process.cwd(), 'src/app/AIPanel.tsx'), 'utf8');

  it('role=alert 落在错误文本 span 上，不在含按钮的容器上', () => {
    const i = src.indexOf('data-workbench-ai-model-error');
    expect(i).toBeGreaterThan(-1);
    const block = src.slice(i, i + 600);
    expect(block).toContain('<span role="alert"');
    expect(block.indexOf('<button')).toBeGreaterThan(block.indexOf('<span role="alert"'));
  });
});
