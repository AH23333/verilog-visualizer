import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R1015：检查点错误态有就地重试', () => {
  const inbox = readFileSync(resolve(process.cwd(), 'src/app/CheckpointInbox.tsx'), 'utf8').replace(/\r\n/g, '\n');
  const dock = readFileSync(resolve(process.cwd(), 'src/app/CheckpointDock.tsx'), 'utf8').replace(/\r\n/g, '\n');

  it('错误段只在父层给了 onRetry 时出现重试钮', () => {
    expect(inbox).toContain('onRetry?: () => void;');
    expect(inbox).toContain('data-vv-cp-retry');
    expect(inbox).toContain("{onRetry && <button type=\"button\" data-vv-cp-retry");
    expect(inbox).toContain(">{t('重试')}</button>");
  });

  it('坞把重试接回同一条 pull，先清错误与旧名册', () => {
    expect(dock).toContain('onRetry={() => { setList(null); setErr(null); void pull(); }}');
  });
});
