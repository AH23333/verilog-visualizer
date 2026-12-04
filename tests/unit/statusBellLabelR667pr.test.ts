import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667pr：状态栏铃铛可访问名含可见角标', () => {
  it('未读数放在可访问名开头，axe label-content-name-mismatch 才能分词命中', () => {
    const s = readFileSync(resolve(process.cwd(), 'src/app/StatusBar.tsx'), 'utf8');
    expect(s).toContain("aria-label={unseen > 0 ? t('{n} 条未读通知', { n: unseen }) : t('通知')}");
    expect(s).toContain('{unseen > 0 && <span className="ide-status-bell-badge"');
    const i18n = readFileSync(resolve(process.cwd(), 'src/i18n/en.ts'), 'utf8');
    expect(i18n).toContain("'{n} 条未读通知': '{n} unread notifications'");
  });
});
