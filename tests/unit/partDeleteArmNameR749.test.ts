import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R749：部件删除二次确认对读屏可见', () => {
  const src = (): string => readFileSync(resolve(process.cwd(), 'src/components/SandboxSidebar.tsx'), 'utf8').replace(/\r\n/g, '\n');

  it('第一击与待确认态的名字不同，视觉的「?」不再是唯一线索', () => {
    const s = src();
    expect(s).toContain("deleteGateId === g.id ? t('再点一次删除部件') : t('删除部件')");
    expect(s).toContain("deleteGateId === g.id ? t('确认删除部件「{name}」', { name: g.name }) : t('删除部件「{name}」', { name: g.name })");
  });
});
