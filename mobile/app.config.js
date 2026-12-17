const fs = require("node:fs");
const path = require("node:path");

/**
 * Adds Firebase's google-services.json to the Android build when the file is
 * present. The file is a repository secret, never committed: without it the
 * APK still builds and every other feature works, but phone push stays off.
 */
module.exports = ({ config }) => {
  const googleServices = path.join(__dirname, "google-services.json");
  return {
    ...config,
    android: {
      ...config.android,
      ...(fs.existsSync(googleServices)
        ? { googleServicesFile: "./google-services.json" }
        : {}),
    },
  };
};
