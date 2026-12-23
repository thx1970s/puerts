// Copyright (c) 2026 @ChangQing. Licensed under the MIT License.

using System.Diagnostics;
using System.Diagnostics.CodeAnalysis;
using AutomationTool;
using EpicGames.Core;
using UnrealBuildBase;

namespace Puerts.Automation;

[Help("Verifies the project Scripts workspace through the Puerts fork's script bootstrap contract.")]
[Help("Usage: RunUAT.bat -ScriptsForProject=<uproject> PuertsVerifyScripts -Project=<uproject> [-RequireEditor]")]
[Help("Runs the Puerts-owned helper with --verify-types, which uses npm run type-check and never installs or builds on its own.")]
[Help("-RequireEditor fails unless the project has an Editor target receipt and the generated declarations it needs.")]
public sealed class PuertsVerifyScripts : BuildCommand
{
	public override ExitCode Execute()
	{
		string? rawProject = ParseParamValue("Project");
		if (string.IsNullOrWhiteSpace(rawProject))
		{
			throw new AutomationException(ExitCode.Error_Arguments, "Missing required -Project=<absolute path to .uproject>.");
		}

		string projectFile = Path.GetFullPath(rawProject);
		if (!File.Exists(projectFile) || !projectFile.EndsWith(".uproject", StringComparison.OrdinalIgnoreCase))
		{
			throw new AutomationException(ExitCode.Error_Arguments, "Project file does not exist or is not a .uproject: {0}", projectFile);
		}

		string projectDirectory = Path.GetDirectoryName(projectFile)!;
		string projectName = Path.GetFileNameWithoutExtension(projectFile);
		string? pluginDirectory = FindPluginDirectory(projectDirectory, projectName);
		if (pluginDirectory is null)
		{
			throw new AutomationException(ExitCode.Error_Unknown, "Enabled Puerts plugin was not found in the project.");
		}

		string helper = Path.Combine(pluginDirectory, "Scripts", "BootstrapScripts.cjs");
		if (!File.Exists(helper))
		{
			throw new AutomationException(ExitCode.Error_Unknown, "Puerts bootstrap helper was not found: {0}", helper);
		}

		List<string> arguments = [helper, projectDirectory, pluginDirectory, "--verify-types"];
		if (ParseParam("require-editor"))
		{
			arguments.Add("--require-editor");
		}

		ProcessStartInfo info = new()
		{
			FileName = ResolveNodeOnPath(),
			WorkingDirectory = projectDirectory,
			UseShellExecute = false,
			RedirectStandardOutput = false,
			RedirectStandardError = false,
		};
		foreach (string argument in arguments)
		{
			info.ArgumentList.Add(argument);
		}

		try
		{
			using Process process = Process.Start(info) ?? throw new InvalidOperationException("Process.Start returned null.");
			process.WaitForExit();
			return process.ExitCode == 0 ? ExitCode.Success : ExitCode.Error_Unknown;
		}
		catch (Exception exception) when (exception is not AutomationException)
		{
			throw new AutomationException(ExitCode.Error_Unknown, "Failed to run Puerts type check: {0}", exception.Message);
		}
	}

	private static string? FindPluginDirectory(string projectDirectory, string projectName)
	{
		FileReference projectFile = new(Path.Combine(projectDirectory, projectName + ".uproject"));
		DirectoryReference projectPluginsDirectory = DirectoryReference.Combine(new DirectoryReference(projectDirectory), "Plugins");
		foreach (FileReference pluginFile in PluginsBase.EnumeratePlugins(projectFile))
		{
			string pluginDirectory = pluginFile.Directory.FullName;
			string helper = Path.Combine(pluginDirectory, "Scripts", "BootstrapScripts.cjs");
			if (string.Equals(pluginFile.GetFileNameWithoutExtension(), "Puerts", StringComparison.OrdinalIgnoreCase)
				&& pluginFile.IsUnderDirectory(projectPluginsDirectory)
				&& File.Exists(helper))
			{
				return pluginDirectory;
			}
		}

		return null;
	}

	[SuppressMessage("Design", "CA1031:Do not catch general exception types", Justification = "UAT commands convert process launch failures into a structured failure.")]
	private static string ResolveNodeOnPath()
	{
		string executable = OperatingSystem.IsWindows() ? "node.exe" : "node";
		string path = Environment.GetEnvironmentVariable("PATH") ?? string.Empty;
		foreach (string directory in path.Split(Path.PathSeparator, StringSplitOptions.RemoveEmptyEntries))
		{
			string candidate = Path.Combine(directory.Trim(), executable);
			if (File.Exists(candidate))
			{
				return candidate;
			}
		}

		throw new AutomationException(ExitCode.Error_MissingExecutable, "Node.js was not found on PATH. Install Node.js before verifying the Puerts script workspace.");
	}
}
