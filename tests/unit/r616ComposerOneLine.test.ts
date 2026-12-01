/**
 * R616／#50(a)：compact 坞 composer「两行合一」——钉 CSS 绝对脱流域、input-row 钩子、地板那颗不动。
 *
 * 现场（R610／#49 根因案・`.tmpbuild/r610-diag2c`）：compact 坞里 thread root 缝 132，composer 吃 126
 * ⇒ 消息流 viewport 剩 6px＝名册帽 90 也只是「在 6px 缝里滚」。用户拍 (a)＝composer 两行合一。
 * 首发（r616-a 幕）拿到的死形＝帽 textarea max-height 30——diag 幕（r616-diag.out.log）打脸：
 * 60 那一拍长在钮行（Send 落第二行），textarea 空形本就 28 ⇒ 帽全窗 no-op。真修＝Send/Stop 绝对脱流
 * 落进输入框行右缘垫区。**为什么⛔ 并回同一 flex 行**：R589 的真病（「停止」条件挂载抢 71px 宽、
 * textarea 231→160 跳 4 次・aiPanelPolish:133 钉着独占一行字面）不许回潮——绝对脱流＝宽度恒 100%。
 *
 * ⛔ 写成 `.tsx`：`vitest.config.ts:20` include 只列 `*.test.ts` / `*.test.mjs`。
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { AI_PANEL_THREAD_MIN } from '../../src/app/aiPanelFit';

const ROOT = resolve(__dirname, '../..');
const css = readFileSync(resolve(ROOT, 'src/app/ide.css'), 'utf8');
const panel = readFileSync(resolve(ROOT, 'src/app/AIPanel.tsx'), 'utf8');

describe('R616 A) CSS 让位腿（绝对脱流域五路）', () => {
  const SEL = '[data-workbench-ai-compact="1"] [data-workbench-ai-input-row]';
  it('行定住绝对位＋钮贴位：五路都在册（多一路＝改形没立案，少一路＝让位腿缺拍）', () => {
    expect(css.split(SEL).length - 1, 'CSS 域路数').toBe(5);
    const at = css.indexOf(SEL);
    const zone = css.slice(at, at + 900);
    expect(zone).toContain('position: relative;');
    expect(zone, 'textarea 右垫＝给两颗钮留的位（⛔ 钮压字）').toContain('padding-right: 126px');
    expect(zone).toContain('position: absolute; bottom: 0;');
    expect(zone, 'Send 贴右').toContain('[data-workbench-ai-send] { right: 0; }');
    expect(zone, 'Stop 让 74（两颗并排⛔ 叠罗汉）').toContain('[data-workbench-ai-stop] { right: 74px; }');
  });
  it('首发死形（帽 textarea 高）⛔ 回潮——diag 幕证过它 no-op', () => {
    expect(css, 'max-height 帽 textarea 那发死形回来了').not.toContain('max-height: 30px');
    expect(css).not.toContain('[data-workbench-ai-composer] textarea');
  });
  it('高窗不吃这条（compact 钩子只在 CSS 这一域消费＝R594 家法：只在有字据的档让位。R626 注：横向 `-w` 新域单列计数——⛔ 拿裸子串混账＝本钉原 split 会被 `-w` 误爆）', () => {
    expect(css.split('data-workbench-ai-compact="1"]').length - 1).toBe(5);
    expect(css.split('data-workbench-ai-compact-w="1"]').length - 1).toBe(1);
  });
});

describe('R616 B) 钩子在册＋地板单主＋R589 字面原样', () => {
  it('输入框行带 data-workbench-ai-input-row 钩子（CSS 锚・⛔ 拿 class 名猜）', () => {
    const at = panel.indexOf('function ComposerRow');
    expect(at, 'ComposerRow 不在册').toBeGreaterThan(-1);
    const seg = panel.slice(at, at + 2600);
    expect(seg, '行钩子⛔ 长在 textarea/Send 的容器 div 上').toContain('<div data-workbench-ai-input-row style=');
    expect(seg, 'composer root 钩子（Quote 锚那颗）照旧在册').toContain('data-workbench-ai-composer=""');
  });
  it('R589 那两路字面⛔ 动（输入框独占一行＋钮行右对齐——并回同行＝轮在途宽度跳变回潮）', () => {
    expect(panel).toContain("style={{ flex: '1 1 100%', minWidth: 0, resize: 'none'");
    expect(panel, 'justifyContent 甩边那颗被摘＝换了张脸').toContain("alignItems: 'flex-end', flexWrap: 'wrap', justifyContent: 'flex-end', minWidth: 0");
  });
  it('thread 地板仍 132 单主（这颗让位⛔ 动它——动了＝R594 那批真窗读数全部作废重来）', () => {
    expect(AI_PANEL_THREAD_MIN).toBe(132);
  });
});
