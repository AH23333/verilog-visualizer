import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const read = (p: string) => readFileSync(resolve(process.cwd(), p), 'utf8');

describe('R667ej：位宽/部件搜索/换绑三弹窗补屏读语义', () => {
  it('三处内面板都是具名 modal dialog（⛔ 只有视觉遮罩）', () => {
    const bus = read('src/components/BusWidthDialog.tsx');
    expect(bus, '位宽弹窗有 dialog 角色').toContain('role="dialog" aria-modal="true"');
    expect(bus, '位宽弹窗按当前模式报名').toContain("aria-label={t('{mode}位宽方案', { mode: t(mode) })}");

    const part = read('src/components/PartSearchDialog.tsx');
    expect(part, '部件搜索有 dialog 角色').toContain('role="dialog" aria-modal="true"');
    expect(part, '部件搜索有稳定可读名').toContain("aria-label={t('搜索部件')}");

    const rebind = read('src/components/RebindDialog.tsx');
    expect(rebind, '换绑弹窗有 dialog 角色').toContain('role="dialog" aria-modal="true"');
    expect(rebind, '换绑弹窗按标题报名').toContain("aria-label={t('绑定子电路实例')}");
  });

  it('已有 Esc 出路不因加语义而丢（三处监听都在）', () => {
    for (const p of ['src/components/BusWidthDialog.tsx', 'src/components/PartSearchDialog.tsx', 'src/components/RebindDialog.tsx']) {
      const s = read(p);
      const hasEsc = s.includes("if (e.key === 'Escape')") || /useEscapeClose\(on(Close|Cancel)\);/.test(s);
      expect(hasEsc, `${p} 缺 Escape 监听`).toBe(true);
    }
  });

  it('部件搜索的关闭钮不止 title，还给屏读 aria-label', () => {
    const part = read('src/components/PartSearchDialog.tsx');
    expect(part, '关闭钮具名').toContain("title={t('关闭')} aria-label={t('关闭')}");
  });
});
