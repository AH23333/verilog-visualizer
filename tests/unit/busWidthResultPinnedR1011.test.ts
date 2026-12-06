import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R1011：位宽弹窗结果行固定在页脚上方', () => {
  const source = readFileSync(resolve(process.cwd(), 'src/components/BusWidthDialog.tsx'), 'utf8').replace(/\r\n/g, '\n');
  const css = readFileSync(resolve(process.cwd(), 'src/index.css'), 'utf8').replace(/\r\n/g, '\n');
  const en = readFileSync(resolve(process.cwd(), 'src/i18n/en.ts'), 'utf8').replace(/\r\n/g, '\n');

  it('结果块在滚动内容之外，且短窗有收紧规则', () => {
    expect(source).toContain("data-bus-result=\"\"");
    expect(source).toContain("flex: 'none', margin: '8px 18px 12px'");
    expect(source.indexOf('data-bus-result=""')).toBeGreaterThan(source.indexOf('data-bus-groups=""'));
    expect(css).toContain('[data-bus-sub] { display: none !important; }');
    expect(css).toContain('[data-bus-totals] button, [data-bus-groups] button { padding: 3px 8px !important; }');
  });

  it('英文端口说明带前导空格，不再粘成 bits(ports', () => {
    expect(en).toContain("'（端口 {ports}）': ' (ports {ports})'");
    expect(en).not.toContain("'（端口 {ports}）': '(ports {ports})'");
  });
});
