// 路径兼容桩（R164）：正本搬到 `shared/djsVerilog.ts`（`.djs` 部件 → Verilog module 的转换器）。
// 编译闭包引擎要用它，而引擎⛔ 能吃 vscode ⇒ 放 `shared/` 才是双壳共用一份。⛔ 第二份拷贝。
export * from '../../shared/djsVerilog';
