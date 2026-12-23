/*
* Tencent is pleased to support the open source community by making Puerts available.
* Copyright (C) 2020 Tencent.  All rights reserved.
* Puerts is licensed under the BSD 3-Clause License, except for the third-party components listed in the file 'LICENSE' which may be subject to their corresponding license terms. 
* This file is subject to the terms and conditions defined in file 'LICENSE', which is part of this source code package.
*/

using System;
using System.Collections.Generic;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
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
            string ProjectName = Path.GetFileNameWithoutExtension(Target.ProjectFile.FullName);
            string ScriptsDirectory = Path.Combine(ProjectDirectory, "Scripts");
            if (Target.bGenerateProjectFiles)
            {
                EnsureScriptsWorkspace(ProjectDirectory, ScriptsDirectory, PluginDirectory, ResolveEngineDirectory());
            }

            string JavaScriptDirectory = Path.Combine(ScriptsDirectory, "JavaScript");
            if (Directory.Exists(JavaScriptDirectory))
            {
                // Enumerate at UBT rules evaluation time. The PreBuildSteps in
                // Puerts.uplugin rebuild Scripts and update the stamp below before
                // makefile validation; a changed stamp makes UBT re-evaluate this
                // file and refresh the target receipt with current JS files.
                foreach (string JavaScriptFile in Directory.GetFiles(JavaScriptDirectory, "*", SearchOption.AllDirectories))
                {
                    if (Path.GetFileName(JavaScriptFile) == ".puerts-build-stamp")
                    {
                        continue;
                    }
                    string RelativePath = Path.GetRelativePath(ProjectDirectory, JavaScriptFile).Replace('\\', '/');
                    RuntimeDependencies.Add("$(ProjectDir)/" + RelativePath, StagedFileType.NonUFS);
                }

                string BuildStamp = Path.Combine(JavaScriptDirectory, ".puerts-build-stamp");
                if (File.Exists(BuildStamp))
                {
                    ExternalDependencies.Add(Path.GetRelativePath(ModuleDirectory, BuildStamp));
                }
            }

            // UBT evaluates this module while refreshing project files. Generate the
            // project-root editor workspace from the plugin template there, without
            // involving the project's RefreshProject wrappers or automation commands.
            string WorkspaceTemplate = Path.Combine(PluginDirectory, "Resources", "Scripts.code-workspace");
            string WorkspaceFile = Path.Combine(ProjectDirectory, ProjectName + ".code-workspace");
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

    private static void EnsureScriptsWorkspace(string ProjectDirectory, string ScriptsDirectory, string PluginDirectory, string EngineDirectory)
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

            string BootstrapScript = Path.Combine(PluginDirectory, "Scripts", "BootstrapScripts.cjs");
            if (!File.Exists(BootstrapScript))
            {
                throw new BuildException($"Puerts script bootstrap helper is missing: {BootstrapScript}");
            }
            RunNode(BootstrapScript, "--discover-project", "--project", ProjectDirectory, "--engine", EngineDirectory, "--generate-typings");
            ScriptsBootstrappedProjects.Add(ScriptsDirectory);
        }
    }

    private static string QuoteArgument(string Argument)
    {
        StringBuilder Builder = new StringBuilder("\"");
        int BackslashCount = 0;
        foreach (char Character in Argument)
        {
            if (Character == '\\')
            {
                BackslashCount++;
                continue;
            }
            if (Character == '"')
            {
                Builder.Append('\\', BackslashCount * 2 + 1);
                Builder.Append(Character);
                BackslashCount = 0;
                continue;
            }
            Builder.Append('\\', BackslashCount);
            BackslashCount = 0;
            Builder.Append(Character);
        }
        Builder.Append('\\', BackslashCount * 2);
        Builder.Append('"');
        return Builder.ToString();
    }

    private static void RunNode(string ScriptPath, params string[] Arguments)
    {
        try
        {
            // Rules assemblies compile against the host SDK but load in UBT's
            // net10 runtime, so use the runtime's own Process type by reflection
            // instead of binding System.Diagnostics.Process at compile time.
            System.Type ProcessType = System.Type.GetType("System.Diagnostics.Process, System.Diagnostics.Process", true);
            System.Type StartInfoType = System.Type.GetType("System.Diagnostics.ProcessStartInfo, System.Diagnostics.Process", true);
            object StartInfo = Activator.CreateInstance(StartInfoType);
            StartInfoType.GetProperty("FileName").SetValue(StartInfo, ResolveOnPath("node"));
            StringBuilder CommandLine = new StringBuilder();
            CommandLine.Append(QuoteArgument(ScriptPath));
            foreach (string Argument in Arguments)
            {
                CommandLine.Append(' ');
                CommandLine.Append(QuoteArgument(Argument));
            }
            StartInfoType.GetProperty("Arguments").SetValue(StartInfo, CommandLine.ToString());
            StartInfoType.GetProperty("UseShellExecute").SetValue(StartInfo, false);
            StartInfoType.GetProperty("CreateNoWindow").SetValue(StartInfo, true);
            StartInfoType.GetProperty("RedirectStandardOutput").SetValue(StartInfo, true);
            StartInfoType.GetProperty("RedirectStandardError").SetValue(StartInfo, true);
            object NodeProcess = ProcessType.GetMethod("Start", new System.Type[] { StartInfoType }).Invoke(null, new object[] { StartInfo });
            try
            {
                System.IO.StreamReader StandardOutput = (System.IO.StreamReader)ProcessType.GetProperty("StandardOutput").GetValue(NodeProcess);
                System.IO.StreamReader StandardError = (System.IO.StreamReader)ProcessType.GetProperty("StandardError").GetValue(NodeProcess);
                System.Threading.Thread StandardOutputThread = new System.Threading.Thread(() => PumpNodeOutput(StandardOutput));
                System.Threading.Thread StandardErrorThread = new System.Threading.Thread(() => PumpNodeOutput(StandardError));
                StandardOutputThread.IsBackground = true;
                StandardErrorThread.IsBackground = true;
                StandardOutputThread.Start();
                StandardErrorThread.Start();
                DateTime StartedAt = DateTime.UtcNow;
                System.Reflection.MethodInfo WaitWithTimeout = ProcessType.GetMethod("WaitForExit", new System.Type[] { typeof(int) });
                while (!(bool)WaitWithTimeout.Invoke(NodeProcess, new object[] { 10000 }))
                {
                    WriteConsoleLine($"Puerts: Scripts/Typing preparation still running ({Math.Round((DateTime.UtcNow - StartedAt).TotalSeconds)}s)...");
                }
                ProcessType.GetMethod("WaitForExit", System.Type.EmptyTypes).Invoke(NodeProcess, null);
                StandardOutputThread.Join();
                StandardErrorThread.Join();
                int ExitCode = (int)ProcessType.GetProperty("ExitCode").GetValue(NodeProcess);
                if (ExitCode != 0)
                {
                    throw new BuildException($"Puerts script bootstrap failed with exit code {ExitCode}. Ensure Node.js/npm is installed and available on PATH.");
                }
            }
            finally
            {
                ((IDisposable)NodeProcess).Dispose();
            }
        }
        catch (BuildException)
        {
            throw;
        }
        catch (Exception Exception)
        {
            throw new BuildException($"Failed to run Puerts script bootstrap. Ensure Node.js/npm is installed and available on PATH. {Exception.Message}");
        }
    }

    private static void PumpNodeOutput(System.IO.StreamReader Reader)
    {
        try
        {
            string Line;
            while ((Line = Reader.ReadLine()) != null)
            {
                WriteConsoleLine(Line);
            }
        }
        catch (IOException)
        {
        }
    }

    private static void WriteConsoleLine(string Line)
    {
        System.Type ConsoleType = System.Type.GetType("System.Console, System.Console", true);
        System.Reflection.MethodInfo WriteLine = ConsoleType.GetMethod("WriteLine", new System.Type[] { typeof(string) });
        WriteLine.Invoke(null, new object[] { Line });
    }

    private static string ResolveEngineDirectory()
    {
        string UnrealBuildToolDirectory = Path.GetDirectoryName(typeof(ModuleRules).Assembly.Location) ?? string.Empty;
        return Path.GetFullPath(Path.Combine(UnrealBuildToolDirectory, "..", "..", "..", ".."));
    }

    private static string ResolveOnPath(string ExecutableName)
    {
        string[] Extensions = RuntimeInformation.IsOSPlatform(OSPlatform.Windows)
            ? new string[] { ".exe", ".cmd", ".bat", "" }
            : new string[] { "" };
        string PathVariable = Environment.GetEnvironmentVariable("PATH") ?? "";
        foreach (string DirectoryPath in PathVariable.Split(Path.PathSeparator, StringSplitOptions.RemoveEmptyEntries))
        {
            string TrimmedDirectory = DirectoryPath.Trim().Trim('"');
            foreach (string Extension in Extensions)
            {
                string Candidate = Path.Combine(TrimmedDirectory, ExecutableName + Extension);
                if (File.Exists(Candidate))
                {
                    return Candidate;
                }
            }
        }
        return ExecutableName;
    }
}
