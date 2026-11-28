// R600／#40 钉：沙盒横幅堆的竖向帽。
// 现场真红字据（.tmpbuild/r600-stack3.out.log·1440×300 档）：宿主 612×96 而堆 [637,190,514,92]
// 底越宿主下缘，宿主 overflow:hidden＝「写全配置」条底被切。修＝maxHeight+overflowY:auto 帽
// （装得下⛔ 干预·真窗 480/1920 档复量与修前逐字相同，见 .tmpbuild/r600-stack2.out.log 对照）。
// 取段教训沿用 R595/R597：裸锚名 data-sb-banner-stack 在源文件注释里也被引用——取段必须用
// JSX 属性形 `data-sb-banner-stack style={{` 才唯一。
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const SRC = readFileSync(resolve(__dirname, '../../src/components/SandboxCanvas.tsx'), 'utf8');
const ANCHOR = 'data-sb-banner-stack style={{';
const cut = (() => {
  const i = SRC.indexOf(ANCHOR);
  if (i === -1) return null;
  const j = SRC.indexOf('}}>', i);
  return SRC.slice(i, j === -1 ? i + 400 : j + 3);
})();

describe('R600 沙盒横幅堆竖向帽', () => {
  it('v1 堆容器 JSX 段唯一在册（⛔ 撞注释同名＝锚吃属性形）', () => {
    expect(SRC.split(ANCHOR).length - 1).toBe(1);
    expect(cut).not.toBeNull();
  });
  it('v2 帽吃宿主比例 calc（⛔ 固定 px——宿主高随窗口变）', () => {
    expect(cut!).toContain("maxHeight: 'calc(100% - 12px)'");
  });
  it('v3 装不下时条栈自滚（overflowY auto＝全条可达）', () => {
    expect(cut!).toContain("overflowY: 'auto'");
  });
  it('v4 加帽不吃掉 R595 换代钉（84% 宽帽·top 8·fit-content 逐项在场）', () => {
    expect(cut!).toContain("maxWidth: '84%'");
    expect(cut!).toContain('top: 8');
    expect(cut!).toContain("width: 'fit-content'");
    // R595 D 段家法：条⛔ 再自带 absolute/top 对位（堆是唯一定位主）
    expect(SRC).not.toContain('cycleWarn ? 44 : 8');
  });
});
