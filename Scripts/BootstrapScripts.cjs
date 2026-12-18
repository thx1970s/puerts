#!/usr/bin/env node
// Copyright (c) 2026 @ChangQing. Licensed under the MIT License.
// Keep the project-owned Scripts workspace ready before UBT builds a target.
"use strict";

const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

const projectDirectory = process.argv[2] ? path.resolve(process.argv[2]) : null;
const pluginDirectory = process.argv[3] ? path.resolve(process.argv[3]) : null;
if (!projectDirectory || !pluginDirectory) {
	console.error("Usage: node BootstrapScripts.cjs <ProjectDirectory> <PluginDirectory>");
	process.exit(2);
}

const scriptsDirectory = path.join(projectDirectory, "Scripts");
const packageJson = path.join(scriptsDirectory, "package.json");
if (!fs.existsSync(packageJson)) {
	process.exit(0);
}

const nodeModulesDirectory = path.join(scriptsDirectory, "node_modules");
const installedLockFile = path.join(nodeModulesDirectory, ".package-lock.json");
const packageLockFile = path.join(scriptsDirectory, "package-lock.json");
const outputDirectory = path.join(scriptsDirectory, "JavaScript");
const mainJavaScript = path.join(outputDirectory, "Main.js");
const buildStamp = path.join(outputDirectory, ".puerts-build-stamp");

function newestWriteTime(directory, filter, latest = 0) {
	if (!fs.existsSync(directory)) {
		return latest;
	}
	const stat = fs.statSync(directory, { throwIfNoEntry: false });
	if (!stat?.isDirectory()) {
		return latest;
	}
	for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
		const entryPath = path.join(directory, entry.name);
		if (entry.isDirectory()) {
			if (!["node_modules", "Typing", "JavaScript", "dist", ".git"].includes(entry.name)) {
				latest = newestWriteTime(entryPath, filter, latest);
			}
		} else if (entry.isFile() && filter(entry.name)) {
			const entryTime = fs.statSync(entryPath).mtimeMs;
			if (entryTime > latest) {
				latest = entryTime;
			}
		}
	}
	return latest;
}

function collectSources(directory = scriptsDirectory, prefix = "", sources = []) {
	if (!fs.existsSync(directory)) {
		return sources;
	}
	for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
		const relativePath = prefix ? `${prefix}/${entry.name}` : entry.name;
		if (entry.isDirectory()) {
			if (!["node_modules", "Typing", "JavaScript", "dist", ".git"].includes(entry.name)) {
				collectSources(path.join(directory, entry.name), relativePath, sources);
			}
		} else if (entry.isFile() && entry.name.endsWith(".ts") && !entry.name.endsWith(".d.ts")) {
			sources.push(relativePath);
		}
	}
	return sources;
}

function readStampedSources() {
	if (!fs.existsSync(buildStamp)) {
		return null;
	}
	try {
		const state = JSON.parse(fs.readFileSync(buildStamp, "utf8"));
		return Array.isArray(state.sources) ? state.sources : null;
	} catch {
		return null;
	}
}

function newestInputTime() {
	let latest = 0;
	for (const configFile of ["package.json", "package-lock.json", "tsconfig.json", "vite.config.mts"]) {
		const configPath = path.join(scriptsDirectory, configFile);
		if (fs.existsSync(configPath)) {
			latest = Math.max(latest, fs.statSync(configPath).mtimeMs);
		}
	}
	latest = newestWriteTime(scriptsDirectory, name => name.endsWith(".ts"), latest);
	latest = newestWriteTime(path.join(pluginDirectory, "Content", "JavaScript"), () => true, latest);
	return latest;
}

function runNpm(args, description) {
	console.log(`Puerts: ${description}...`);
	const command = process.platform === "win32" ? (process.env.ComSpec || "cmd.exe") : "npm";
	const commandArgs = process.platform === "win32"
		? ["/d", "/s", "/c", "npm " + args.join(" ")]
		: args;
	const result = spawnSync(command, commandArgs, {
		cwd: scriptsDirectory,
		stdio: "inherit",
	});
	if (result.error || result.status !== 0) {
		console.error(`Puerts: npm ${args.join(" ")} failed. Ensure Node.js/npm is installed and available on PATH.`);
		process.exit(result.status ?? 1);
	}
}

const packageLockTime = fs.existsSync(packageLockFile) ? fs.statSync(packageLockFile).mtimeMs : 0;
const installedLockTime = fs.existsSync(installedLockFile) ? fs.statSync(installedLockFile).mtimeMs : -1;
const needsInstall = !fs.existsSync(nodeModulesDirectory)
	|| !fs.existsSync(installedLockFile)
	|| packageLockTime > installedLockTime;

if (needsInstall) {
	runNpm(["ci"], "installing Scripts npm dependencies (npm ci)");
}

const stampTime = fs.existsSync(buildStamp) ? fs.statSync(buildStamp).mtimeMs : -1;
const stampedSources = readStampedSources();
const currentSources = collectSources().sort();
const sourcesChanged = stampedSources === null
	|| stampedSources.length !== currentSources.length
	|| stampedSources.some((source, index) => source !== currentSources[index]);
const needsBuild = needsInstall
	|| !fs.existsSync(mainJavaScript)
	|| stampTime < 0
	|| sourcesChanged
	|| newestInputTime() > stampTime;

if (needsBuild) {
	runNpm(["run", "build"], "building project TypeScript runtime (npm run build)");
	if (!fs.existsSync(mainJavaScript)) {
		console.error("Puerts: npm run build finished without producing Scripts/JavaScript/Main.js.");
		process.exit(1);
	}
	if (!fs.existsSync(buildStamp)) {
		console.error("Puerts: npm run build finished without producing Scripts/JavaScript/.puerts-build-stamp.");
		process.exit(1);
	}
} else {
	console.log("Puerts: Scripts runtime is up to date.");
}
