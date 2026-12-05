/**
 * R915：IOPanel 行名 `<span>` 有 ellipsis 但没有 title。真窗 800/320/280 下
 * 87 字无断点输入名都被截成 119.3 宽（scrollWidth 370），悬停只出父行那句
 * 「点击切换该输入的状态」，全名在界面上无处可读。修：名字 span 自带 title=全名。
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const src = readFileSync(resolve(process.cwd(), 'src/components/IOPanel.tsx'), 'utf8').replace(/\r\n/g, '\n');

describe('R915：I/O 面板长信号名无全名补全', () => {
  it('名字 span 带 title 全名且保留省略号', () => {
    expect(src).toContain("<span title={it.label} style={{ flex: 1, fontFamily: 'monospace', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{it.label}</span>");
  });
});
