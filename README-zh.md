# ModularStudio Puerts fork（Unreal Engine 5.9）

本仓库是 [Tencent/puerts](https://github.com/Tencent/puerts) 的**修改版 fork**，针对 Unreal Engine 5.9 做了适配，在 `modularstudio` 分支维护。它不是腾讯官方发行版。

- 本 fork 的改动说明：[MODIFICATIONS.md](MODIFICATIONS.md)
- 原 Puerts 许可证及第三方组件条款：[LICENSE](LICENSE)
- 内置 V8 的许可：[ThirdParty/v8_9.4.146.24/LICENSE.v8](ThirdParty/v8_9.4.146.24/LICENSE.v8)
- English: [README.md](README.md)

## 内置 V8（Win64）

本插件所需的预编译 Win64 V8 已随 fork 提交，使用者不需要下载、安装或编译 V8：

- `ThirdParty/v8_9.4.146.24/Inc/`：V8 头文件。
- `ThirdParty/v8_9.4.146.24/Lib/Win64MD/wee8.lib`：打包后的 Game 目标使用的静态库。
- `ThirdParty/v8_9.4.146.24/Lib/Win64DLL/`：Editor 目标使用的 `v8.dll`、`v8_libplatform.dll`、`v8_libbase.dll`、`zlib.dll` 及导入库。

这些库通过 Git LFS 存储。正常安装并使用 Git LFS 的 clone 会自动检出；不再需要单独的 V8 脚本、机器缓存或环境变量。`Source/JsEnv/JsEnv.Build.cs` 从 `PluginDirectory/ThirdParty/v8_9.4.146.24` 取 V8。

### 更新 V8

需要升级锁定的 V8 版本时，从 [puerts/backend-v8 releases](https://github.com/puerts/backend-v8/releases) 下载预编译发行包，校验后替换 `ThirdParty/v8_<版本>` 目录，并同时更新 `Source/JsEnv/JsEnv.Build.cs` 中的版本/后缀。`ThirdParty/v8_*/Lib/` 下的文件走 LFS；目录名变化时同步更新 `.gitattributes`。V8 的许可声明必须随二进制负载保留。
