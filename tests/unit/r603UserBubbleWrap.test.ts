// R603／#43 钉：AI 坞消息流用户气泡的长串折行。
// 现场真红字据（.tmpbuild/r603-flow3.out.log 截图 r603-flow240.png）：真发一行 270 字连续
// token，240 档整条越用户气泡右缘被 Viewport 裁没＝肉眼不可达。修＝userRowStyle 补
// overflowWrap:'anywhere'（继承属性・内部 code/span 全吃到）。post（r603-post2.out.log）：
// 240 档 clipU -12・vpScroll 0・泡高 398→440＝泡内 9 行全折；320/还原档逐字同修前＝零回归。
// 助手侧形状⛔ 被这刀带跑：markdownContainerProps 自有 anywhere（R599 普查在册）、
// 代码块走 pre overflowX:'auto' 横滚豁免家法——两颗都在本尺反向钉住。
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const SRC = readFileSync(resolve(__dirname, '../../src/app/AIPanel.tsx'), 'utf8');
const seg = (start: string, end: string, name: string) => {
  const i = SRC.indexOf(start);
  if (i === -1) throw new Error(name + ' 起锚失踪');
  const j = SRC.indexOf(end, i);
  return SRC.slice(i, j === -1 ? i + 600 : j + end.length);
};
const USER = seg("const userRowStyle: React.CSSProperties = {", '};', 'userRowStyle');

describe('R603 用户气泡长串折行', () => {
  it('v1 userRowStyle 带 overflowWrap anywhere（红根＝这颗没吃到 wrap 继承）', () => {
    expect(USER).toContain("overflowWrap: 'anywhere'");
  });
  it('v2 这颗⛔ 复活裁没人形（nowrap/hidden 回潮＝长串又被切）', () => {
    expect(USER).not.toContain('whiteSpace');
    expect(USER).not.toContain("overflow: 'hidden'");
    expect(USER).not.toContain('textOverflow');
  });
  it('v3 助手 markdown 容器自有 anywhere（本刀⛔ 越界改它・在册独立钉）', () => {
    const m = seg('const markdownContainerProps', '};', 'markdownContainerProps');
    expect(m).toContain("overflowWrap: 'anywhere'");
  });
  it('v4 pre 横滚豁免家法在场（代码块走滚动＝R599 判据非红形・⛔ 被折行化）', () => {
    const p = seg('pre: (p) => (', ')),', 'pre');
    expect(p).toContain("overflowX: 'auto'");
  });
});
