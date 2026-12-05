import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { dialogOwnsFocus } from '../../src/lib/useDialogFocus';

const source = (): string => readFileSync(resolve(process.cwd(), 'src/lib/useDialogFocus.ts'), 'utf8').replace(/\r\n/g, '\n');

describe('R886 底层对话框抢走上层 QuickInput 的 Tab 焦点', () => {
  it('焦点在同一张框或包住 root 的外层框里，本层照常 trap', () => {
    const root = {} as HTMLElement;
    const self = root;
    const wrapper = { contains: (n: unknown) => n === root } as unknown as HTMLElement;
    expect(dialogOwnsFocus(root, { closest: () => self } as unknown as Element)).toBe(true);
    expect(dialogOwnsFocus(root, { closest: () => wrapper } as unknown as Element)).toBe(true);
    expect(dialogOwnsFocus(root, null)).toBe(true);
  });

  it('焦点落在兄弟/后开/内嵌的另一张对话框里，本层让路', () => {
    const root = {} as HTMLElement;
    const other = { contains: () => false } as unknown as HTMLElement;
    const active = { closest: () => other } as unknown as Element;
    expect(dialogOwnsFocus(root, active)).toBe(false);
  });

  it('Tab handler 在取焦点环之前先问归属', () => {
    const s = source();
    expect(s).toContain('export function dialogOwnsFocus(root: HTMLElement, active: Element | null): boolean {');
    expect(s).toContain('if (!dialogOwnsFocus(root, document.activeElement)) return;');
    const at = s.indexOf('if (!dialogOwnsFocus(root, document.activeElement)) return;');
    expect(at).toBeLessThan(s.indexOf('root.querySelectorAll<HTMLElement>(FOCUSABLE)'));
  });
});
