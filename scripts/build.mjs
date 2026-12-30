#!/usr/bin/env node
/**
 * Build & package script for #LaLigaGate extension (Chrome MV3 & Firefox MV3).
 * Outputs unpacked folders and store-ready ZIP packages under dist/.
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const DIST = path.join(ROOT, 'dist');

const RUNTIME_FILES = [
  'background.js',
  'popup.html',
  'popup.css',
  'popup.js',
  'lib',
  'icons',
];

function copyRecursive(src, dest) {
  const stat = fs.statSync(src);
  if (stat.isDirectory()) {
    fs.mkdirSync(dest, { recursive: true });
    for (const entry of fs.readdirSync(src)) {
      if (entry === '.DS_Store' || entry === 'Thumbs.db') continue;
      copyRecursive(path.join(src, entry), path.join(dest, entry));
    }
  } else {
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(src, dest);
  }
}

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

function verifyManifestAssets(targetDir, manifest) {
  const referencedFiles = new Set();
  for (const iconPath of Object.values(manifest.icons || {})) {
    referencedFiles.add(iconPath);
  }
  for (const iconPath of Object.values(manifest.action?.default_icon || {})) {
    referencedFiles.add(iconPath);
  }
  if (manifest.action?.default_popup) {
    referencedFiles.add(manifest.action.default_popup);
  }
  if (manifest.background?.service_worker) {
    referencedFiles.add(manifest.background.service_worker);
  }
  for (const script of manifest.background?.scripts || []) {
    referencedFiles.add(script);
  }

  for (const rel of referencedFiles) {
    const full = path.join(targetDir, rel);
    if (!fs.existsSync(full)) {
      throw new Error(`Missing manifest-referenced asset in build: ${rel}`);
    }
  }
}

function createZip(sourceDir, outputZip) {
  if (fs.existsSync(outputZip)) {
    fs.unlinkSync(outputZip);
  }
  execFileSync('zip', ['-rq', outputZip, '.'], { cwd: sourceDir });
  const sizeKb = (fs.statSync(outputZip).size / 1024).toFixed(1);
  console.log(`Packaged ${path.relative(ROOT, outputZip)} (${sizeKb} KB)`);
}

function buildTarget(targetName, manifestSrcName) {
  const manifestPath = path.join(ROOT, manifestSrcName);
  const manifest = readJson(manifestPath);
  const targetDir = path.join(DIST, targetName);

  fs.rmSync(targetDir, { recursive: true, force: true });
  fs.mkdirSync(targetDir, { recursive: true });

  for (const item of RUNTIME_FILES) {
    const src = path.join(ROOT, item);
    if (!fs.existsSync(src)) {
      throw new Error(`Missing runtime file/dir: ${item}`);
    }
    copyRecursive(src, path.join(targetDir, item));
  }

  fs.copyFileSync(manifestPath, path.join(targetDir, 'manifest.json'));
  verifyManifestAssets(targetDir, manifest);

  const zipPath = path.join(DIST, `laligagate-${targetName}-v${manifest.version}.zip`);
  createZip(targetDir, zipPath);
  return manifest.version;
}

function main() {
  const chromeManifest = readJson(path.join(ROOT, 'manifest.json'));
  const firefoxManifest = readJson(path.join(ROOT, 'manifest.firefox.json'));

  if (chromeManifest.version !== firefoxManifest.version) {
    throw new Error(
      `Version mismatch: manifest.json (${chromeManifest.version}) !== manifest.firefox.json (${firefoxManifest.version})`,
    );
  }

  fs.mkdirSync(DIST, { recursive: true });
  buildTarget('chrome', 'manifest.json');
  buildTarget('firefox', 'manifest.firefox.json');
  console.log(`Build completed successfully for v${chromeManifest.version}.`);
}

main();
