import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R815：快捷键表操作列表头有可读文本', () => {
  const s = (): string => readFileSync(resolve(process.cwd(), 'src/app/KeybindingsView.tsx'), 'utf8').replace(/\r\n/g, '\n');

  it('空 th + aria-label 换成屏读文本节点', () => {
    expect(s()).toContain('<th scope="col" className="ide-kb-col-act"><span className="vv-sr-only">{t(\'操作\')}</span></th>');
    expect(s()).not.toContain('<th className="ide-kb-col-act" aria-label={t(\'操作\')} />');
  });
});
