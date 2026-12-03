import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const REPO = join(__dirname, '..', '..');
const read = (p: string) => readFileSync(join(REPO, p), 'utf8').replace(/\r\n/g, '\n');

/**
 * R667ac（c51）：编译诊断里「上次会话的编译留档」只说一次。
 * 旧形摘要段已念这句，展开「编译日志」又在日志前重复同一句；
 * 日志段只留日志正文，摘要段保留来源说明。
 */
describe('R667ac 编译留档句去重', () => {
  const canvas = read('src/canvas/CanvasApp.tsx');

  it('整份画布只保留一处留档说明', () => {
    expect((canvas.match(/上次会话的编译留档（非本轮编译）/g) ?? []).length).toBe(1);
  });

  it('编译日志段不再挂说明段落', () => {
    expect(canvas).toMatch(/<details data-compile-log>[\s\S]{0,260}<pre[\s\S]{0,120}>/);
    expect(canvas).not.toMatch(/<details data-compile-log>[\s\S]{0,200}上次会话的编译留档/);
  });
});
