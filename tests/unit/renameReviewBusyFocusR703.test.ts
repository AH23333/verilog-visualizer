import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R703：跨文件改名清单忙碌不夺焦', () => {
  const source = readFileSync(resolve(process.cwd(), 'src/app/RenameReview.tsx'), 'utf8');

  it('关闭/全选/全不选/取消四钮改 aria-disabled', () => {
    expect(source).toContain('data-workbench-rename-close aria-label={t(\'关闭\')} aria-disabled={busy || undefined}');
    expect(source).toContain('data-workbench-rename-select-all aria-disabled={busy || undefined}');
    expect(source).toContain('data-workbench-rename-select-none aria-disabled={busy || undefined}');
    expect(source).toContain('data-workbench-rename-cancel aria-disabled={busy || undefined}');
    expect(source).not.toContain('disabled={busy}');
  });

  it('命中复选框改 aria-disabled，执行期/完成期 onChange 短路', () => {
    expect(source).toContain("aria-disabled={busy || s.phase === 'done' || undefined}");
    expect(source).toContain("if (!busy && s.phase !== 'done') setHitChecked(i, e.target.checked);");
    expect(source).not.toContain("disabled={busy || s.phase === 'done'}");
  });

  it('四钮点击在忙碌期不关窗/不改勾选', () => {
    expect(source).toContain('if (!busy) closeRenameReview();');
    expect(source).toContain('if (!busy) setAllHitsChecked(true);');
    expect(source).toContain('if (!busy) setAllHitsChecked(false);');
  });
});
