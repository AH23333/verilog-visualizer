import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = join(__dirname, '..', '..');
const src = readFileSync(join(root, 'src/app/AIPanel.tsx'), 'utf8');
const css = readFileSync(join(root, 'src/app/ide.css'), 'utf8');

describe('R667y 矮坞检查点打开时抬头钉顶 + composer 让位', () => {
  it('只在 rootScroll 档钉，普通档保持原 flex 头', () => {
    expect(src).toContain("position: vfit.rootScroll ? 'sticky' : undefined");
    expect(src).toContain("top: vfit.rootScroll ? 0 : undefined");
    expect(src).toContain("background: vfit.rootScroll ? 'var(--ide-chrome)' : undefined");
    expect(src).toContain("boxShadow: vfit.rootScroll ? '0 1px 0 var(--ide-border)' : undefined");
  });

  it('钉的是 AI 面板抬头（标题/会话切换那一行）', () => {
    expect(src).toContain('data-workbench-ai-header');
    expect(src).toContain('R667y：矮坞坞根可滚时');
  });

  it('册子在场时整块收起 composer，不留 7.7px 的输入框边', () => {
    expect(css).toContain('#vv-ai-panel:has([data-vv-cp-inbox]) [data-workbench-ai-composer] { display: none !important; }');
    expect(css).toContain('#vv-ai-panel:has([data-vv-cp-inbox]) [data-workbench-ai-checkpoints-host] { padding-bottom: 8px; }');
  });
});
