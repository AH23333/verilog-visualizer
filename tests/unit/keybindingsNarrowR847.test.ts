import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R847：320 档快捷键表不再把操作列留在横滚区外', () => {
  const css = (): string => readFileSync(resolve(process.cwd(), 'src/app/ide.css'), 'utf8').replace(/\r\n/g, '\n');

  it('按快捷键表自身宽度起容器查询，⛔ 看视口', () => {
    const c = css();
    expect(c).toMatch(/\.ide-kb \{[^}]*container-type: inline-size; container-name: ide-kb;/s);
    expect(c).toContain('@container ide-kb (max-width: 472px)');
  });

  it('窄宽收起「何时/类别」两列次要元数据', () => {
    const c = css();
    expect(c).toContain('.ide-kb-col-when, .ide-kb-col-cat { display: none; }');
  });

  it('命令列允许缩到 8em 并折行，键位列允许折行', () => {
    const c = css();
    expect(c).toContain('.ide-kb-table .ide-kb-col-title { min-width: 8em; overflow-wrap: anywhere; }');
    expect(c).toContain('.ide-kb-table .ide-kb-col-keys { white-space: normal; }');
  });
});
