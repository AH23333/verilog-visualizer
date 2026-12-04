import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667od：绑定审计提示的活区只包正文，写全配置钮同级', () => {
  it('role=status 落在文本 span，不在含按钮的条上', () => {
    const src = readFileSync(resolve(process.cwd(), 'src/components/SandboxCanvas.tsx'), 'utf8');
    const i = src.indexOf('data-sb-bind-audit');
    expect(i).toBeGreaterThan(-1);
    const block = src.slice(i, i + 900);
    expect(block).toContain('<span role="status"');
    expect(block).not.toContain('data-sb-bind-audit role="status"');
    expect(block.indexOf('data-doc-fix-all')).toBeGreaterThan(block.indexOf('<span role="status"'));
  });
});
