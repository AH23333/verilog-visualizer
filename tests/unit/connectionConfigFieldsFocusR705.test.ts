import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R705：连接配置表单字段忙碌不夺焦', () => {
  const source = readFileSync(resolve(process.cwd(), 'src/app/AgentConnectionConfig.tsx'), 'utf8');

  it('四个文本字段改 readOnly + aria-disabled，提交期焦点留在字段内', () => {
    expect((source.match(/readOnly=\{controlsDisabled\}/g) ?? []).length).toBe(3);
    expect((source.match(/aria-disabled=\{controlsDisabled \|\| undefined\}/g) ?? []).length).toBe(6);
    expect(source).not.toContain('disabled={controlsDisabled}');
  });

  it('供应商下拉与清除钮改 aria-disabled，变更/点击有短路', () => {
    expect(source).toContain('if (!controlsDisabled) chooseProvider(event.target.value);');
    expect(source).toContain('aria-disabled={controlsDisabled || undefined}');
    expect(source).toContain('if (controlsDisabled) return;');
    expect(source).toContain("updateDraft({ ...draft, apiKey: draft.apiKey === '' ? null : '' });");
  });

  it('三个 onChange 都带 controlsDisabled 闸', () => {
    expect(source).toContain('if (!controlsDisabled) updateDraft({ ...draft, baseUrl: event.target.value });');
    expect(source).toContain('if (!controlsDisabled) updateDraft({ ...draft, model: event.target.value });');
    expect(source).toContain('if (!controlsDisabled) updateDraft({ ...draft, apiKey: event.target.value });');
  });

  it('字段灰态覆盖 input/select', () => {
    expect(source).toContain("input[aria-disabled='true']");
    expect(source).toContain("select[aria-disabled='true']");
  });
});
