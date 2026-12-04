import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = readFileSync(resolve(process.cwd(), 'src/canvas/SettingsPanel.tsx'), 'utf8').replace(/\r\n/g, '\n');

describe('R709：设置面板忙碌期控件保留焦点', () => {
  it('草稿输入框改 readOnly + aria-disabled，忙碌期不吸键', () => {
    expect(src.match(/readOnly=\{busy\}/g)).toHaveLength(2);
    expect(src.match(/onChange=\{\(e\) => \{ if \(!busy\) setDraft\(e\.target\.value\); \}\}/g)).toHaveLength(2);
    expect(src).toContain('aria-disabled={busy || undefined}');
  });

  it('布尔/枚举控件改 aria-disabled，变更短路', () => {
    expect(src).toContain("checked={v === true} aria-disabled={busy || undefined}");
    expect(src).toContain("if (!busy) commit(e.target.checked);");
    expect(src).toContain("if (!busy) commit(spec.type === 'number' ? Number(e.target.value) : e.target.value);");
    expect(src).not.toContain('disabled={busy}');
  });

  it('窗口打开方式、编辑器设置与恢复默认钮同款保留焦点', () => {
    expect(src).toContain('aria-disabled={busy === s.kind || undefined}');
    expect(src).toContain('if (busy !== s.kind) void pick(');
    expect(src).toContain('aria-disabled={busy === s.key || undefined}');
    expect(src).toContain('if (busy !== s.key) void commit(s, e.target.value);');
    expect(src).toContain("aria-disabled={!!busy[k] || undefined}");
    expect(src).toContain('if (!busy[k]) commit(k, spec.def as string | number | boolean);');
    expect(src).not.toMatch(/(?<!aria-)disabled=\{/);
  });
});
