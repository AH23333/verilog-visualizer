import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = readFileSync(resolve(process.cwd(), 'src/components/SandboxToolbar.tsx'), 'utf8').replace(/\r\n/g, '\n');

describe('R710：沙盒工具条状态变化不夺焦', () => {
  it('运行/暂停切换时单步钮保留焦点', () => {
    expect(src).toContain('aria-disabled={running || undefined}');
    expect(src).toContain('if (!running) handleStep();');
  });

  it('撤销/重做/旋转/保存/自定义门改 aria-disabled 并短路', () => {
    expect(src).toContain('aria-disabled={!canUndo || undefined}');
    expect(src).toContain('aria-disabled={!canRedo || undefined}');
    expect(src).toContain('aria-disabled={!selCount || undefined}');
    expect(src).toContain('aria-disabled={!activeFile || undefined}');
    expect(src).toContain('if (activeFile) handleSave();');
    expect(src).toContain('if (activeFile) setSavingGate(true);');
  });

  it('导出/绑定/DRC 同款 aria-disabled，文件态变化不踢焦点', () => {
    expect(src).toContain('if (activeFile) handleExportSvg();');
    expect(src).toContain('if (activeFile) handleExportNetlist();');
    expect(src).toContain('if (activeFile) handleExportDjs(activeFile);');
    expect(src).toContain("aria-disabled={!activeFile || activeFile.kind === 'gate' || undefined}");
    expect(src).toContain('if (activeFile) onRunDrc();');
    expect(src).not.toMatch(/(?<!aria-)disabled=\{/);
  });
});
