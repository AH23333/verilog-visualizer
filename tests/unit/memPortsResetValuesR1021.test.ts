import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R1021：存储器读口的复位值有处可改', () => {
  const source = readFileSync(resolve(process.cwd(), 'src/components/MemPortsModal.tsx'), 'utf8').replace(/\r\n/g, '\n');

  it('读口复位极性在场时补同步/异步复位值输入', () => {
    expect(source).toContain("('srst_polarity' in p) && binField(p.srst_value");
    expect(source).toContain("t('同步复位值'), `rd${i}`, 'srst_value', `[data-memports-rd=\"${i}\"]`)");
    expect(source).toContain("('arst_polarity' in p) && binField(p.arst_value");
    expect(source).toContain("t('异步复位值'), `rd${i}`, 'arst_value', `[data-memports-rd=\"${i}\"]`)");
  });

  it('每个初值/复位值输入的无障碍名带端口号，多读口不再同名', () => {
    expect(source).toContain('aria-label={`${title} ${port}`}');
    expect(source).toContain("t('初值'), `rd${i}`, 'init_value', `[data-memports-rd=\"${i}\"]`)");
    expect(source).toContain('binField = (value: string | undefined, set: (v: string | undefined) => void, width: number, title: string, port: string, field: string, row: string)');
  });

  it('复位值输入回写 rdports 并在留空时删键', () => {
    expect(source).toContain('if (v == null) delete n.srst_value; else n.srst_value = v;');
    expect(source).toContain('if (v == null) delete n.arst_value; else n.arst_value = v;');
  });

  it('校验失败把焦点送回出错输入并滚进正文可视区', () => {
    expect(source).toContain('const showError = (selector: string, msg: string) => {');
    expect(source).toContain('panelRef.current?.querySelector<HTMLElement>(selector)');
    expect(source).toContain("el?.scrollIntoView({ block: 'nearest' });");
    expect(source).toContain("data-memports-bin={field}");
    expect(source).toContain("showError(`[data-memports-rd=\"${i}\"] [data-memports-bin=\"${k}\"]`");
  });
});
