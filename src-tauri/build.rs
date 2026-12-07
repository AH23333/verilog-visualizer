fn main() {
    // R1037：tauri-build 只登记了 tauri.conf.json / capabilities / 资源，不登记 icons；
    // 图标换过但源码没动时 `pnpm app` 会继续跑旧 exe（任务栏仍是旧图标）。
    // 把打包实际消费的图标逐个登记，换图后下一次 dev/build 必然重链。
    for icon in [
        "icons/32x32.png",
        "icons/128x128.png",
        "icons/128x128@2x.png",
        "icons/icon.png",
        "icons/icon.ico",
        "icons/icon.icns",
    ] {
        println!("cargo:rerun-if-changed={icon}");
    }
    tauri_build::build()
}
