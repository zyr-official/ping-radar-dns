import fs from 'node:fs';
import path from 'node:path';

const pkgDir = 'android/app/src/main/java/com/zyrofficial/pingradardns';
fs.mkdirSync(pkgDir, { recursive: true });

fs.copyFileSync('android-native/DnsVpnService.java', path.join(pkgDir, 'DnsVpnService.java'));
fs.copyFileSync('android-native/MainActivity.java', path.join(pkgDir, 'MainActivity.java'));

const manifestPath = 'android/app/src/main/AndroidManifest.xml';
let manifest = fs.readFileSync(manifestPath, 'utf8');

if (!manifest.includes('ACCESS_NETWORK_STATE')) {
  manifest = manifest.replace(
    '<uses-permission android:name="android.permission.INTERNET" />',
    `<uses-permission android:name="android.permission.INTERNET" />\n    <uses-permission android:name="android.permission.ACCESS_NETWORK_STATE" />`
  );
}

if (!manifest.includes('DnsVpnService')) {
  const vpnServiceXml = `
        <service
            android:name=".DnsVpnService"
            android:permission="android.permission.BIND_VPN_SERVICE"
            android:exported="false">
            <intent-filter>
                <action android:name="android.net.VpnService" />
            </intent-filter>
        </service>`;
  manifest = manifest.replace('</application>', `${vpnServiceXml}\n    </application>`);
}

if (!manifest.includes('usesCleartextTraffic')) {
  manifest = manifest.replace(
    '<application',
    '<application\n        android:usesCleartextTraffic="true"'
  );
}

fs.writeFileSync(manifestPath, manifest, 'utf8');

const appGradlePath = 'android/app/build.gradle';
let appGradle = fs.readFileSync(appGradlePath, 'utf8');

if (!appGradle.includes('multiDexEnabled true')) {
  appGradle = appGradle.replace(
    'versionName "1.0"',
    'versionName "1.0"\n        multiDexEnabled true'
  );
}

if (!appGradle.includes('tapsell-plus-sdk-android')) {
  appGradle = appGradle.replace(
    'dependencies {',
    `dependencies {\n    implementation 'androidx.multidex:multidex:2.0.1'\n    implementation 'androidx.activity:activity:1.8.2'\n    implementation 'ir.tapsell.plus:tapsell-plus-sdk-android:2.3.3'\n    implementation('com.google.android.gms:play-services-ads-identifier:18.1.0') {\n        exclude group: 'com.android.support'\n    }`
  );
}

fs.writeFileSync(appGradlePath, appGradle, 'utf8');

const rootGradlePath = 'android/build.gradle';
let rootGradle = fs.readFileSync(rootGradlePath, 'utf8');
if (!rootGradle.includes('mavenCentral()')) {
  rootGradle = rootGradle.replace('repositories {', 'repositories {\n        mavenCentral()');
  fs.writeFileSync(rootGradlePath, rootGradle, 'utf8');
}

console.log('Successfully patched Android project with DnsVpnService + TapsellPlus SDK');
