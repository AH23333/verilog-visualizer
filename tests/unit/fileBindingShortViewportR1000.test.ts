/**
 * R1000：部件绑定弹窗沿桌面 24/28 内边距，280×360 时清单只剩 65px，
 * 首行 29px 的下拉有 24px 被滚出可视区（elementFromPoint 命中外层 DIV）。
 * 短窗（≤420 高）收紧内边距与两处 16px 间隔，清单回到 125px，首行下拉完整可点。
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const src = readFileSync(resolve(process.cwd(), 'src/components/SandboxFileBindingDialog.tsx'), 'utf8').replace(/\r\n/g, '\n');
const css = readFileSync(resolve(process.cwd(), 'src/index.css'), 'utf8').replace(/\r\n/g, '\n');

describe('R1000 部件绑定弹窗短窗清单让高', () => {
  it('面板/抬头/清单各有可命中的 data 锚', () => {
    expect(src).toContain('data-file-binding-panel=""');
    expect(src).toContain('data-file-binding-head=""');
    expect(src).toContain('data-file-binding-list=""');
  });

  it('≤420 高收紧内边距与两处间隔，桌面档不生效', () => {
    expect(css).toContain('[data-file-binding-panel] { padding: 12px 16px !important; }');
    expect(css).toContain('[data-file-binding-head] { margin-bottom: 8px !important; }');
    expect(css).toContain('[data-file-binding-list] { margin-bottom: 8px !important; }');
    const block = css.slice(css.indexOf('@media (max-height: 420px)'));
    expect(block).toContain('[data-file-binding-list]');
  });
});
