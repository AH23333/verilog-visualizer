import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const read = (p: string) => readFileSync(resolve(process.cwd(), p), 'utf8');

describe('R1040：首页文档清单与资源管理器操作失败统一错误卡', () => {
  it('首页文档清单失败走 IdeError（标题＋人话＋动作＋技术详情）', () => {
    expect(read('src/app/Home.tsx')).toContain('<IdeError error={docsErr} context="home" title={t(\'工程文档清单没能读出来\')} data-home-list-error="" />');
  });

  it('资源管理器操作失败走同一张 IdeError（不再手写单句）', () => {
    const src = read('src/app/ExplorerOps.tsx');
    expect(src).toContain('<IdeError error={opErr} context="explorer" compact data-workbench-op-error="" />');
    expect(src).not.toContain("t('操作没能做成：{msg}', { msg: opErr })");
  });
});
