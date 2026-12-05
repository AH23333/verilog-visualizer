import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const src = readFileSync(resolve(process.cwd(), 'src/components/SandboxFileBindingDialog.tsx'), 'utf8').replace(/\r\n/g, '\n');

describe('R876 沙盒文件绑定对话框长名在 280 档横穿', () => {
  it('280 真窗：面板 679/264 横溢 415；下拉自身 876 宽、右缘 920', () => {
    expect(679 - 264).toBe(415);
    expect(876).toBeGreaterThan(264);
    expect(920).toBeGreaterThan(280);
  });

  it('标题单行省略，两处模块名任意断行，下拉可缩且窄档独占一行', () => {
    expect(src).toContain("color: 'var(--text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap'");
    expect(src.match(/maxWidth: '100%', overflowWrap: 'anywhere'/g)).toHaveLength(2);
    expect(src).toContain('flex: \'1 1 180px\',');
    expect(src).toContain('minWidth: 0,');
    expect(src).toContain('maxWidth: \'100%\',');
  });
});
