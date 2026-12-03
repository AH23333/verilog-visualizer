import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = join(__dirname, '..', '..');
const panel = readFileSync(join(root, 'src/app/AIPanel.tsx'), 'utf8');

describe('R667cw 会话搜索结果：当前会话不再只靠底色', () => {
  const start = panel.indexOf('data-workbench-ai-thread-search-panel');
  const end = panel.indexOf('data-workbench-ai-thread-rename-panel');
  const block = panel.slice(start, end);

  it('当前会话带 aria-current，屏读能听出选中', () => {
    expect(block).toContain("aria-current={meta.id === list.activeId ? 'true' : undefined}");
  });

  it('当前会话有钩形图标（形状差异，⛔ 只靠底色）', () => {
    expect(block).toContain('codicon-check');
    expect(block).toContain('aria-hidden="true"');
  });

  it('搜索在途有可见状态（⛔ 旧结果无提示地挂着）', () => {
    expect(block).toContain('data-workbench-ai-thread-search-loading');
    expect(block).toContain("t('正在搜索会话…')");
    expect(block).toContain('role="status"');
  });

  it('搜索读失败有错误脸并收掉在途态（⛔ 永远「正在搜索」）', () => {
    expect(block).toContain('data-workbench-ai-thread-search-error');
    expect(block).toContain("t('搜索会话失败，请重试。')");
    expect(block).toContain('data-workbench-ai-thread-search-retry');
    expect(block).toContain('void runSearch(query);');
    expect(panel).toContain('setResults([]);');
    expect(panel).toContain('setSearchError(true);');
    expect(panel).toContain('if (seq === searchSeq.current) setSearching(false);');
  });

  it('连续输入合并成一次读（150ms 防抖，关闭/卸载清钟）', () => {
    expect(panel).toContain('const searchTimer = useRef');
    expect(panel).toContain('searchTimer.current = setTimeout(() =>');
    expect(panel).toContain('}, 150);');
    expect(panel).toContain('clearTimeout(searchTimer.current)');
  });
});
