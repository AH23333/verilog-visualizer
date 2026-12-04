// R601／#41 钉：doc-empty-guide 矮窗竖向帽（R600 同族·在册独立颗自有一账）。
// 真红字据（.tmpbuild/r601-guide.out.log）：480×300 胶囊 [289,213,179,98] 底越宿主
// [277,203,203,75] 下缘 33px・overflow:hidden＝「知道了」钮切在盒外；修＝maxHeight+overflowY:auto。
// 取段锚吃 JSX 属性形（裸锚名在本档注释里也被引用＝R595 教训沿用）。
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const SRC = readFileSync(resolve(__dirname, '../../src/components/SandboxCanvas.tsx'), 'utf8');
// R667sy：role=status 后来下移到文本 span（盒里还有「知道了」按钮，容器挂 status 会把按钮增删也播报）。
const ANCHOR = 'data-sb-doc-empty-guide style={{';
const cut = (() => {
  const i = SRC.indexOf(ANCHOR);
  if (i === -1) return null;
  const j = SRC.indexOf('}}>', i);
  return SRC.slice(i, j === -1 ? i + 600 : j + 3);
})();

describe('R601 doc-empty-guide 矮窗帽', () => {
  it('v1 胶囊 JSX 段唯一在册（锚吃属性形⛔ 撞注释）', () => {
    expect(SRC.split(ANCHOR).length - 1).toBe(1);
    expect(cut).not.toBeNull();
  });
  it('v2 竖向帽吃宿主比例（⛔ 固定 px）', () => {
    expect(cut!).toContain("maxHeight: 'calc(100% - 16px)'");
  });
  it('v3 装不下胶囊自滚（钮滚达）', () => {
    expect(cut!).toContain("overflowY: 'auto'");
  });
  it('v4 R593 宽账逐项在场（fit-content 居中形＋24px 宽帽不吃）', () => {
    expect(cut!).toContain("width: 'fit-content'");
    expect(cut!).toContain("maxWidth: 'calc(100% - 24px)'");
    expect(cut!).toContain('left: 0, right: 0');
    // R593 换代钉：偏移法居中旧字面全档清场
    expect(SRC).not.toContain("left: '50%'");
  });
});
