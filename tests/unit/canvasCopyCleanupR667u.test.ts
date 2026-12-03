import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const REPO = join(__dirname, '..', '..');
const read = (p: string) => readFileSync(join(REPO, p), 'utf8').replace(/\r\n/g, '\n');

/**
 * R667u（c43）：编译画布空态/加载态文案压缩。
 * 旧形加载时标题「画布暂显上一份电路」＋第二段「yosys 综合中，稍候画布会自动出现电路。」；
 * 桌面空态还让用户点一颗桌面壳没有的「编译并查看电路」。
 * 修形：保留短括号「暂显上一份电路」这一条必要提醒，删掉第二段；桌面空态改成「选择一份源码开始编译」。
 */
describe('R667u 编译画布文案', () => {
  const app = read('src/canvas/CanvasApp.tsx');
  const en = read('src/i18n/en.ts');

  it('加载态只留标题＋必要短提醒，第二段不再渲染', () => {
    expect(app).toContain("t('正在编译…（暂显上一份电路）')");
    expect(app).not.toContain("t('正在编译…（画布暂显上一份电路）')");
    expect(app, 'yosys 解释段仍挂着').not.toContain("t('yosys 综合中，稍候画布会自动出现电路。')");
    expect(app, '非编译态才渲染说明段').toContain('{!compiling && (');
  });

  it('桌面空态不再指向不存在的「编译并查看电路」按钮', () => {
    expect(app).toContain("t('选择一份 Verilog 源码开始编译。')");
    expect(app).not.toContain("t('从左侧工程文件（或 Ctrl+P 快开）选一份 Verilog 源码点「编译并查看电路」");
  });

  it('英文词条在册', () => {
    for (const key of [
      '正在编译…（暂显上一份电路）',
      '选择一份 Verilog 源码开始编译。',
    ]) expect(en.includes(`'${key}':`), `en.ts 缺 ${key}`).toBe(true);
  });
});
