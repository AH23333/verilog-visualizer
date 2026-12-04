import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/app/BottomPanel.tsx'), 'utf8');

describe('R667jz：问题行 Space 同 Enter', () => {
  it('问题行走原生 button：Space/Enter 由浏览器语义接管，不可跳行 disabled', () => {
    const s = src();
    // R667so：旧形是 role=button 的 li 自己判 Enter/Space；现改为原生 <button>，
    // 两种键都按 HTML 语义触发 click，无需也不该再挂手写键盘判据。
    expect(s).toContain('className="vv-bp-row-main" data-workbench-panel-row');
    expect(s, '不可跳行＝native disabled').toContain("disabled={r.line === null && r.source !== 'bind'}");
    expect(s, '⛔ 回退成假按钮 role=button').not.toContain('role="button"');
    expect(s, '⛔ 回退手写 Space/Enter 判据').not.toContain("if ((e.key === 'Enter' || e.key === ' ') && (r.line !== null || r.source === 'bind'))");
  });
});
