import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/components/SnapshotDialog.tsx'), 'utf8');

describe('R667el：快照对话框屏读语义与错误句收口', () => {
  it('面板是具名 modal dialog，Esc 出路仍在', () => {
    const s = src();
    expect(s, 'dialog 角色').toContain('role="dialog"');
    expect(s, 'aria-modal').toContain('aria-modal="true"');
    expect(s, '按面板标题报名').toContain("aria-label={t('上一版（写前快照）')}");
    expect(s, 'Esc 监听').toContain("if (e.key === 'Escape') closeRef.current();");
  });

  it('读清单失败改结构化句式（⛔ 前缀和原因两块拼接）', () => {
    const s = src();
    expect(s, '失败原因进同一句').toContain("t('没能问出版本清单：{msg}', { msg: err })");
    expect(s, '旧拼接退役').not.toContain("t('没能问出版本清单：')}{err}");
  });
});
