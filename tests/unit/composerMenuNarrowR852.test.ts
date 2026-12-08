import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R852：composer 权限/模型菜单改挂控制根，窄坞不再被半栏卡成 36px', () => {
  const source = readFileSync(resolve(process.cwd(), 'src/app/AgentComposerControls.tsx'), 'utf8').replace(/\r\n/g, '\n');
  const rootAt = source.indexOf('data-workbench-ai-composer-controls=""');
  const rootTag = source.slice(rootAt, source.indexOf("boxSizing: 'border-box'", rootAt) + 36);
  const controlRowAt = source.indexOf('data-workbench-ai-manage-models');
  const menuAt = source.indexOf("</div>\n      {openMenu === 'permission' && (\n        <OptionMenu");

  it('控制根是菜单的定位盒', () => {
    expect(rootTag).toContain("position: 'relative'");
    expect(menuAt).toBeGreaterThan(controlRowAt);
  });

  it('两张菜单都在控制行之后挂根，不再住 trigger 半栏', () => {
    expect(source.split('<OptionMenu').length - 1).toBe(2);
    const permTrigger = source.slice(source.indexOf('data-workbench-ai-permission=""'), source.indexOf('data-workbench-ai-model-picker=""'));
    const modelTrigger = source.slice(source.indexOf('data-workbench-ai-model-picker=""'), controlRowAt);
    expect(permTrigger).not.toContain('<OptionMenu');
    expect(modelTrigger).not.toContain('<OptionMenu');
  });

  it('菜单宽仍 240，上界吃控制根整宽（maxWidth 100%）', () => {
    expect(source).toContain("position: 'absolute', bottom: 'calc(100% + 4px)', left: 0, width: 240, maxWidth: '100%'");
  });

  it('模型菜单也从控制根左缘展开，不再单独右贴根缘', () => {
    const modelMenuAt = source.indexOf("openMenu === 'model' && (");
    const modelMenu = source.slice(modelMenuAt, source.indexOf('onClose={closeMenu} />', modelMenuAt));
    expect(modelMenu).not.toContain('align="right"');
  });
});
