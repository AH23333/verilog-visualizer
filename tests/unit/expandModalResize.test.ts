/**
 * 用户反馈②（2026-11-16）：子部件展开图（SandboxExpandModal）在 dockview 布局变化
 * （关侧边栏/底栏）后被旧尺寸视口裁掉——paper 的 SVG 尺寸是 fit 时一次性
 * setDimensions 钉死的，宿主变大后不跟随。闸＝ResizeObserver 跟随宿主尺寸
 * （⛔ RO 回调里 scaleContentToFit——不打扰用户手动缩放）。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

function readFile(p: string): string {
  const f = join(__dirname, '..', '..', p);
  expect(existsSync(f), `文件缺席：${p}`).toBe(true);
  return readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
}

describe('展开图视口跟随（dockview 布局变化不裁内容）', () => {
  const src = readFile('src/components/SandboxExpandModal.tsx');

  it('ResizeObserver 观察宿主，回调里 setDimensions 跟随现尺寸', () => {
    expect(src, '挂 RO 跟随宿主尺寸').toContain('new ResizeObserver(');
    expect(src, '观察对象是宿主 host（稳定节点——mount 每次渲染重建）').toContain('ro.observe(host)');
    expect(src).toMatch(/ResizeObserver\(\(\) => \{[\s\S]{0,400}?setDimensions\(host\.clientWidth[\s\S]{0,80}?host\.clientHeight/s);
  });

  it('RO 回调 ⛔ scaleContentToFit（用户手动缩放不被布局变化推翻）', () => {
    const roBody = src.match(/new ResizeObserver\(\(\) => \{([\s\S]*?)\}\);/);
    expect(roBody, 'RO 回调体要在场').toBeTruthy();
    expect(roBody![1]).not.toContain('scaleContentToFit');
  });

  it('卸载断开 RO（⛔ 悬挂观察器漏 paper）', () => {
    expect(src).toMatch(/ro\?\.disconnect|ro\.disconnect/);
  });
});
