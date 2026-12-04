import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { EN } from '../../src/i18n/en';
import { SHARED_VOCAB } from '../../src/i18n';

const REPO = join(__dirname, '..', '..');
const code = readFileSync(join(REPO, 'src/canvas/CanvasApp.tsx'), 'utf8');

describe('R667rr 英文表孤儿键清算', () => {
  it('两颗死键已摘，条件键登记进 SHARED_VOCAB', () => {
    expect(EN['{level}：{text}']).toBeUndefined();
    expect(EN['通知（{n} 条未读）']).toBeUndefined();
    expect(SHARED_VOCAB.has('电路画布工作区')).toBe(true);
    expect(EN['电路画布工作区']).toBeTruthy();
    // 条件键的使用点在场（三目两臂），不是凭空的登记
    expect(code).toContain("t(embedded ? '电路画布工作区' : '电路画布')");
  });
});
