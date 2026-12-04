import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667og：空文档引导条的活区只包正文，知道了钮同级', () => {
  it('role=status 落在提示文本 span，不在含按钮的条上', () => {
    const src = readFileSync(resolve(process.cwd(), 'src/components/SandboxCanvas.tsx'), 'utf8');
    const i = src.indexOf('data-sb-doc-empty-guide style');
    expect(i).toBeGreaterThan(-1);
    const block = src.slice(i, i + 1600);
    expect(block).toContain('<span role="status"');
    expect(block).not.toContain('data-sb-doc-empty-guide role="status"');
    expect(block.indexOf('data-sb-doc-empty-guide-dismiss')).toBeGreaterThan(block.indexOf('<span role="status"'));
  });
});
