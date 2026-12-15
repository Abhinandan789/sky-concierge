import { existsSync, readFileSync, writeFileSync } from "node:fs";

/**
 * Point the generated Android release build at a real signing key.
 *
 * `expo prebuild` writes a release build type that is signed with the debug
 * key, so the APK would be a debug one. This script adds a release signing
 * config that reads the key and passwords from the environment, so no secret
 * ever lands in the repository.
 *
 * Run after `expo prebuild`, from anywhere:
 *   node mobile/scripts/sign-android-release.mjs
 */
const gradleFile = new URL("../android/app/build.gradle", import.meta.url);

if (!existsSync(gradleFile)) {
  console.error(
    "android/app/build.gradle is missing. Run `expo prebuild --platform android` first.",
  );
  process.exit(1);
}

const required = [
  "ANDROID_KEYSTORE_PATH",
  "ANDROID_KEYSTORE_PASSWORD",
  "ANDROID_KEY_ALIAS",
  "ANDROID_KEY_PASSWORD",
];
const missing = required.filter((name) => !process.env[name]);
if (missing.length > 0) {
  console.error(`Missing settings for signing: ${missing.join(", ")}`);
  process.exit(1);
}

let gradle = readFileSync(gradleFile, "utf8");

if (gradle.includes("ANDROID_KEYSTORE_PATH")) {
  console.log("Signing config already present.");
  process.exit(0);
}

// The release build type is the one under buildTypes, not the signing block.
const buildTypesAt = gradle.indexOf("buildTypes {");
const releaseAt =
  buildTypesAt === -1 ? -1 : gradle.indexOf("release {", buildTypesAt);
const debugSigning = "signingConfig signingConfigs.debug";
const signingAt =
  releaseAt === -1 ? -1 : gradle.indexOf(debugSigning, releaseAt);
if (signingAt === -1) {
  console.error("Could not find the release signingConfig line.");
  process.exit(1);
}

// Only the release build type changes; debug builds keep the debug key.
gradle =
  gradle.slice(0, signingAt) +
  "signingConfig signingConfigs.release" +
  gradle.slice(signingAt + debugSigning.length);

const anchor = "signingConfigs {";
const anchorAt = gradle.indexOf(anchor);
if (anchorAt === -1) {
  console.error("No signingConfigs block in build.gradle.");
  process.exit(1);
}

// The key is read at build time, so the file holds no secret.
const releaseConfig = `
        release {
            storeFile file(System.getenv("ANDROID_KEYSTORE_PATH"))
            storePassword System.getenv("ANDROID_KEYSTORE_PASSWORD")
            keyAlias System.getenv("ANDROID_KEY_ALIAS")
            keyPassword System.getenv("ANDROID_KEY_PASSWORD")
        }`;

gradle =
  gradle.slice(0, anchorAt + anchor.length) +
  releaseConfig +
  gradle.slice(anchorAt + anchor.length);

writeFileSync(gradleFile, gradle);
console.log("Release signing config added.");
