# 400 批续跑队列（c644–c1043）

## 现态

- 已完成：c644 / R667wy、c645 / R667wz、c646 / R667y、c647 / R667z、c648 / R669、c649 / R670、c650 / R671、c651 / R672、c652 / R673、c653 / R674、c654 / R675、c655 / R676、c656 / R677、c657 / R678、c658 / R679、c659 / R680、c660 / R681、c661 / R682、c662 / R683、c663 / R684、c664 / R685、c665 / R686、c666 / R687、c667 / R688、c668 / R689、c669 / R690、c670 / R691、c671 / R692、c672 / R693、c673 / R694、c674 / R695、c675 / R696、c676 / R697、c677 / R698、c678 / R699、c679 / R700、c680 / R701、c681 / R702、c682 / R703、c683 / R704、c684 / R705、c685 / R706、c686 / R707、c687 / R708、c688 / R709、c689 / R710、c690 / R711、c691 / R712、c692 / R713、c693 / R714、c694 / R715、c695 / R716、c696 / R717、c697 / R718、c698 / R719、c699 / R720、c700 / R721、c701 / R722、c702 / R723、c703 / R724、c704 / R725、c705 / R726、c706 / R727、c707 / R728、c708 / R729、c709 / R730、c710 / R731（均已本地提交，未 push）。
- 下一批：**c711**。
- 剩余：**333 批**（c711–c1043）。
- 仓库：`D:\Visual Studio Code\Something\verilog-visualizer`，分支 `agent`。
- 目标不是凑数：每批必须有一个可复现、可验证的 UI/UX/可访问性问题，修完留定向测试与 CHANGELOG。
- 执行方式：**连续手动推进，不设定时任务**；一轮做完能做的批次再停。

## 纪律（硬约束）

1. **禁止 `git push`**，只允许本地提交。
2. **不要跑全量回归** `tests/run-all.cjs`；只跑改动面相关测试册＋`pnpm exec tsc --noEmit`。
3. 不动用户自己的未跟踪/已删除文件（`docs/ARCHITECTURE_DEEP_DIVE.html`、`docs/demo/README.md`、`.vrp/`、`.workbuddy/`、`src-tauri/.verilogviz.json`、`src-tauri/counter.v`、`src-tauri/counter/`、`src-tauri/example_counter4.v`、`src-tauri/examples/`、`test_files/新文件夹/`、`演示/`）。
4. 不杀非本任务进程；**严禁 `NtSuspendProcess`**；不操控用户桌面。
5. 每批只改被点名的面，不顺手重构；提交信息一行，`R<id>: <一句话>`。
6. 下一批号：从 `R669` 起找 CHANGELOG 未用的最小号，**跳过 R668（入口面待令）**；c 号按 c648、c649…顺延。
7. 每批完成后更新本文件「现态」与「下一批」。

## 单批流程

1. 读 `docs/CHANGELOG.md` 顶部，确认最后一批号与本文件一致。
2. 从下面「候选面」选一个，先**复现**：
   - 静态面：`rg` / TypeScript AST 审计 / 源码阅读，找出确定的错。
   - 真窗面：起一台自建 Vite（`pnpm exec vite --config vite.config.ts --port 5186 --strictPort --host 127.0.0.1`），用 `.tmpbuild/c645-probe.cjs` 作模板，改 `APP_URL`；每次源码改动后若 HMR 卡死，换新端口重启**自建**实例。
3. 修复后：
   - 新增/更新一个定向测试（优先纯函数或源码钉；能真窗量就真窗量）。
   - 只跑相关测试册＋`pnpm exec tsc --noEmit`。
   - 真窗问题必须回读：元素矩形、`elementFromPoint` 命中、`scrollHeight/clientHeight`、焦点、`pageerror` 至少一项。
4. 在 `docs/CHANGELOG.md` 顶部插入本批条目（倒序；c 号与 R 号写清；含真窗读数/测试数/tsc）。
5. `git add` 本批文件 → `git diff --cached --check` → `git commit`。
6. 更新本文件「现态」与「下一批」。

## 候选面（每次挑一个，做完记 `[已扫]` 或 `[有残余]`）

- [ ] A. AI 面板 320/367px 矮坞：检查点、审批、线程搜索、模型菜单、附件条的遮挡/滚动/焦点。
- [ ] B. 检查点册子：0/1/20 行、长 prompt、错误态、忙碌态、收起后焦点。
- [ ] C. 审批收件箱：焦点、Esc、溢出、长命令。
- [ ] D. 线程切换/搜索浮层：键盘、IME、遮挡、空态。
- [ ] E. 设置工作台：抬头、滚动、焦点陷阱、窄宽。
- [ ] F. QuickInput：IME、Tab 环、焦点回落。
- [ ] G. 右键菜单：子菜单翻转、键盘、输入域豁免。
- [ ] H. 底部面板：输出筛选、问题列表、滚动。
- [ ] I. 搜索/Peek：结果焦点、滚动、遮挡。
- [ ] J. 画布工具栏/对话框：焦点回落、Esc、窄宽。
- [ ] K. 24px 以下点击目标。
- [ ] L. `aria-controls` / `aria-expanded` 指向不存在或重复 id。
- [ ] M. 重复 DOM id（同组件多实例）。
- [ ] N. 长中文/英文串溢出、省略号、换行。
- [ ] O. 错误态/重试路径的可见串与可达性。
- [ ] P. 卸载后 setState / 监听器 / timer 泄漏。
- [ ] Q. IME 组合态 Esc/Enter 残余（逐个输入框核）。
- [ ] R. Tab 顺序与焦点陷阱（对话框/浮层）。
- [ ] S. `aria-label` / `title` 缺失或重复。
- [ ] T. 空态/加载态/失败态的布局跳动。

## 停止条件

- c1043 完成；或
- 连续 5 次触发都找不到可复现问题（在文件里写明 5 次的审计面与证据）；或
- 用户明确叫停。

达到停止条件后：更新本文件「已停止」段，不再提交。
