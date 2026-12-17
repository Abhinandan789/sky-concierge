const fs = require("node:fs");
const path = require("node:path");

const { withDangerousMod } = require("expo/config-plugins");

const KEEP_RULES = `
# expo-gl 58 ships no ProGuard rules. R8 (on by default in release builds)
# removes GLView's constructor and GLContext.flush(), and the app crashes when
# the 3D globe first mounts. Keep the whole expo-gl package.
-keep class expo.modules.gl.** { *; }
`;

/**
 * Keeps expo-gl's Java classes in release builds, so mounting the 3D globe
 * cannot hit the R8 "Didn't find a correct constructor" crash.
 */
module.exports = function withExpoGlKeepRules(config) {
  return withDangerousMod(config, [
    "android",
    async (cfg) => {
      const file = path.join(
        cfg.modRequest.platformProjectRoot,
        "app",
        "proguard-rules.pro",
      );
      if (fs.existsSync(file)) {
        const text = fs.readFileSync(file, "utf8");
        if (!text.includes("expo.modules.gl")) {
          fs.appendFileSync(file, KEEP_RULES);
        }
      }
      return cfg;
    },
  ]);
};
