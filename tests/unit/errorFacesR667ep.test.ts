import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/app/IdeShell.tsx'), 'utf8');

describe('R1040：编辑器壳四处失败脸统一错误卡', () => {
  it('保存/红线/文档/清单四处都走 IdeError（标题＋动作＋技术详情）', () => {
    const s = src();
    expect(s, '保存失败').toContain("<IdeError error={saveErr} context=\"editor\" title={t('没能保存（编辑器里这份还没落盘）')}");
    expect(s, '红线读取失败').toContain("<IdeError error={cfgErr} context=\"editor\" title={t('红线读不到')}");
    expect(s, '文档打开失败').toContain("<IdeError error={err} context=\"editor\" title={t('文档没能打开')}");
    expect(s, '侧栏清单读取失败').toContain("<IdeError error={sideErr} context=\"explorer\" title={t('清单没能读出来')}");
  });
});
