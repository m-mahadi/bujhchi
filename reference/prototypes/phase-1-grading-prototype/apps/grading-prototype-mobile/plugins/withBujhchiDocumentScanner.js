const { AndroidConfig, createRunOncePlugin, withAndroidManifest } = require("@expo/config-plugins");

function withBujhchiDocumentScanner(config) {
  return withAndroidManifest(config, (mod) => {
    const manifest = mod.modResults;
    AndroidConfig.Permissions.addPermission(manifest, "android.permission.CAMERA");
    return mod;
  });
}

module.exports = createRunOncePlugin(withBujhchiDocumentScanner, "with-bujhchi-document-scanner", "0.1.0");
