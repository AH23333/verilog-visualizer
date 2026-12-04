import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R700：composer 工具栏忙碌不夺焦', () => {
  const source = readFileSync(resolve(process.cwd(), 'src/app/AgentComposerControls.tsx'), 'utf8');

  it('六颗控件都改 aria-disabled，不再挂原生 disabled', () => {
    for (const needle of [
      'data-workbench-ai-add-file="" aria-haspopup="dialog" aria-disabled={disabled || undefined}',
      'data-workbench-ai-add-path="" aria-haspopup="dialog" aria-disabled={disabled || undefined}',
      'data-workbench-ai-attachment-remove="" aria-disabled={disabled || undefined}',
      'aria-disabled={disabled || !canChangePermission || undefined}',
      'aria-disabled={disabled || !canSwitchModel || undefined}',
      'data-workbench-ai-manage-models="" aria-disabled={disabled || undefined}',
    ]) expect(source).toContain(needle);
    expect(source).not.toContain('disabled={disabled}');
    expect(source).not.toContain('disabled={disabled || !canChangePermission}');
    expect(source).not.toContain('disabled={disabled || !canSwitchModel}');
  });

  it('点击/键盘都在锁定态短路', () => {
    expect(source).toContain('if (!disabled) onAddFile();');
    expect(source).toContain('if (!disabled) onAddPath();');
    expect(source).toContain('if (disabled) return; onRemove(attachment.path);');
    expect(source).toContain('if (!disabled) onManageModels();');
    expect(source).toContain('if (disabled || !canChangePermission) return;');
    expect(source).toContain('if (disabled || !canSwitchModel) return;');
  });

  it('aria-disabled 不吃 hover，附件四钮补灰态', () => {
    expect(source).toContain("button:not(:disabled):not([aria-disabled='true']):hover");
    expect(source).toContain("button[data-workbench-ai-add-file][aria-disabled='true']");
    expect(source).toContain("button[data-workbench-ai-manage-models][aria-disabled='true'] { opacity: 0.55; }");
  });
});
