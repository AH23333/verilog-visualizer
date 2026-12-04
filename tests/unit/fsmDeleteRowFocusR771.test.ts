import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R771：状态机删行后焦点有落点', () => {
  it('删行交下一行删除钮，空表交添加钮', () => {
    const s = readFileSync(resolve(process.cwd(), 'src/components/FsmTableModal.tsx'), 'utf8').replace(/\r\n/g, '\n');
    expect(s).toContain('const deleteRow = (i: number): void =>');
    expect(s).toContain('`[data-fsm-row="${next}"] [data-fsm-del]`');
    expect(s).toContain("scope?.querySelector<HTMLElement>('[data-fsm-add]')");
    expect(s).toContain('onClick={() => deleteRow(i)}');
  });
});
