import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R769：状态机新增行后焦点落到新行', () => {
  it('addRow 在新行落 DOM 后聚焦源状态下拉', () => {
    const s = readFileSync(resolve(process.cwd(), 'src/components/FsmTableModal.tsx'), 'utf8').replace(/\r\n/g, '\n');
    expect(s).toContain('const addRow = (): void =>');
    expect(s).toContain('requestAnimationFrame(() => {');
    expect(s).toContain('`[data-fsm-row="${next}"] select`');
    expect(s).toContain('onClick={addRow}');
  });
});
