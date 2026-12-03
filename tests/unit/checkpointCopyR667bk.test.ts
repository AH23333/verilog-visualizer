import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = join(__dirname, '..', '..');
const read = (p: string) => readFileSync(join(root, p), 'utf8');

describe('R667bk 检查点回滚说人话', () => {
  it('说明不再念 git 影子/agent/bash/opencode', () => {
    const s = read('src/app/CheckpointInbox.tsx');
    expect(s).toContain('每条消息前自动留一个还原点：代码和会话上下文都能回退。');
    expect(s).not.toContain('git 影子罩住代码面');
    expect(read('src/app/checkpointFace.ts')).toContain('检查点回滚：每条消息前自动留一个还原点（代码和会话），三种退法');
  });

  it('行内状态改成有/无，不再用抽象 ✓/影子', () => {
    const s = read('src/app/CheckpointInbox.tsx');
    expect(s).toContain("canCode ? t('有代码') : t('无快照')");
    expect(s).toContain("canSession ? t('有会话') : t('会话断')");
    const en = read('src/i18n/en.ts');
    expect(en).toContain("'有代码': 'code'");
    expect(en).toContain("'无快照': 'no snapshot'");
    expect(en).toContain("'有会话': 'session'");
  });

  it('加载/空态/失败也不念宿主名册', () => {
    const s = read('src/app/CheckpointInbox.tsx');
    expect(s).toContain("t('正在读取检查点…')");
    expect(s).toContain("t('检查点读取失败：{msg}', { msg: err })");
    expect(s).toContain('还没有检查点。发一条消息后会自动留一个');
    expect(s).not.toContain('正在问宿主名册');
  });
});
