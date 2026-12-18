# ModularStudio Puerts fork（Unreal Engine 5.9）

本仓库是 [Tencent/puerts](https://github.com/Tencent/puerts) 的**修改版 fork**，针对 Unreal Engine 5.9 做了适配，在 `modularstudio` 分支维护。它不是腾讯官方发行版。

- 本 fork 的改动说明：[MODIFICATIONS-zh.md](MODIFICATIONS-zh.md)
- 原许可证及第三方组件条款：[LICENSE](LICENSE)
- English: [README.md](README.md)

本 fork **不随仓库分发 V8 二进制文件**。预编译的 V8 库通过下面的说明在本机单独安装，插件源码不包含 V8 二进制。

## Windows 安装 V8

在此插件目录下运行（也可以传入脚本的绝对路径）：

```powershell
pwsh -File Scripts/InstallV8.ps1
```

离线安装时传入本地压缩包的绝对路径：

```powershell
pwsh -File Scripts/InstallV8.ps1 -Archive 'C:\Downloads\v8_bin_9.4.146.24.tgz'
```

脚本使用[锁定的 V8 发行版](https://github.com/puerts/backend-v8/releases/tag/V8_9.4.146.24_240430)，解压前校验 SHA-256。

- 默认根目录：Windows 下为 `%LOCALAPPDATA%\Puerts\V8`，其他平台为用户本地应用数据目录。
- 下载的压缩包缓存在 `<root>/Downloads/v8_bin_9.4.146.24.tgz`。
- 解压后的负载位于 `<root>/v8_9.4.146.24/`，包含 `Inc/` 与 `Lib/`。
- 可通过 `PUERTS_V8_ROOT` 环境变量指定其他位置；`JsEnv.Build.cs` 读取同一变量，安装脚本与 UBT 始终使用同一路径。

升级 V8 时同时更新 [JsEnv.Build.cs](Source/JsEnv/JsEnv.Build.cs) 中的版本，以及 [Scripts/InstallV8.ps1](Scripts/InstallV8.ps1) 中的版本、URL 和 SHA-256。安装器只是普通初始化脚本，不是 UAT 工程，也不属于项目刷新入口。
