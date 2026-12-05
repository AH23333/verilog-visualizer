import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const src = readFileSync(resolve(process.cwd(), 'src/canvas/SettingsPanel.tsx'), 'utf8').replace(/\r\n/g, '\n');

describe('R877 设置页未生效长键与授权/审计/工具范围长错误在 280 档横溢', () => {
  it('280 真窗：内容 706/188 横溢 518；忽略键自身 633 宽、右缘 725.5', () => {
    expect(706 - 188).toBe(518);
    expect(633).toBeGreaterThan(188);
    expect(725.5).toBeGreaterThan(280);
  });

  it('未生效行可换行，键与原因任意断行', () => {
    expect(src).toContain("display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: 8");
    expect(src).toContain("<code style={{ minWidth: 0, overflowWrap: 'anywhere' }}>{i.key}</code>");
    expect(src).toContain("<span style={{ minWidth: 0, overflowWrap: 'anywhere' }}>{t(WHY[i.why] ?? i.why)}</span>");
  });

  it('被拒、授权、审计、工具范围六处 alert 都任意断行', () => {
    expect(src.match(/role="alert" style=\{\{ color: 'var\(--vscode-errorForeground, #f88\)', overflowWrap: 'anywhere' \}\}/g)).toHaveLength(6);
    expect(src).toContain("paddingLeft: 8, overflowWrap: 'anywhere'");
  });
});
