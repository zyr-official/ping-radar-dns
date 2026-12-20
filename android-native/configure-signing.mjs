import fs from 'node:fs';

const gradlePath = 'android/app/build.gradle';
let gradle = fs.readFileSync(gradlePath, 'utf8');

if (!gradle.includes('signingConfigs {')) {
  const buildTypes = gradle.indexOf('buildTypes {');
  if (buildTypes < 0) throw new Error('Could not find buildTypes block in app/build.gradle');
  const signing = `signingConfigs {
        release {
            storeFile file(System.getenv('ANDROID_KEYSTORE_PATH'))
            storePassword System.getenv('ANDROID_KEYSTORE_PASSWORD')
            keyAlias System.getenv('ANDROID_KEY_ALIAS')
            keyPassword System.getenv('ANDROID_KEY_PASSWORD')
        }
    }

    `;
  gradle = gradle.slice(0, buildTypes) + signing + gradle.slice(buildTypes);
}

const buildTypesStart = gradle.indexOf('buildTypes {');
if (buildTypesStart < 0) throw new Error('Could not find buildTypes block in app/build.gradle');
const releaseMatch = /release\\s*\\{/m.exec(gradle.slice(buildTypesStart));
if (!releaseMatch) throw new Error('Could not find release buildType in app/build.gradle');
const afterOpen = buildTypesStart + releaseMatch.index + releaseMatch[0].length;
const tail = gradle.slice(afterOpen);
if (!tail.includes('signingConfig signingConfigs.release')) {
  gradle = gradle.slice(0, afterOpen) + `
            signingConfig signingConfigs.release` + gradle.slice(afterOpen);
}

fs.writeFileSync(gradlePath, gradle, 'utf8');
console.log('Configured APK release signing from GitHub Actions secrets.');
