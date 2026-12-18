# ModularStudio Puerts fork (Unreal Engine 5.9)

This repository is a **modified fork of [Tencent/puerts](https://github.com/Tencent/puerts)**, adapted for Unreal Engine 5.9 and maintained on the `modularstudio` branch. It is not an official Tencent release.

- Fork changes: [MODIFICATIONS.md](MODIFICATIONS.md)
- Original license and third-party terms: [LICENSE](LICENSE)
- 中文说明：[README-zh.md](README-zh.md)

V8 binaries are **not bundled** in this fork. The precompiled V8 libraries are installed separately on the local machine using the instructions below; the plugin source contains no V8 binaries.

## Install V8 on Windows

Run from this plugin directory (or pass the script's absolute path):

```powershell
pwsh -File Scripts/InstallV8.ps1
```

For an offline install, pass an absolute path to a local archive:

```powershell
pwsh -File Scripts/InstallV8.ps1 -Archive 'C:\Downloads\v8_bin_9.4.146.24.tgz'
```

The script uses the pinned [V8 release](https://github.com/puerts/backend-v8/releases/tag/V8_9.4.146.24_240430)
and verifies its SHA-256 before extracting.

- Default root: `%LOCALAPPDATA%\Puerts\V8` on Windows (the user's local
  application-data directory on other platforms).
- Downloaded archives are cached in `<root>/Downloads/v8_bin_9.4.146.24.tgz`.
- The extracted payload is `<root>/v8_9.4.146.24/` with `Inc/` and `Lib/`.
- Set the `PUERTS_V8_ROOT` environment variable to use another location.
  `JsEnv.Build.cs` reads the same variable, so the installer and UBT always
  agree on the payload path.

When upgrading V8, update the version in [JsEnv.Build.cs](Source/JsEnv/JsEnv.Build.cs)
and the version, URL, and SHA-256 in [Scripts/InstallV8.ps1](Scripts/InstallV8.ps1)
together. The installer is a plain setup script, not a UAT project and not part
of the project refresh entrypoint.
