import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { mobileEnvironment, projectRoot } from './environment.mjs';

const xml = value => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&apos;');

try {
  const { configuration } = mobileEnvironment();
  const marker = JSON.parse(await readFile(resolve(projectRoot, 'dist-mobile/calori-lab.json'), 'utf8'));
  if (marker.kind !== 'calori-mobile-lab' || marker.version !== 1 || marker.salesEnabled !== false ||
      marker.apiOrigin !== configuration.apiOrigin || marker.supabaseUrl !== configuration.supabaseUrl) {
    throw new Error('Rebuild the current lab configuration with npm run mobile:sync');
  }

  const origins = [configuration.apiOrigin, configuration.supabaseUrl].map(origin => new URL(origin));
  const httpHosts = [...new Set(origins.filter(url => url.protocol === 'http:').map(url =>
    url.hostname.replace(/^\[|\]$/g, ''),
  ))];
  const networkFile = resolve(projectRoot, 'android/app/src/debug/res/xml/calori_lab_network_security_config.xml');
  await mkdir(dirname(networkFile), { recursive: true });
  await writeFile(networkFile, `<?xml version="1.0" encoding="utf-8"?>
<network-security-config>
    <base-config cleartextTrafficPermitted="false" />
${httpHosts.length ? `    <domain-config cleartextTrafficPermitted="true">
${httpHosts.map(host => `        <domain includeSubdomains="false">${xml(host)}</domain>`).join('\n')}
    </domain-config>\n` : ''}</network-security-config>
`);

  // Only the Debug configuration points here; Release uses the unmodified Info.plist.
  const info = await readFile(resolve(projectRoot, 'ios/App/App/Info.plist'), 'utf8');
  const exceptionDomains = httpHosts.map(host => `
        <key>${xml(host)}</key><dict>
            <key>NSExceptionAllowsInsecureHTTPLoads</key><true/>
            <key>NSIncludesSubdomains</key><false/>
        </dict>`).join('');
  const debugInfo = info.replace(/<\/dict>\s*<\/plist>\s*$/, `
    <key>NSLocalNetworkUsageDescription</key>
    <string>Calori Lab se conecta al laboratorio local para probar la app con cuentas sintéticas.</string>
    <key>NSAppTransportSecurity</key><dict>
        <key>NSAllowsLocalNetworking</key><true/>
        <key>NSExceptionDomains</key><dict>${exceptionDomains}
        </dict>
    </dict>
</dict>
</plist>
`);
  await writeFile(resolve(projectRoot, 'ios/App/App/Info-Debug.generated.plist'), debugInfo);

  // Capacitor emits a semver range; preserve the exact native version selected in npm.
  // The hook reapplies this after every sync, including direct `npx cap sync` calls.
  const swiftFile = resolve(projectRoot, 'ios/App/CapApp-SPM/Package.swift');
  const swift = await readFile(swiftFile, 'utf8');
  const packageJSON = JSON.parse(await readFile(resolve(projectRoot, 'package.json'), 'utf8'));
  const nativeVersion = packageJSON.dependencies['@capacitor/ios'];
  if (!/^\d+\.\d+\.\d+$/.test(nativeVersion)) throw new Error('Capacitor iOS must use an exact version');
  const dependency = /url: "https:\/\/github\.com\/ionic-team\/capacitor-swift-pm\.git",\s*(?:from|exact): "[^"]+"/;
  if (!dependency.test(swift)) throw new Error('Cannot locate the Capacitor Swift package dependency');
  await writeFile(swiftFile, swift.replace(dependency,
    `url: "https://github.com/ionic-team/capacitor-swift-pm.git", exact: "${nativeVersion}"`));
  console.info('Calori Lab native settings ready; local HTTP exceptions exist only in Debug.');
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Calori Lab native preparation failed');
  process.exitCode = 1;
}
