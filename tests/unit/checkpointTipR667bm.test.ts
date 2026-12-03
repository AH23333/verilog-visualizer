import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = join(__dirname, '..', '..');
const read = (p: string) => readFileSync(join(root, p), 'utf8');

describe('R667bm 检查点按钮 title 不再倒 git stderr', () => {
  it('原始原因只留 data 属性，可见 title 说人话', () => {
    const s = read('src/app/CheckpointInbox.tsx');
    expect(s).toContain('data-vv-cp-why={canCode ? undefined : c.why ?? \'\'}');
    expect(s).toContain("title={canCode ? undefined : t('这个检查点没有代码快照，只能回退会话。')}");
    expect(s).not.toContain('代码档不可退：');
    expect(s).not.toContain('${c.why');
  });

  it('三档按钮的禁用原因都按能不能退说具体话', () => {
    const s = read('src/app/CheckpointInbox.tsx');
    for (const k of [
      '这个检查点的会话已失效（后台重启过），只能回退代码。',
      '没有代码快照，只能回退会话。',
      '会话已失效，只能回退代码。',
      '只回退会话上下文，代码保持不动。',
      '只回退代码，聊天和上下文保持不动。',
    ]) expect(s, `缺禁用话术：${k}`).toContain(k);
    expect(s).not.toContain('sidecar 重启过');
  });

  it('真机闸改读 data-vv-cp-why，且反向断言 title 不再带 git', () => {
    const gate = read('tests/r426-real-checkpoint-gate.cjs');
    expect(gate).toContain("nocode?.getAttribute('data-vv-cp-why')");
    expect(gate).toContain("!/git/.test(s7.title + s7.chip)");
  });

  it('词条进表', () => {
    const en = read('src/i18n/en.ts');
    for (const k of [
      "'这个检查点没有代码快照，只能回退会话。'",
      "'这个检查点的会话已失效（后台重启过）。'",
      "'会话已失效，只能回退代码。'",
    ]) expect(en).toContain(k);
  });
});
