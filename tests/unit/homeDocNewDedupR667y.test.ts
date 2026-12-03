import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const REPO = join(__dirname, '..', '..');
const read = (p: string) => readFileSync(join(REPO, p), 'utf8').replace(/\r\n/g, '\n');

/**
 * R667y（c47）：首页文档区重复入口收口。
 * 文档非空时，卡列表后面那颗裸文本「新建电路文档」与左栏「开始」同名入口重复，
 * 且紧贴「工作台」标题，容易被读成小标题。只留「开始」与文档空态两处真入口。
 */
describe('R667y 首页新建文档入口去重', () => {
  const home = read('src/app/Home.tsx');

  it('只剩开始行与文档空态两处入口', () => {
    const count = (home.match(/t\('新建电路文档'\)/g) ?? []).length;
    expect(count).toBe(2);
    expect(home).toContain('data-home-new-doc');
    expect(home).toContain('data-home-new-doc-note');
  });

  it('文档卡列表末尾不再挂裸文本入口', () => {
    expect(home).not.toMatch(/foot\(docs,[\s\S]{0,220}?t\('新建电路文档'\)/);
  });
});
