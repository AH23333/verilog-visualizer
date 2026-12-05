import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R988：状态机空表先露空态说明', () => {
  const source = readFileSync(resolve(process.cwd(), 'src/components/FsmTableModal.tsx'), 'utf8').replace(/\r\n/g, '\n');

  it('无转移时不渲染表头，空态说明从滚动区顶部开始', () => {
    expect(source).toContain('{!!rows.length && (');
    const emptyAt = source.indexOf('还没有转移：点');
    const headerAt = source.indexOf('{!!rows.length && (');
    expect(emptyAt).toBeGreaterThan(headerAt);
  });

  it('有转移时表头仍完整保留', () => {
    expect(source).toContain("{t('源状态')}");
    expect(source).toContain("{t('输入条件(0/1/x)')}");
    expect(source).toContain("{t('目标状态')}");
  });
});
