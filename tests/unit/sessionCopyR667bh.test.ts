import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = join(__dirname, '..', '..');
const read = (p: string) => readFileSync(join(root, p), 'utf8');

describe('R667bh 会话弹层统一叫会话', () => {
  it('删除/分叉面板不再混用「线程」', () => {
    const s = read('src/app/AIPanel.tsx');
    const start = s.indexOf('data-workbench-ai-thread-menu');
    const end = s.indexOf('data-workbench-ai-thread-mutation-cancel');
    const block = s.slice(start, end);
    expect(block).not.toContain('线程');
    expect(block).not.toContain('OpenCode 历史');
    expect(block).toContain('这个会话还没有可用于分叉的历史。');
    expect(block).toContain('不能删除最后一个会话。请先新建会话。');
    expect(block).toContain('删除当前会话及其 AI 服务记录；此操作不可撤销。');
  });

  it('最后一个会话的失败话术与界面同词', () => {
    const s = read('src/app/threadMutations.ts');
    expect(s).toContain("t('不能删除最后一个会话。')");
    expect(s).not.toContain('禁止删除最后一颗线程');
    const en = read('src/i18n/en.ts');
    expect(en).not.toContain('当前会话还没有绑定 OpenCode 历史。');
    expect(en).not.toContain('禁止删除最后一颗线程。');
  });
});
