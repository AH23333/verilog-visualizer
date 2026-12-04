import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R814：角标进状态栏后退成 status，只在浮层态当地标', () => {
  const s = (): string => readFileSync(resolve(process.cwd(), 'src/lib/host/statusDock.ts'), 'utf8').replace(/\r\n/g, '\n');

  it('状态栏分支持 status；独立页浮层分支才用 complementary', () => {
    expect(s()).toContain("sb.appendChild(host);\n      host.setAttribute('role', 'status');");
    expect(s()).toContain("host.setAttribute('role', 'complementary');\n    if (host.parentElement !== document.body)");
  });
});
