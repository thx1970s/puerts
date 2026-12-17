# Puerts V8 setup

[English](README.md) | [中文](README-zh.md)

Puerts links V8 before this plugin can build. V8 is a large binary payload shared
per user and machine, not stored in a project checkout. Several worktrees or
forks on the same machine reuse one installed copy.

## Install on Windows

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
- Set the `PUERTS_V8_ROOT` environment variable to share a different location.
  `JsEnv.Build.cs` reads the same variable, so the installer and UBT always
  agree on the payload path.

When upgrading V8, update the version in [JsEnv.Build.cs](Source/JsEnv/JsEnv.Build.cs)
and the version, URL, and SHA-256 in [Scripts/InstallV8.ps1](Scripts/InstallV8.ps1)
together. This installer is a plain setup script; it is intentionally not a
UAT project and is not part of the project refresh entrypoint.
