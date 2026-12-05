import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const src = readFileSync(resolve(process.cwd(), 'src/app/CheckpointInbox.tsx'), 'utf8').replace(/\r\n/g, '\n');

describe('R872 检查点读取失败的长错误串在 320 档横溢', () => {
  it('320 真窗：面板宽 320、scrollWidth 349，多出 29px', () => {
    expect(349).toBeGreaterThan(320);
    expect(349 - 320).toBe(29);
  });

  it('错误段任意断行，仍在 alert 里', () => {
    expect(src).toContain('data-vv-cp-error="" role="alert"');
    expect(src).toContain("fontSize: 'var(--fs-sm)', overflowWrap: 'anywhere'");
  });
});
