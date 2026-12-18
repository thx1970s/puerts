# ModularStudio Puerts fork (Unreal Engine 5.9)

This repository is a **modified fork of [Tencent/puerts](https://github.com/Tencent/puerts)**, adapted for Unreal Engine 5.9 and maintained on the `modularstudio` branch. It is not an official Tencent release.

- Fork changes: [MODIFICATIONS.md](MODIFICATIONS.md)
- Original Puerts license and third-party terms: [LICENSE](LICENSE)
- Bundled V8 license: [ThirdParty/v8_9.4.146.24/LICENSE.v8](ThirdParty/v8_9.4.146.24/LICENSE.v8)
- 中文说明：[README-zh.md](README-zh.md)

## Bundled V8 (Win64)

The precompiled Win64 V8 payload needed by this plugin is checked into the fork; consumers do not download, install or build V8:

- `ThirdParty/v8_9.4.146.24/Inc/`: V8 headers.
- `ThirdParty/v8_9.4.146.24/Lib/Win64MD/wee8.lib`: static library for the packaged Game target.
- `ThirdParty/v8_9.4.146.24/Lib/Win64DLL/`: `v8.dll`, `v8_libplatform.dll`, `v8_libbase.dll`, `zlib.dll` and their import libraries for the Editor target.

The libraries are stored with Git LFS. A clone with Git LFS support checks them out automatically; no separate V8 script, machine cache or environment variable is used. `Source/JsEnv/JsEnv.Build.cs` resolves V8 from `PluginDirectory/ThirdParty/v8_9.4.146.24`.

### Updating V8

When the pinned V8 version needs to change, download a precompiled release from the [puerts/backend-v8 releases](https://github.com/puerts/backend-v8/releases), verify its checksum, and replace the `ThirdParty/v8_<version>` directory plus the version/suffix in `Source/JsEnv/JsEnv.Build.cs`. LFS tracks everything under `ThirdParty/v8_*/Lib/`; update `.gitattributes` if the directory name changes. Keep the V8 license notice beside the binary payload.
