import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/doc/DocApp.tsx'), 'utf8');

describe('R667if：文档页三张错误脸报警', () => {
  it('保存失败/策略拒/绑定落盘失败都是 alert', () => {
    const s = src();
    expect(s).toContain('data-doc-save-error role="alert"');
    expect(s).toContain('data-doc-refused role="alert"');
    expect(s).toContain('data-doc-bindfail role="alert"');
  });
});
