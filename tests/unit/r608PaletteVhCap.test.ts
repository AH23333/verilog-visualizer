/**
 * R608／#47 尺：命令面板两顶帽吃 viewport（防「固定 420/340」回潮）。
 *
 * 立案正本＝真窗 `.tmpbuild/r608-shell.out.log`（bad=0）：`1440×300` 档 palette
 * `box=[420,36,600,377]`、`pastB=+113`——固定 420 帽比视口还高＝底部项被裁且
 * `sh==ch` 连内滚都起不来；同幕 tall/narrow 档在界（问题只在矮视口段）。
 * 修法＝`max-height: min(420px, calc(88vh - 12px))`（list 同款 `min(340px,
 * calc(88vh - 70px))`）——高窗 min 取同值＝逐字零回归（二发 `r608-shell2.out.log`
 * 实测 tall 档 [660,138,600,377]・list ch=340 与修前逐字相同；low 档转
 * `pastB=-33・list ch=194` 内滚起效）。R975 又补第三帽 `calc(100vh - 12vh - 28px)`：
 * 360 高视口原来底缘 348 压进状态栏（上缘 336），页脚提示与状态栏互相盖。
 * 同幕另案：TabMenu（z2300 菜单根）三档全在界＝⛔ 红——二发幕 `menu:false` 是
 * **探针自坑**（fixed 元素 offsetParent＝null＝假阴），三发 `r608-ctx3.out.log`
 * 改判 `width>0` 后三档 [408,52,280,206]/[192,52,280,206] 全 pastB/pastR 负值。
 */
import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const REPO = join(__dirname, '..', '..');
const cssRaw = (() => {
  const f = join(REPO, 'src/app/ide.css');
  expect(existsSync(f), '文件缺席：src/app/ide.css').toBe(true);
  return readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
})();

const seg = (anchor: string, len: number): string => {
  const at = cssRaw.indexOf(anchor);
  expect(at, `锚点缺席：${anchor}`).toBeGreaterThan(-1);
  return cssRaw.slice(at, at + len);
};

describe('R608 命令面板 viewport 帽（防固定 420/340 回潮）', () => {
  it('面板根帽＝min(420px, calc(88vh - 12px), calc(100vh - 12vh - 28px))（高窗同值・矮视口让位）', () => {
    expect(seg('.vv-palette, [cmdk-root]', 300)).toContain('max-height: min(420px, calc(88vh - 12px), calc(100vh - 12vh - 28px))');
  });

  it('列表帽＝min(340px, calc(88vh - 70px))＋overflow-y auto（裁区里⛔ 内滚＝真红正形）', () => {
    expect(seg('.vv-palette [cmdk-list]', 160)).toContain('max-height: min(340px, calc(88vh - 70px))');
    expect(seg('.vv-palette [cmdk-list]', 160)).toContain('overflow-y: auto');
  });

  it('反向：裸 `max-height: 420px;`／`max-height: 340px;` 字面⛔ 残留（回潮当场红）', () => {
    expect(cssRaw).not.toMatch(/max-height:\s*420px;/);
    expect(cssRaw).not.toMatch(/max-height:\s*340px;/);
  });

  it('top:12%＋overflow:hidden 骨架在册（帽式按 88vh 推导的前提：上留 12%・下留余量）', () => {
    const s = seg('.vv-palette, [cmdk-root]', 520);
    expect(s, '切片疑没吃全规则体').toContain('overflow: hidden');
    expect(s).toContain('top: 12% !important');
  });
});
