// Extends app.json. google-services.json (FCM push) is referenced only when the
// file actually exists, so the app builds with or without Firebase configured —
// drop the file in and rebuild to enable push.
const { existsSync } = require("node:fs");
const { join } = require("node:path");

module.exports = ({ config }) => {
  const googleServices = join(__dirname, "google-services.json");
  if (existsSync(googleServices)) {
    config.android = { ...config.android, googleServicesFile: "./google-services.json" };
  }
  return config;
};
