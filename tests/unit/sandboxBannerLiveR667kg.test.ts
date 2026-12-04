import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/components/SandboxCanvas.tsx'), 'utf8');

describe('R667kg：沙盒绑定横幅即时播报', () => {
  it('循环依赖与硬缺失为 alert，同名兜底提示为 status', () => {
    const s = src();
    expect(s).toContain('data-sb-cycle-warn role="alert"');
    expect(s).toContain('data-sb-bind-hard role="alert"');
    // R667su：audit 横幅带「写全配置」按钮，role=status 落在文本 span，
    // 按钮增删不触发整条重播。
    expect(s).toMatch(/data-sb-bind-audit[\s\S]{0,420}?<span role="status">/);
    expect(s, '兜底说明句在册').toContain('个子部件实例靠');
  });
});
