/**
 * UI 拉齐批 B24：「重新加载窗口」命令——**脏守卫算子**（纯逻辑，node 单测直跑）。
 *
 * 口径（照 VS Code Developer: Reload Window＋本壳 closeGuard 同族纪律，⛔ 自发明）：
 *   · 重载＝整窗销毁重建（未保存的编辑器改动全丢）——**有脏必拦**（showConfirm danger 档）；
 *   · 无脏＝直载不弹框（⛔ 每次重载都问一遍＝把用户点麻）；
 *   · confirm/reload 都是注入（⛔ 这里摸 window/showConfirm——node 直跑真值）。
 */

export interface ReloadWindowOpts {
  /** 脏格颗数（调用方现数——isDirtyPanel 的投影）。 */
  dirtyCount: number;
  /** 有脏时的确认框（确认＝true）。 */
  confirm: (dirtyCount: number) => Promise<boolean>;
  /** 真重载（调用方给 window.location.reload——⛔ 算子里摸 window）。 */
  reload: () => void;
}

/** 守卫流程：无脏直载；有脏先问，确认才载。交「载了没有」（测试断言点）。 */
export async function reloadWindowGuarded(opts: ReloadWindowOpts): Promise<boolean> {
  if (opts.dirtyCount <= 0) {
    opts.reload();
    return true;
  }
  if (!(await opts.confirm(opts.dirtyCount))) return false;
  opts.reload();
  return true;
}
