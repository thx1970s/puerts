/*
* Tencent is pleased to support the open source community by making Puerts available.
* Copyright (C) 2020 Tencent.  All rights reserved.
* Puerts is licensed under the BSD 3-Clause License, except for the third-party components listed in the file 'LICENSE' which may be subject to their corresponding license terms. 
* This file is subject to the terms and conditions defined in file 'LICENSE', which is part of this source code package.
*/

using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Threading.Tasks;
using UnrealBuildTool;

public class Puerts : ModuleRules 
{
    private static readonly object ScriptsBootstrapLock = new object();
    private static readonly HashSet<string> ScriptsBootstrappedProjects = new HashSet<string>(StringComparer.OrdinalIgnoreCase);

    public Puerts(ReadOnlyTargetRules Target) : base(Target) 
    {
        PublicDependencyModuleNames.AddRange(
            new string[]
            {
                "Core", "CoreUObject", "Engine", "InputCore", "Serialization", "OpenSSL","UMG","JsEnv",
            }
        );

        // The project-owned Scripts workspace is not a UE content directory. This
        // plugin owns the FJsEnv host, so it also stages the generated runtime JS as
        // loose files under the project root rather than inside the plugin.
        if (Target.ProjectFile != null)
        {
            string ProjectDirectory = Path.GetDirectoryName(Target.ProjectFile.FullName);
            string ScriptsDirectory = Path.Combine(ProjectDirectory, "Scripts");
            if (Target.bGenerateProjectFiles)
            {
                EnsureScriptsWorkspace(ScriptsDirectory, PluginDirectory);
            }

            // UBT evaluates this module while refreshing project files. Generate the
            // project-root editor workspace from the plugin template there, without
            // involving the project's RefreshProject wrappers or automation commands.
            string WorkspaceTemplate = Path.Combine(PluginDirectory, "Resources", "ModularStudio.code-workspace");
            string WorkspaceFile = Path.Combine(ProjectDirectory, "ModularStudio.code-workspace");
            if (File.Exists(WorkspaceTemplate))
            {
                string WorkspaceContent = File.ReadAllText(WorkspaceTemplate);
                if (!File.Exists(WorkspaceFile) || File.ReadAllText(WorkspaceFile) != WorkspaceContent)
                {
                    File.WriteAllText(WorkspaceFile, WorkspaceContent);
                }
            }
        }
        
        if (Target.bBuildEditor == true)
        {
            PrivateDependencyModuleNames.Add("UnrealEd");
        }

        //PublicDefinitions.Add(string.Format("DECL_OUTPUT_PATH={0}", Path.GetFullPath(Path.Combine(ModuleDirectory, "..", "..", "Content", "Scripts"))));
    }

    private static void EnsureScriptsWorkspace(string ScriptsDirectory, string PluginDirectory)
    {
        if (!File.Exists(Path.Combine(ScriptsDirectory, "package.json")))
        {
            return;
        }

        lock (ScriptsBootstrapLock)
        {
            if (ScriptsBootstrappedProjects.Contains(ScriptsDirectory))
            {
                return;
            }

            string NodeModulesDirectory = Path.Combine(ScriptsDirectory, "node_modules");
            string InstalledLockFile = Path.Combine(NodeModulesDirectory, ".package-lock.json");
            string PackageLockFile = Path.Combine(ScriptsDirectory, "package-lock.json");
            bool bNeedsInstall = !Directory.Exists(NodeModulesDirectory)
                || !File.Exists(InstalledLockFile)
                || (File.Exists(PackageLockFile) && File.GetLastWriteTimeUtc(PackageLockFile) > File.GetLastWriteTimeUtc(InstalledLockFile));

            if (bNeedsInstall)
            {
                Console.WriteLine("Puerts: installing Scripts npm dependencies (npm ci)...");
                RunNpm(ScriptsDirectory, "ci");
            }

            if (bNeedsInstall || IsScriptsBuildStale(ScriptsDirectory, PluginDirectory))
            {
                Console.WriteLine("Puerts: building project TypeScript runtime (npm run build)...");
                RunNpm(ScriptsDirectory, "run build");
            }
            else
            {
                Console.WriteLine("Puerts: Scripts runtime is up to date.");
            }

            ScriptsBootstrappedProjects.Add(ScriptsDirectory);
        }
    }

    private static bool IsScriptsBuildStale(string ScriptsDirectory, string PluginDirectory)
    {
        string MainJavaScript = Path.Combine(ScriptsDirectory, "JavaScript", "Main.js");
        if (!File.Exists(MainJavaScript))
        {
            return true;
        }

        DateTime BuiltAt = File.GetLastWriteTimeUtc(MainJavaScript);
        DateTime LatestInput = DateTime.MinValue;
        string[] ConfigFiles =
        {
            "package.json",
            "package-lock.json",
            "tsconfig.json",
            "vite.config.mts",
        };
        foreach (string ConfigFile in ConfigFiles)
        {
            string ConfigPath = Path.Combine(ScriptsDirectory, ConfigFile);
            if (File.Exists(ConfigPath))
            {
                DateTime ConfigTime = File.GetLastWriteTimeUtc(ConfigPath);
                if (ConfigTime > LatestInput)
                {
                    LatestInput = ConfigTime;
                }
            }
        }

        VisitNewestSource(ScriptsDirectory, ref LatestInput);
        VisitNewestSource(Path.Combine(PluginDirectory, "Content", "JavaScript"), ref LatestInput);
        return LatestInput > BuiltAt;
    }

    private static void VisitNewestSource(string SourceDirectory, ref DateTime LatestWriteTime)
    {
        if (!Directory.Exists(SourceDirectory))
        {
            return;
        }

        foreach (string SourceFile in Directory.EnumerateFiles(SourceDirectory, "*.ts"))
        {
            DateTime FileTime = File.GetLastWriteTimeUtc(SourceFile);
            if (FileTime > LatestWriteTime)
            {
                LatestWriteTime = FileTime;
            }
        }

        foreach (string SubDirectory in Directory.EnumerateDirectories(SourceDirectory))
        {
            string DirectoryName = Path.GetFileName(SubDirectory);
            if (DirectoryName == "node_modules" || DirectoryName == "Typing" || DirectoryName == "JavaScript" || DirectoryName == ".git" || DirectoryName == "dist")
            {
                continue;
            }
            VisitNewestSource(SubDirectory, ref LatestWriteTime);
        }
    }

    private static void RunNpm(string ScriptsDirectory, string Arguments)
    {
        ProcessStartInfo StartInfo = new ProcessStartInfo();
        if (RuntimeInformation.IsOSPlatform(OSPlatform.Windows))
        {
            StartInfo.FileName = "cmd.exe";
            StartInfo.Arguments = "/d /s /c \"npm " + Arguments + "\"";
        }
        else
        {
            StartInfo.FileName = "npm";
            StartInfo.Arguments = Arguments;
        }
        StartInfo.WorkingDirectory = ScriptsDirectory;
        StartInfo.UseShellExecute = false;
        StartInfo.RedirectStandardOutput = true;
        StartInfo.RedirectStandardError = true;
        StartInfo.CreateNoWindow = true;

        try
        {
            using (Process NpmProcess = new Process())
            {
                NpmProcess.StartInfo = StartInfo;
                NpmProcess.Start();
                Task<string> StandardOutput = NpmProcess.StandardOutput.ReadToEndAsync();
                Task<string> StandardError = NpmProcess.StandardError.ReadToEndAsync();
                NpmProcess.WaitForExit();
                string Output = (StandardOutput.GetAwaiter().GetResult() + "\n" + StandardError.GetAwaiter().GetResult()).Trim();
                if (Output.Length > 0)
                {
                    Console.WriteLine("Puerts: npm " + Arguments + " output:\n" + Output);
                }
                if (NpmProcess.ExitCode != 0)
                {
                    throw new BuildException($"npm {Arguments} failed in {ScriptsDirectory} with exit code {NpmProcess.ExitCode}. Ensure Node.js/npm is installed and available on PATH.");
                }
            }
        }
        catch (BuildException)
        {
            throw;
        }
        catch (Exception Exception)
        {
            throw new BuildException($"Failed to run npm {Arguments} in {ScriptsDirectory}. Ensure Node.js/npm is installed and available on PATH. {Exception.Message}");
        }
    }
}
