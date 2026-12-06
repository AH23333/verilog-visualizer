import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R1022：状态机转移行校验失败聚焦并滚入', () => {
  const source = readFileSync(resolve(process.cwd(), 'src/components/FsmTableModal.tsx'), 'utf8').replace(/\r\n/g, '\n');

  it('showError 在下一帧 focus 出错控件并滚进正文', () => {
    expect(source).toContain('const showError = (selector: string, msg: string) => {');
    expect(source).toContain("const el = panelRef.current?.querySelector<HTMLElement>(selector);");
    expect(source).toContain('el?.focus();');
    expect(source).toContain("el?.scrollIntoView({ block: 'nearest' });");
  });

  it('元数据与行内五类错误各带回焦选择器', () => {
    expect(source).toContain('showError(\'[data-fsm-meta="states"]\'');
    expect(source).toContain('showError(\'[data-fsm-meta="init"]\'');
    expect(source).toContain('`[data-fsm-row="${i}"] [data-fsm-state="state_in"]`');
    expect(source).toContain('`[data-fsm-row="${i}"] [data-fsm-state="state_out"]`');
    expect(source).toContain('`[data-fsm-row="${i}"] [data-fsm-bin="in"]`');
    expect(source).toContain('`[data-fsm-row="${i}"] [data-fsm-bin="out"]`');
  });

  it('apply 内不再有只写红字的 setErr 分支', () => {
    expect(source).not.toContain('setErr(t(');
    expect(source).toContain('setErr(msg);');
  });
});
