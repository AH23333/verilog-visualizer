import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667wh：沙盒侧栏补 complementary 地标与名', () => {
  const src = readFileSync(resolve(process.cwd(), 'src/components/SandboxSidebar.tsx'), 'utf8');

  it('展开态根是带面板名的 complementary，折叠态不受影响', () => {
    expect(src).toContain('<div data-sandbox-sidebar role="complementary"');
    expect(src).toContain("aria-label={t(SANDBOX_PANEL_TITLE[panel as keyof typeof SANDBOX_PANEL_TITLE] || '文件')}");
    expect(src).toContain('data-sandbox-sidebar-expand');
  });
});
