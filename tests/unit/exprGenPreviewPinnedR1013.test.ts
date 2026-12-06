import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R1013：表达式弹窗实时预览固定在页脚上方', () => {
  const source = readFileSync(resolve(process.cwd(), 'src/components/ExprGenDialog.tsx'), 'utf8').replace(/\r\n/g, '\n');

  it('预览与错误都在滚动区外的状态条里', () => {
    const status = source.slice(source.indexOf('data-expr-status=""'));
    expect(status).toContain('data-expr-preview');
    expect(status).toContain('data-expr-error');
    expect(source).toContain("flex: 'none', display: 'flex', flexDirection: 'column', gap: 4, padding: '0 20px 10px'");
  });

  it('状态条在内容区关闭之后、页脚之前', () => {
    const bodyEnd = source.indexOf('支持 &(与)');
    const statusAt = source.indexOf('data-expr-status=""');
    const footerAt = source.indexOf('flex justify-end gap-2');
    expect(statusAt).toBeGreaterThan(bodyEnd);
    expect(statusAt).toBeLessThan(footerAt);
  });
});
