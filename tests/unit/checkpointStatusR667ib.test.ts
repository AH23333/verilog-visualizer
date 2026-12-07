import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/app/CheckpointInbox.tsx'), 'utf8');

describe('R667ib：检查点错误/加载可播报', () => {
  it('读取失败是 alert，加载是 polite 状态区', () => {
    const s = src();
    expect(s).toContain('data-vv-cp-error=""');
    expect(s).toContain('import IdeError from');
    const errorCard = readFileSync(resolve(process.cwd(), 'src/app/IdeError.tsx'), 'utf8');
    expect(errorCard).toContain('role="alert"');
    expect(s).toContain('data-vv-cp-loading="" role="status" aria-live="polite"');
  });
});
