import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R963：窄坞 composer 控件不小于 24px 命中目标', () => {
  const source = readFileSync(resolve(process.cwd(), 'src/app/AgentComposerControls.tsx'), 'utf8').replace(/\r\n/g, '\n');
  const css = readFileSync(resolve(process.cwd(), 'src/app/ide.css'), 'utf8').replace(/\r\n/g, '\n');

  it('权限/模型 trigger 及其半栏都不再允许压到 24px 以下', () => {
    const trigger = source.slice(source.indexOf('const triggerStyle'), source.indexOf('const actionStyle'));
    expect(trigger).toContain('minWidth: 24');
    expect(trigger).not.toContain('minWidth: 0');
    const permissionWrap = source.slice(source.indexOf('ref={permissionTriggerRef}') - 240, source.indexOf('ref={permissionTriggerRef}'));
    const modelWrap = source.slice(source.indexOf('ref={modelTriggerRef}') - 240, source.indexOf('ref={modelTriggerRef}'));
    expect(permissionWrap).toContain('minWidth: 24');
    expect(modelWrap).toContain('minWidth: 24');
  });

  it('窄坞收起「模型管理」文字，三颗图标同排且 aria 全义保留', () => {
    expect(source).toContain('data-vv-manage-models-label');
    expect(source).toContain("aria-label={t('模型管理')}");
    expect(css).toContain('[data-workbench-ai-compact-w="1"] [data-vv-trigger-label] { display: none; }');
    expect(css).toContain('[data-workbench-ai-compact-w="1"] [data-vv-manage-models-label] { display: none; }');
  });
});
