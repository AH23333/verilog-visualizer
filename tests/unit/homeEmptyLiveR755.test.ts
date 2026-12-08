import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R755：首页空工程提示进入 live region', () => {
  const src = (): string => readFileSync(resolve(process.cwd(), 'src/app/Home.tsx'), 'utf8').replace(/\r\n/g, '\n');

  it('没有源码/没有文档两句都带 role=status；文档读取错误仍留给内部 alert', () => {
    const s = src();
    expect(s).toContain('<p className="d" role="status">{t(\'工程目录里还没有 Verilog 源码。\')}</p>');
    expect(s).toContain('<p className="d" role="status">\n                  {t(\'工程目录里还没有电路文档。\')}');
    expect(s).toMatch(/<IdeError[^>]*data-home-list-error/);
  });
});
