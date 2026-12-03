import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const read = (p: string) => readFileSync(resolve(process.cwd(), p), 'utf8');

describe('R667eo：首页文档清单与资源管理器操作失败收成单句', () => {
  it('首页文档清单失败带原因', () => {
    expect(read('src/app/Home.tsx')).toContain("t('工程文档清单没能读出来：{msg}', { msg: docsErr })");
  });

  it('资源管理器操作失败带原因', () => {
    expect(read('src/app/ExplorerOps.tsx')).toContain("t('操作没能做成：{msg}', { msg: opErr })");
  });
});
