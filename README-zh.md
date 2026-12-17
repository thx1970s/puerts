# Puerts V8 安装

[English](README.md) | [中文](README-zh.md)

Puerts 在编译此插件前需要链接 V8。V8 是体积较大的二进制负载，按当前用户安装在机器本地，不存放在项目检出目录中。同一台机器上的多个工作树或 fork 共用一份安装副本。

## Windows 安装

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
- 可通过 `PUERTS_V8_ROOT` 环境变量共享到其他位置；`JsEnv.Build.cs` 读取同一变量，安装脚本与 UBT 始终使用同一路径。

升级 V8 时同时更新 [JsEnv.Build.cs](Source/JsEnv/JsEnv.Build.cs) 中的版本，以及 [Scripts/InstallV8.ps1](Scripts/InstallV8.ps1) 中的版本、URL 和 SHA-256。该安装器只是普通初始化脚本，刻意不做成 UAT 工程，也不属于项目刷新入口。
