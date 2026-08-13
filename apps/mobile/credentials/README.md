# Android release credentials

Keep production signing material outside Git:

- `bujhchi-upload.keystore` — Android upload key
- `keystore.env` — alias and passwords consumed by the Expo signing plugin

Both paths are ignored by the repository. Store encrypted backups separately,
never share credentials in issues or logs, and use a clean Expo prebuild before
assembling a release.
