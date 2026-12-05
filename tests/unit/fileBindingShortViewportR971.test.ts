import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R971：文件绑定弹窗 280×360 页脚回到视口内', () => {
  const source = readFileSync(resolve(process.cwd(), 'src/components/SandboxFileBindingDialog.tsx'), 'utf8').replace(/\r\n/g, '\n');

  it('长文件名标题单行省略并保留全名 title', () => {
    expect(source).toContain('<h2 title={fileName}');
    expect(source).toContain("textOverflow: 'ellipsis', whiteSpace: 'nowrap'");
  });

  it('绑定列表允许收缩，页脚不再被 100px 最小高顶出面板', () => {
    expect(source).toContain("flex: 1, overflow: 'auto', marginBottom: 16, minHeight: 0");
    expect(source).not.toContain('minHeight: 100');
  });

  it('确定/取消仍在面板末尾，遮罩点击与焦点逻辑未改', () => {
    expect(source).toContain('data-vv-ok');
    expect(source).toContain("onClick={(e) => {\n        if (e.target === e.currentTarget) onCancel();");
  });
});
