import { describe, expect, it } from 'vitest';
import { termTabFace } from '../../src/app/termSessions';

describe('R667ax 终端 tab 短脸', () => {
  it('可执行全路径收成程序名', () => {
    expect(termTabFace('C:\\WINDOWS\\system32\\cmd.exe', 'src-tauri')).toBe('cmd');
    expect(termTabFace('C:\\Program Files\\PowerShell\\7\\pwsh.exe', 'src-tauri')).toBe('pwsh');
    expect(termTabFace('cmd.exe', 'src-tauri')).toBe('cmd');
  });

  it('无名 shell 按工程目录名念，序号保留', () => {
    expect(termTabFace('shell', 'src-tauri')).toBe('src-tauri');
    expect(termTabFace('shell #2', 'src-tauri')).toBe('src-tauri #2');
    expect(termTabFace('shell #2', 'shell')).toBe('shell #2');
  });

  it('程序自改题与非 exe 路径原样', () => {
    expect(termTabFace('Windows PowerShell', 'src-tauri')).toBe('Windows PowerShell');
    expect(termTabFace('/usr/bin/bash', 'proj')).toBe('/usr/bin/bash');
    expect(termTabFace('', 'src-tauri')).toBe('src-tauri');
  });
});
