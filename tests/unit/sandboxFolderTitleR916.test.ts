/**
 * R916：沙盒文件树文件夹行只有 aria-label 全名，可见名 span 省略后无 title；
 * 同树文件行早就有 title={f.name}，鼠标用户对长文件夹名没有任何补全路径。
 * 真窗 gates.html 种 74 字无断点文件夹：800 档 span 宽 179、scrollWidth 423、title 空。
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const src = readFileSync(resolve(process.cwd(), 'src/components/SandboxFileTree.tsx'), 'utf8').replace(/\r\n/g, '\n');

describe('R916：沙盒文件树长文件夹名无悬停全名', () => {
  it('文件夹名 span 带 title={child.name}', () => {
    expect(src).toContain("<span title={child.name} style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', textAlign: 'left' }}>{child.name}</span>");
  });
});
