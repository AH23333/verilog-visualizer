import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const css = (): string => readFileSync(resolve(process.cwd(), 'src/app/ide.css'), 'utf8').replace(/\r\n/g, '\n');

describe('R894 AI 坞开着时 280/320 档首页被 36px 侧垫压成 30px 并横溢', () => {
  it('欢迎壳自身成为内联尺寸容器，窄档才有真宽可问', () => {
    expect(css()).toContain('.vv-welcome { height: 100%; overflow: auto; background: var(--ide-editor); color: var(--ide-editor-fg); container-type: inline-size; container-name: vv-welcome; }');
  });

  it('壳宽 ≤260 时左右垫收到 12px', () => {
    const s = css();
    const at = s.indexOf('@container vv-welcome (max-width: 260px)');
    const block = s.slice(at, s.indexOf('}', s.indexOf('padding-right: 12px;', at)) + 1);
    expect(block).toContain('.vv-welcome .home { padding-left: 12px; padding-right: 12px; }');
  });

  it('壳宽 ≤140 时 h1 收到 16px 并允许长词断行', () => {
    const s = css();
    const at = s.indexOf('@container vv-welcome (max-width: 140px)');
    const block = s.slice(at, s.indexOf('}', s.indexOf('overflow-wrap: anywhere;', at)) + 1);
    expect(block).toContain('.vv-welcome .welcome-head h1 { font-size: 16px; overflow-wrap: anywhere; }');
  });
});
