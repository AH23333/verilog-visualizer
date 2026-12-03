import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/components/SandboxExpandModal.tsx'), 'utf8');

describe('R667ey：放大预览渲染失败走共享 errorText', () => {
  it('失败消息压行并兜底，⛔ 原始 String(e)', () => {
    const s = src();
    expect(s).toContain('setFailMsg(errorText(e));');
    expect(s).not.toContain('String((e as Error)?.message || e)');
    expect(s).toContain("import { errorText } from '../app/errorText';");
  });
});
