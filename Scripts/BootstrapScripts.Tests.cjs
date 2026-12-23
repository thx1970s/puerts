// Copyright (c) 2026 @ChangQing. Licensed under the MIT License.
"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const test = require("node:test");

const helper = path.join(__dirname, "BootstrapScripts.cjs");

function makeWorkspace(t, packageScript) {
	const root = fs.mkdtempSync(path.join(os.tmpdir(), "puerts-bootstrap-test-"));
	t.after(() => fs.rmSync(root, { recursive: true, force: true }));
	const project = path.join(root, "Project");
	const plugin = path.join(root, "Plugin");
	fs.mkdirSync(path.join(project, "Scripts"), { recursive: true });
	fs.mkdirSync(plugin, { recursive: true });
	fs.writeFileSync(path.join(project, "Project.uproject"), "{}");
	if (packageScript) {
		fs.writeFileSync(path.join(project, "Scripts", "package.json"), JSON.stringify({
			name: "fixture",
			private: true,
			scripts: { "type-check": packageScript },
		}));
	}
	for (const relativePath of ["ue/ue.d.ts", "ue/ue_bp.d.ts", "cpp/index.d.ts"]) {
		const file = path.join(project, "Scripts", "Typing", relativePath);
		fs.mkdirSync(path.dirname(file), { recursive: true });
		fs.writeFileSync(file, "export {};\n");
	}
	return { root, project, plugin };
}

function run(workspace, flags, cwd = workspace.root) {
	const resultPath = path.join(workspace.root, "result.json");
	const result = spawnSync(process.execPath, [
		helper, "--project", workspace.project, "--plugin", workspace.plugin, "--result", resultPath, ...flags,
	], { cwd, encoding: "utf8" });
	const json = JSON.parse(fs.readFileSync(resultPath, "utf8"));
	return { result, json, stdout: result.stdout, stderr: result.stderr };
}

test("type verification succeeds only when npm reports a completed check", t => {
	const workspace = makeWorkspace(t, "node -e \"process.exit(0)\"");
	const invocation = run(workspace, ["--verify-types"]);

	assert.equal(invocation.result.status, 0);
	assert.equal(invocation.json.contract, "puerts.script-operation");
	assert.equal(invocation.json.operation, "verify-types");
	assert.equal(invocation.json.status, "succeeded");
	assert.equal(invocation.json.checks.at(-1).id, "types-checked");
	assert.equal(invocation.json.checks.at(-1).status, "passed");
	assert.match(invocation.stderr, /Puerts RESULT_JSON:/);
});

test("npm failure is reported as a failed check even when npm exits with an unusual code", t => {
	const workspace = makeWorkspace(t, "node -e \"process.exit(17)\"");
	const invocation = run(workspace, ["--verify-types"]);

	assert.equal(invocation.result.status, 1);
	assert.equal(invocation.json.status, "failed");
	assert.equal(invocation.json.reason, "types-check-failed");
	assert.deepEqual(invocation.json.checks.map(check => [check.id, check.status]), [
		["scripts-package-present", "passed"],
		["declarations-present", "passed"],
		["types-checked", "failed"],
	]);
});

test("a missing package file still writes a structured diagnosis", t => {
	const workspace = makeWorkspace(t);
	const invocation = run(workspace, ["--verify-types"]);

	assert.equal(invocation.result.status, 1);
	assert.equal(invocation.json.status, "failed");
	assert.equal(invocation.json.reason, "scripts-package-missing");
	assert.equal(invocation.json.checks[0].id, "scripts-package-present");
});

test("plugin discovery finds the project and passes positional paths with trailing separators", t => {
	const workspace = makeWorkspace(t, "node -e \"process.exit(0)\"");
	const plugin = path.join(workspace.project, "Plugins", "Puerts");
	fs.mkdirSync(path.dirname(plugin), { recursive: true });
	fs.renameSync(workspace.plugin, plugin);
	fs.mkdirSync(path.join(plugin, "Scripts"), { recursive: true });
	fs.copyFileSync(helper, path.join(plugin, "Scripts", "BootstrapScripts.cjs"));
	const resultPath = path.join(workspace.root, "discovered.json");
	const invocation = spawnSync(process.execPath, [
		path.join(plugin, "Scripts", "BootstrapScripts.cjs"), "--discover-project", plugin, "--result", resultPath, "--verify-types",
	], { encoding: "utf8" });
	const json = JSON.parse(fs.readFileSync(resultPath, "utf8"));

	assert.equal(invocation.status, 0);
	assert.equal(json.status, "succeeded");
});

test("a project with no unique package returns a skipped bootstrap result", t => {
	const workspace = makeWorkspace(t);
	const resultPath = path.join(workspace.root, "bootstrap.json");
	const invocation = spawnSync(process.execPath, [
		helper, workspace.project, workspace.plugin, "--result", resultPath,
	], { encoding: "utf8" });
	const json = JSON.parse(fs.readFileSync(resultPath, "utf8"));

	assert.equal(invocation.status, 0);
	assert.equal(json.status, "skipped");
	assert.equal(json.reason, "scripts-package-missing");
});

test("an after-build hook for a non-Editor target records a skip without doing work", t => {
	const workspace = makeWorkspace(t, "node -e \"process.exit(99)\"");
	const resultPath = path.join(workspace.root, "after-build.json");
	const invocation = spawnSync(process.execPath, [
		helper,
		"--project", workspace.project,
		"--plugin", workspace.plugin,
		"--after-build", "Game",
		"--result", resultPath,
	], { encoding: "utf8" });
	const json = JSON.parse(fs.readFileSync(resultPath, "utf8"));

	assert.equal(invocation.status, 0);
	assert.equal(json.status, "skipped");
	assert.equal(json.reason, "non-editor-target");
});
