import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const source = (): string => readFileSync(resolve(process.cwd(), 'src/components/SandboxExpandModal.tsx'), 'utf8').replace(/\r\n/g, '\n');

describe('R925：内部电路弹窗页脚在 320/280 挤没摘要并右溢', () => {
  it('页脚允许换行，摘要留 200px 伸缩底线可省略', () => {
    const s = source();
    expect(s).toContain("gap: 10, flexWrap: 'wrap'");
    expect(s).toContain("flex: '1 1 200px', minWidth: 0, overflow: 'hidden'");
  });

  it('摘要文案收成一份并挂 title，完整还原/渲染来源仍逐字保留', () => {
    const s = source();
    expect(s).toContain('const footerNote = [');
    expect(s).toContain('title={footerNote}');
    expect(s).toContain("t('完整还原 · ')");
    expect(s).toContain("t('绑定门定义渲染 · 与编译模式钻取同一管线')");
    expect(s).toContain("t('旧档内嵌快照渲染（定义缺失兜底）')");
  });
});
