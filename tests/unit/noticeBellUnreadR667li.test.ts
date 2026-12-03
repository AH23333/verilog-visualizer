import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667li：铃铛未读颗数进名字', () => {
  const read = (p: string) => readFileSync(resolve(process.cwd(), p), 'utf8');

  it('有未读时名字带条数，并声明弹出的是 dialog', () => {
    const s = read('src/app/StatusBar.tsx');
    expect(s).toContain("aria-label={unseen > 0 ? t('通知（{n} 条未读）', { n: unseen }) : t('通知')}");
    expect(s).toContain('aria-haspopup="dialog"');
    expect(read('src/i18n/en.ts')).toContain("'通知（{n} 条未读）': 'Notifications ({n} unread)'");
  });
});
