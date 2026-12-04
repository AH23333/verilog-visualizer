import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/app/notice.ts'), 'utf8');

describe('R667tj：toast 键盘关闭钮', () => {
  it('每颗提示挂原生关闭钮：type=button + 可访问名 + 同一条 dismiss 臂', () => {
    const s = src();
    expect(s).toContain("close.setAttribute('data-vv-notice-close', '')");
    expect(s).toContain("close.type = 'button'");
    expect(s).toContain("close.setAttribute('aria-label', t('关闭通知'))");
    expect(s).toContain('dismissNotice(it.id)');
  });

  it('关钮点击不冒泡到整颗（一次点击只走一条臂），且在动作钮之后挂', () => {
    const s = src();
    const closeAt = s.indexOf("close.setAttribute('data-vv-notice-close', '')");
    const actionAt = s.indexOf("btn.setAttribute('data-vv-notice-action', '')");
    expect(actionAt).toBeGreaterThan(0);
    expect(closeAt).toBeGreaterThan(actionAt);
    const closeArm = s.slice(closeAt, closeAt + 900);
    expect(closeArm).toContain('ev.stopPropagation()');
    expect(closeArm).toContain('dismissNotice(it.id)');
  });
});
