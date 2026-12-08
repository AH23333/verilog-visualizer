import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

// R852 最初把两张菜单改挂控制根；后续 e83f／778e／d6c3 又改回「贴触发钮」，
// 并用固定 224px + maxWidth:none 保证窄坞不把菜单压成 36px。本闸守现行形态，
// 不再要求菜单挂控制根（那一版已被产品回退）。
describe('R852／R992：composer 权限/模型菜单固定 224 宽，贴各自触发钮不被窄坞压扁', () => {
  const source = readFileSync(resolve(process.cwd(), 'src/app/AgentComposerControls.tsx'), 'utf8').replace(/\r\n/g, '\n');
  const rootAt = source.indexOf('data-workbench-ai-composer-controls=""');
  const rootTag = source.slice(rootAt, source.indexOf("boxSizing: 'border-box'", rootAt) + 36);
  const controlRowAt = source.lastIndexOf('data-workbench-ai-manage-models');

  it('控制根与两个触发钮都是定位盒', () => {
    expect(rootTag).toContain("position: 'relative'");
    expect(source.split("style={{ position: 'relative', flex: '1 1 0', minWidth: 24 }}").length - 1).toBe(2);
  });

  it('两张菜单都挂在自己的触发钮容器内，不越出容器', () => {
    expect(source.split('<OptionMenu').length - 1).toBe(2);
    const permAt = source.indexOf('data-workbench-ai-permission=""');
    const permClose = source.indexOf('</div>', permAt);
    const permMenu = source.indexOf("openMenu === 'permission' && (", permAt);
    expect(permMenu).toBeGreaterThan(permAt);
    expect(permMenu).toBeLessThan(permClose);
    const modelAt = source.indexOf('data-workbench-ai-model-picker=""');
    const modelClose = source.indexOf('</div>', modelAt);
    const modelMenu = source.indexOf("openMenu === 'model' && (", modelAt);
    expect(modelMenu).toBeGreaterThan(modelAt);
    expect(modelMenu).toBeLessThan(modelClose);
    expect(controlRowAt).toBeGreaterThan(modelAt);
  });

  it('菜单固定 224 宽且 maxWidth:none，窄坞不再只剩一条缝', () => {
    expect(source).toContain("position: 'absolute', bottom: 'calc(100% + 4px)', left: 0, width: 224, maxWidth: 'none'");
  });

  it('权限菜单左贴、模型菜单右贴，展开时箭头翻转', () => {
    const permMenuAt = source.indexOf("openMenu === 'permission' && (");
    const permMenu = source.slice(permMenuAt, source.indexOf('confirmation={permissionConfirm', permMenuAt));
    expect(permMenu).toContain('align="left"');
    const modelMenuAt = source.indexOf("openMenu === 'model' && (");
    const modelMenu = source.slice(modelMenuAt, source.indexOf('onClose={closeMenu} />', modelMenuAt));
    expect(modelMenu).toContain('align="right"');
    expect(source.split("openMenu === 'permission' ? 'rotate(180deg)' : 'none'").length - 1).toBe(1);
    expect(source.split("openMenu === 'model' ? 'rotate(180deg)' : 'none'").length - 1).toBe(1);
  });
});
