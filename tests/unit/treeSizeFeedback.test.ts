/**
 * R454：树节量盒的自旋反馈回路钉——useElementSize 的 RO 回调必须喂 entry.contentRect
 * （保分数亚像素），⛔ 把取整的 clientWidth/clientHeight 回喂进 overflow:auto 的同一颗盒。
 * 病根（实测定谳，CDP 全录 Temp\deveco\r454-*）：`.ide-sec-body` 真实高 248.5px（显示缩放
 * 致分数像素），clientHeight 取整进成 249——拿它当 react-window 的显式 height 回喂进同一颗
 * overflow:auto 盒 ⇒ 恒溢出 0.5px ⇒ 竖滚动条（-6 宽）⇒ 横向连带溢出 ⇒ 横滚动条（-6 高）
 * ⇒ client 缩成 473×243 ⇒ RO 再触发 ⇒ 回喂 473×243 ⇒ 严丝合缝滚动条消失 ⇒ client 回
 * 479×249 ⇒ RO 再触发 ⇒ …… 无界振荡（479×249↔473×243 每 ~23ms 交替）。u/src/doc 三节
 * 树各一条 ≈174 渲染/s；每渲染 renderRow 新身份 ⇒ arborist api.update ⇒ 全部行 DOM
 * 77-160 次/s 重挂 ⇒ 真实点击按住期间行必被拆 ⇒ Chromium 不给「mousedown 目标已离 DOM」
 * 的手势合成 click ⇒ 点文件夹展不开；~1000 挂载/s 拖垮主线程直至渲染进程楔死。
 * 尺先行先红：病形（回喂 clientWidth/Height）下本钉红；contentRect 修面下绿；变异自证
 * （半边回魂 clientHeight）再红。jsdom 无布局无量 RO——回路本体靠 CDP 实机终验
 * （r454-final：修后静息 churn 0、按住 300ms 真点击展开 open:true、原生行真拖拽
 * dragstart 起火），本钉防的是修面被无声回退。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const REPO = join(__dirname, '..', '..');
const read = (p: string): string => {
  const f = join(REPO, p);
  expect(existsSync(f), `R454 文件缺席：${p}`).toBe(true);
  return readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
};
const stripComments = (src: string): string => src.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:])\/\/[^\n]*/g, '$1');
/** useElementSize 函数体切片（锚＝函数头，收尾＝列 0 的 `\n}`——先抹注释：注释掉判据
 *  ≠ 接上线，uiConsistency.test.ts fnBody 同款纪律）。 */
const hookBody = (src: string): string => {
  const at = src.indexOf('function useElementSize');
  expect(at, 'UnifiedTree 的 useElementSize 没了——本尺的锚要跟着搬').toBeGreaterThan(-1);
  const end = src.indexOf('\n}', at);
  expect(end, 'useElementSize 的收尾锚没了（函数搬进对象/类？）').toBeGreaterThan(-1);
  return src.slice(at, end);
};

describe('R454 树节量盒自旋反馈回路钉（useElementSize 喂 contentRect）', () => {
  const body = hookBody(stripComments(read('src/app/UnifiedTree.tsx')));
  it('RO 回调吃 entry 的 contentRect（分数亚像素——248.5 喂 248.5 严丝合缝不溢出）', () => {
    expect(body).toContain('contentRect');
  });
  it('⛔ 回喂取整的 clientWidth/clientHeight（248.5 进成 249＝恒溢出 0.5px 的自旋病根）', () => {
    expect(body.includes('clientWidth') || body.includes('clientHeight'), 'clientWidth/Height 回喂回魂——R454 自旋病形').toBe(false);
  });
});
