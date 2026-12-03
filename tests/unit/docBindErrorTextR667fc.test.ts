import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/doc/DocApp.tsx'), 'utf8');

describe('R667fc：文档绑定写盘失败收成单句', () => {
  it('失败原因进 {msg}，不再裸拼 err.message', () => {
    const s = src();
    expect(s).toContain("原因：{msg}', { msg: errorText(err, 200) })");
    expect(s).not.toContain('${String((err as { message?: string } | undefined)?.message ?? err)}');
  });
});
