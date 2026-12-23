// Copyright (c) 2026 @ChangQing. Licensed under the MIT License.

using System.Text.Json;

namespace Puerts.Automation;

internal static class PuertsScriptContractTests
{
	public static void Run()
	{
		string root = Path.Combine(
			FindProjectDirectory(),
			"Saved",
			"Tests",
			"PuertsScriptContract",
			Guid.NewGuid().ToString("N"));
		try
		{
			Directory.CreateDirectory(root);
			string valid = WriteResult(root, "valid", new
			{
				contract = "puerts.script-operation",
				schemaVersion = 1,
				operation = "verify-types",
				status = "succeeded",
				reason = (string?)null,
				checks = new[]
				{
					new { id = "declarations-present", status = "passed", detail = "ok" },
					new { id = "types-checked", status = "passed", detail = "ok" },
				},
			});
			PuertsScriptResult validResult = PuertsScriptContract.ReadAndValidate(valid, "verify-types", Fail);
			Expect(PuertsScriptContract.IsSuccessful(validResult, "verify-types", Fail), "valid result");

			string skipped = WriteResult(root, "skipped", new
			{
				contract = "puerts.script-operation",
				schemaVersion = 1,
				operation = "verify-types",
				status = "skipped",
				reason = "not-applicable",
				checks = Array.Empty<object>(),
			});
			PuertsScriptResult skippedResult = PuertsScriptContract.ReadAndValidate(skipped, "verify-types", _ => { });
			Expect(!PuertsScriptContract.IsSuccessful(skippedResult, "verify-types", _ => { }), "skipped verification");

			string missing = WriteResult(root, "missing", new
			{
				contract = "puerts.script-operation",
				schemaVersion = 1,
				operation = "verify-types",
				status = "failed",
				reason = "declarations-missing",
				checks = new[] { new { id = "declarations-present", status = "failed", detail = "missing" } },
			});
			PuertsScriptResult missingResult = PuertsScriptContract.ReadAndValidate(missing, "verify-types", _ => { });
			Expect(!PuertsScriptContract.IsSuccessful(missingResult, "verify-types", _ => { }), "missing declarations");

			string wrongOperation = WriteResult(root, "wrong-operation", new
			{
				contract = "puerts.script-operation",
				schemaVersion = 1,
				operation = "bootstrap-scripts",
				status = "succeeded",
				checks = Array.Empty<object>(),
			});
			PuertsScriptResult wrongResult = PuertsScriptContract.ReadAndValidate(wrongOperation, "verify-types", _ => { });
			Expect(wrongResult.Status == "invalid", "wrong operation");

			string missingPath = Path.Combine(root, "does-not-exist.json");
			PuertsScriptResult noResult = PuertsScriptContract.ReadAndValidate(missingPath, "verify-types", _ => { });
			Expect(noResult.Status == "missing-or-invalid", "missing result");

			string corrupt = Path.Combine(root, "corrupt.json");
			File.WriteAllText(corrupt, "{");
			PuertsScriptResult corruptResult = PuertsScriptContract.ReadAndValidate(corrupt, "verify-types", _ => { });
			Expect(corruptResult.Status == "missing-or-invalid", "corrupt result");

			string noEvidence = WriteResult(root, "no-evidence", new
			{
				contract = "puerts.script-operation",
				schemaVersion = 1,
				operation = "verify-types",
				status = "succeeded",
				checks = new[] { new { id = "declarations-present", status = "passed", detail = "ok" } },
			});
			PuertsScriptResult noEvidenceResult = PuertsScriptContract.ReadAndValidate(noEvidence, "verify-types", _ => { });
			Expect(!PuertsScriptContract.IsSuccessful(noEvidenceResult, "verify-types", _ => { }), "missing type-check evidence");

			string exitZeroFailure = WriteResult(root, "exit-zero-failure", new
			{
				contract = "puerts.script-operation",
				schemaVersion = 1,
				operation = "verify-types",
				status = "failed",
				reason = "types-check-failed",
				checks = new[] { new { id = "types-checked", status = "failed", detail = "compiler rejected a type" } },
			});
			PuertsScriptResult exitZeroFailureResult = PuertsScriptContract.ReadAndValidate(
				exitZeroFailure,
				"verify-types",
				_ => { });
			Expect(!PuertsScriptContract.IsSuccessful(exitZeroFailureResult, "verify-types", _ => { }), "semantic failure with exit zero");

			string passedButMalformedCheck = WriteResult(root, "malformed-check", new
			{
				contract = "puerts.script-operation",
				schemaVersion = 1,
				operation = "verify-types",
				status = "succeeded",
				checks = new[] { new { id = "types-checked", status = "passed", detail = 17 } },
			});
			PuertsScriptResult malformedCheckResult = PuertsScriptContract.ReadAndValidate(
				passedButMalformedCheck,
				"verify-types",
				_ => { });
			Expect(malformedCheckResult.Status == "missing-or-invalid", "malformed check payload");

			Console.WriteLine("Puerts script result contract: PASS");
		}
		finally
		{
			if (Directory.Exists(root))
			{
				Directory.Delete(root, recursive: true);
			}
		}
	}

	private static string WriteResult(string root, string name, object value)
	{
		string path = Path.Combine(root, name + ".json");
		File.WriteAllText(path, JsonSerializer.Serialize(value));
		return path;
	}

	private static string FindProjectDirectory()
	{
		for (DirectoryInfo? directory = new(AppContext.BaseDirectory); directory is not null; directory = directory.Parent)
		{
			if (File.Exists(Path.Combine(directory.FullName, "Puerts.uplugin")))
			{
				return directory.FullName;
			}
		}
		throw new InvalidOperationException("Could not find the Puerts plugin root above the test assembly.");
	}

	private static void Expect(bool condition, string name)
	{
		if (!condition)
		{
			throw new InvalidOperationException("Contract test failed: " + name);
		}
	}

	private static void Fail(string message)
	{
		throw new InvalidOperationException(message);
	}
}

internal static class Program
{
	public static void Main()
	{
		PuertsScriptContractTests.Run();
	}
}
