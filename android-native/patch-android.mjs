import fs from 'node:fs';
import path from 'node:path';

const pkgDir = 'android/app/src/main/java/com/zyrofficial/pingradardns';
fs.mkdirSync(pkgDir, { recursive: true });

fs.copyFileSync('android-native/DnsVpnService.java', path.join(pkgDir, 'DnsVpnService.java'));
fs.copyFileSync('android-native/MainActivity.java', path.join(pkgDir, 'MainActivity.java'));

// Create native ad fullscreen layout and drawable resources matching the reference UI
const layoutDir = 'android/app/src/main/res/layout';
const drawableDir = 'android/app/src/main/res/drawable';
fs.mkdirSync(layoutDir, { recursive: true });
fs.mkdirSync(drawableDir, { recursive: true });

const ctaDrawableXml = `<?xml version="1.0" encoding="utf-8"?>
<shape xmlns:android="http://schemas.android.com/apk/res/android" android:shape="rectangle">
    <solid android:color="#060D1A" />
    <corners android:radius="28dp" />
    <stroke android:width="1.5dp" android:color="#5938BDF8" />
</shape>
`;
fs.writeFileSync(path.join(drawableDir, 'adivery_cta_bg.xml'), ctaDrawableXml, 'utf8');

const xmlDir = 'android/app/src/main/res/xml';
const iconDir = 'android/app/src/main/res/drawable-nodpi';
fs.mkdirSync(xmlDir, { recursive: true });
fs.mkdirSync(iconDir, { recursive: true });
fs.copyFileSync(
  'android-native/network_security_config.xml',
  path.join(xmlDir, 'network_security_config.xml')
);
if (fs.existsSync('public/ping-radar-icon.png')) {
  fs.copyFileSync(
    'public/ping-radar-icon.png',
    path.join(iconDir, 'ping_radar_icon.png')
  );
}

const nativeLayoutXml = `<?xml version="1.0" encoding="utf-8"?>
<LinearLayout xmlns:android="http://schemas.android.com/apk/res/android"
    android:id="@+id/adivery_wrapper"
    android:layout_width="match_parent"
    android:layout_height="wrap_content"
    android:orientation="vertical"
    android:padding="12dp">

    <com.adivery.sdk.AdiveryNativeAdMediaView
        android:id="@+id/adivery_image"
        android:layout_width="match_parent"
        android:layout_height="220dp"
        android:adjustViewBounds="true"
        android:scaleType="centerCrop" />

    <LinearLayout
        android:layout_width="match_parent"
        android:layout_height="wrap_content"
        android:layout_marginTop="20dp"
        android:gravity="center_vertical"
        android:orientation="horizontal">

        <LinearLayout
            android:layout_width="0dp"
            android:layout_height="wrap_content"
            android:layout_weight="1"
            android:layout_marginEnd="12dp"
            android:orientation="vertical">

            <TextView
                android:id="@+id/adivery_headline"
                android:layout_width="match_parent"
                android:layout_height="wrap_content"
                android:gravity="right"
                android:maxLines="1"
                android:ellipsize="end"
                android:textColor="#FFFFFF"
                android:textSize="18sp"
                android:textStyle="bold" />

            <TextView
                android:id="@+id/adivery_advertiser"
                android:layout_width="match_parent"
                android:layout_height="wrap_content"
                android:layout_marginTop="2dp"
                android:gravity="right"
                android:maxLines="1"
                android:ellipsize="end"
                android:textColor="#94A3B8"
                android:textSize="12sp" />
        </LinearLayout>

        <ImageView
            android:id="@+id/adivery_icon"
            android:layout_width="44dp"
            android:layout_height="44dp"
            android:scaleType="centerCrop"
            android:contentDescription="Brand Icon" />
    </LinearLayout>

    <TextView
        android:id="@+id/adivery_description"
        android:layout_width="match_parent"
        android:layout_height="wrap_content"
        android:layout_marginTop="12dp"
        android:gravity="right"
        android:maxLines="2"
        android:ellipsize="end"
        android:textColor="#E2E8F0"
        android:textSize="14sp"
        android:textStyle="bold" />

    <Button
        android:id="@+id/adivery_call_to_action"
        android:layout_width="match_parent"
        android:layout_height="52dp"
        android:layout_marginTop="24dp"
        android:background="@drawable/adivery_cta_bg"
        android:textAllCaps="false"
        android:textColor="#FFFFFF"
        android:textSize="15sp"
        android:textStyle="bold" />
</LinearLayout>
`;
fs.writeFileSync(path.join(layoutDir, 'adivery_fullscreen_native.xml'), nativeLayoutXml, 'utf8');

// 1. Patch AndroidManifest.xml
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

// Release builds must never permit unencrypted HTTP traffic.
manifest = manifest.replace(
  /android:usesCleartextTraffic="[^"]*"/,
  'android:usesCleartextTraffic="false"'
);
if (!manifest.includes('usesCleartextTraffic')) {
  manifest = manifest.replace(
    '<application',
    '<application\n        android:usesCleartextTraffic="false"'
  );
}

// Apply Android's platform trust store and reject cleartext network traffic.
manifest = manifest.replace(
  /android:networkSecurityConfig="[^"]*"/,
  'android:networkSecurityConfig="@xml/network_security_config"'
);
if (!manifest.includes('networkSecurityConfig')) {
  manifest = manifest.replace(
    '<application',
    '<application\n        android:networkSecurityConfig="@xml/network_security_config"'
  );
}

// Set the English launcher name shown under the app icon.
manifest = manifest.replace(
  /<application\\b([^>]*)>/,
  (_match, rawAttrs) => {
    let attrs = rawAttrs.replace(/\\sandroid:label="[^"]*"/, '');
    attrs += '\\n        android:label="Ping Radar"';
    return '<application' + attrs + '>';
  }
);

// Use the Ping Radar artwork as the Android launcher icon when the asset is present.
if (fs.existsSync('public/ping-radar-icon.png')) {
  manifest = manifest.replace(/<application\b([^>]*)>/, (_match, rawAttrs) => {
    let attrs = rawAttrs
      .replace(/\sandroid:icon="[^"]*"/, '')
      .replace(/\sandroid:roundIcon="[^"]*"/, '');
    attrs += '\n        android:icon="@drawable/ping_radar_icon"';
    attrs += '\n        android:roundIcon="@drawable/ping_radar_icon"';
    return '<application' + attrs + '>';
  });
}

fs.writeFileSync(manifestPath, manifest, 'utf8');

// 2. Patch android/app/build.gradle
const appGradlePath = 'android/app/build.gradle';
let appGradle = fs.readFileSync(appGradlePath, 'utf8');

if (!appGradle.includes('multiDexEnabled true')) {
  appGradle = appGradle.replace(
    'versionName "1.0"',
    'versionName "1.0"\n        multiDexEnabled true'
  );
}

if (!appGradle.includes('com.adivery:sdk')) {
  appGradle = appGradle.replace(
    'dependencies {',
    `dependencies {\n    implementation 'androidx.multidex:multidex:2.0.1'\n    implementation 'androidx.activity:activity:1.8.2'\n    implementation 'com.adivery:sdk:4.10.0'\n    implementation 'com.google.android.gms:play-services-ads-identifier:18.1.0'`
  );
}

fs.writeFileSync(appGradlePath, appGradle, 'utf8');

// 3. Ensure mavenCentral() exists in android/build.gradle
const rootGradlePath = 'android/build.gradle';
let rootGradle = fs.readFileSync(rootGradlePath, 'utf8');
if (!rootGradle.includes('mavenCentral()')) {
  rootGradle = rootGradle.replaceAll('repositories {', 'repositories {\n        mavenCentral()');
  fs.writeFileSync(rootGradlePath, rootGradle, 'utf8');
}

console.log('Successfully patched Android project with DnsVpnService + Adivery Native Fullscreen SDK 4.10.0');
