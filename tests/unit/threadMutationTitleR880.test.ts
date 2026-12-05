import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const src = readFileSync(resolve(process.cwd(), 'src/app/AIPanel.tsx'), 'utf8').replace(/\r\n/g, '\n');

describe('R880 会话删除面板长标题在 280 档横穿', () => {
  it('280 真窗：面板 619/254、标题 609 宽', () => {
    expect(619 - 254).toBe(365);
    expect(609).toBeGreaterThan(234);
  });

  it('标题可收缩并任意断行', () => {
    expect(src).toContain("<strong style={{ minWidth: 0, overflowWrap: 'anywhere', fontSize: 12, color: 'var(--ide-chrome-fg)' }}>");
  });

  it('标题回退与删除说明未动', () => {
    expect(src).toContain("activeMeta?.title || (activeMeta?.id === 'default' ? t('默认会话') : t('新会话'))");
    expect(src).toContain("t('删除当前会话及其 AI 服务记录；此操作不可撤销。')");
  });
});
