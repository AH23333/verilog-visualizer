import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const controls = () => readFileSync(resolve(process.cwd(), 'src/app/AgentComposerControls.tsx'), 'utf8');
const panel = () => readFileSync(resolve(process.cwd(), 'src/app/AIPanel.tsx'), 'utf8');

describe('R667ts：AI 输入区移除型控件的焦点交接', () => {
  it('移除附件后焦点落到下一颗移除钮，没了落到添加文件钮', () => {
    const s = controls();
    expect(s).toContain('focusAfterAttachmentRemoval');
    const start = s.indexOf('const focusAfterAttachmentRemoval');
    const arm = s.slice(start, s.indexOf('const permissionTriggerRef', start));
    expect(arm).toContain("root.querySelector<HTMLElement>('[data-workbench-ai-attachment-remove]')");
    expect(arm).toContain("root.querySelector<HTMLElement>('[data-workbench-ai-add-file]')");
    expect(arm).toContain('(next ?? add)?.focus()');
    expect(s).toContain('onRemove(attachment.path); focusAfterAttachmentRemoval();');
  });

  it('移除引用后焦点回到输入框（输入框有稳定钩子）', () => {
    const p = panel();
    expect(p).toContain('data-workbench-ai-composer-input');
    const at = p.indexOf('data-workbench-ai-composer-quote-dismiss');
    expect(at).toBeGreaterThan(0);
    const arm = p.slice(at, at + 500);
    expect(arm).toContain("document.querySelector<HTMLElement>('[data-workbench-ai-composer-input]')?.focus()");
  });
});
