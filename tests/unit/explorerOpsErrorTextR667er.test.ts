import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/app/ExplorerOps.tsx'), 'utf8');

describe('R667er：资源管理器错误文本统一走共享 errorText', () => {
  it('本地 why 副本退役，九个失败臂都走 errorText', () => {
    const s = src();
    expect(s, '本地 helper 不再声明').not.toContain('const why =');
    expect(s, '新建/重命名失败臂').toContain('flash(errorText(e))');
    expect(s, '粘贴目标目录读失败').toContain("t('粘贴目标目录没能读出来：{msg}', { msg: errorText(e) })");
    expect(s, '快照清单失败臂').toContain('listSnapshots(clean); } catch (e) { flash(errorText(e)); return; }');
  });
});
