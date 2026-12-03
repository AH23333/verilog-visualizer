import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/app/commands/registry.ts'), 'utf8');

describe('R667fj：命令执行失败收口 errorText', () => {
  it('失败提示走 errorText，不再裸 String', () => {
    const s = src();
    expect(s).toContain("import { errorText } from '../errorText'");
    expect(s).toContain("t('命令 {id} 执行出错：{msg}', { id, msg: errorText(err, 200) })");
    expect(s).not.toContain('err instanceof Error ? err.message : String(err)');
  });
});
