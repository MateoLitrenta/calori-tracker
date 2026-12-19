import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

export async function pinCapacitorSwiftPackage(root) {
  const swiftFile = join(root, 'ios/App/CapApp-SPM/Package.swift');
  const swift = await readFile(swiftFile, 'utf8');
  const packageJSON = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'));
  const nativeVersion = packageJSON.dependencies['@capacitor/ios'];
  if (!/^\d+\.\d+\.\d+$/.test(nativeVersion)) throw new Error('Capacitor iOS must use an exact version');
  const dependency = /url: "https:\/\/github\.com\/ionic-team\/capacitor-swift-pm\.git",\s*(?:from|exact): "[^"]+"/g;
  if ([...swift.matchAll(dependency)].length !== 1) throw new Error('Cannot locate one Capacitor Swift package dependency');
  await writeFile(swiftFile, swift.replace(dependency,
    `url: "https://github.com/ionic-team/capacitor-swift-pm.git", exact: "${nativeVersion}"`));
}
