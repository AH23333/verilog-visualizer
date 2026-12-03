import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/app/useAgentAttachments.ts'), 'utf8');

describe('R667fi：上下文附件错误收口 errorText', () => {
  it('添加/移除/清空三条失败臂都不再裸念 Error', () => {
    const s = src();
    expect(s).toContain("import { errorText } from './errorText'");
    expect(s.match(/setError\(errorText\(err, 200\)\)/g)).toHaveLength(3);
    expect(s).not.toContain('err instanceof Error ? err.message : String(err)');
  });

  it('文件清单读失败也走 errorText（180）', () => {
    const s = src();
    expect(s).toContain("setError(t('无法读取工程文件清单：{msg}', { msg: errorText(err, 180) }))");
  });
});
