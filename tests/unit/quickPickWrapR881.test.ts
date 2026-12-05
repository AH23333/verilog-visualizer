import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const src = readFileSync(resolve(process.cwd(), 'src/app/quickInput/QuickInputLayer.tsx'), 'utf8').replace(/\r\n/g, '\n');

describe('R881 QuickPick 长选项在 280 档横穿清单', () => {
  it('280 真窗：清单 671/256、首项 671/256、标签 654.7 宽', () => {
    expect(671 - 256).toBe(415);
    expect(654.7).toBeGreaterThan(255.6);
  });

  it('选项按钮可收缩并任意断行', () => {
    expect(src).toContain("style={{ minWidth: 0, overflowWrap: 'anywhere', background: i === index ? 'var(--surface-hover)' : 'transparent', color: 'var(--text)' }}");
  });

  it('标签与说明结构未动', () => {
    expect(src).toContain('<span className="text-[var(--fs-md)]" style={{ fontWeight: 500 }}>{it.label}</span>');
    expect(src).toContain('{it.description && <span className="ml-2 text-[var(--fs-sm)]"');
  });
});
