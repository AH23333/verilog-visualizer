import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = join(__dirname, '..', '..');
const src = readFileSync(join(root, 'src/canvas/SettingsPanel.tsx'), 'utf8');

describe('R667bn 设置行当前值只画一次', () => {
  it('布尔保留「开/关」文字，数字/枚举/文本不再在控件前重复念值', () => {
    expect(src).toContain("{spec.type === 'boolean' && <span>{val(v)}</span>}");
    expect(src).not.toContain('<span>{val(v)}</span>\n                        <Control');
  });

  it('控件本身照旧是唯一写入口（没有被删或换形）', () => {
    // R667sv：控件补了 label 可访问名（desc 优先，空则键名），写入口不变。
    expect(src).toContain('<Control spec={spec} v={v} busy={!!busy[k]} commit={(value) => commit(k, value)} label={desc || k}\n                          invalid={!!rs} describedBy={rs ? `set-err-${k}` : undefined} />');
  });
});
