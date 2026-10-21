/**
 * 桌面壳文件桥调用点（R161）：方法名集中此文件——vscodeShell 的「前端调用表」读本文件为第三源，
 * Home/DocApp ⛔ 自行拼字符串调这颗方法（调用面漂移＝桌面壳静默 404）。
 */
import { rpc } from './vscodeHost';

export interface DocsList { docs: string[] }
export function bridgeListDocs(): Promise<DocsList> {
  return rpc<DocsList>('listDocs', {});
}
export function bridgeOpenDoc(path: string): Promise<{ opened: string }> {
  return rpc<{ opened: string }>('openDoc', { path });
}
/** 新建一份**工程里的** .djs 并当场打开（桌面壳没有宿主资源管理器，工程为空时这是唯一一条真文件起步路）。 */
export function bridgeNewDoc(name: string): Promise<{ opened: string }> {
  return rpc<{ opened: string }>('newDoc', { name });
}
/** ?open=<relpath> 参数（home→doc.html 的交接口）；无则 null。 */
export function openParam(): string | null {
  const m = /[?&]open=([^&]+)/.exec(location.search);
  if (!m) return null;
  try { return decodeURIComponent(m[1]); } catch { return null; }
}
