import * as SecureStore from "expo-secure-store";

const CHUNK_SIZE = 2000;
const CHUNK_MANIFEST_PREFIX = "chunked:";

async function deleteChunks(key: string, manifest: string | null): Promise<void> {
  await SecureStore.deleteItemAsync(key);
  if (!manifest?.startsWith(CHUNK_MANIFEST_PREFIX)) {
    return;
  }

  const count = Number.parseInt(manifest.slice(CHUNK_MANIFEST_PREFIX.length), 10);
  if (!Number.isFinite(count) || count <= 0) {
    return;
  }

  for (let index = 0; index < count; index += 1) {
    await SecureStore.deleteItemAsync(`${key}.${index}`);
  }
}

export const secureStoreAdapter = {
  async getItem(key: string): Promise<string | null> {
    const manifest = await SecureStore.getItemAsync(key);
    if (manifest === null) {
      return null;
    }

    if (!manifest.startsWith(CHUNK_MANIFEST_PREFIX)) {
      return manifest;
    }

    const count = Number.parseInt(manifest.slice(CHUNK_MANIFEST_PREFIX.length), 10);
    if (!Number.isFinite(count) || count <= 0) {
      return null;
    }

    let value = "";
    for (let index = 0; index < count; index += 1) {
      const chunk = await SecureStore.getItemAsync(`${key}.${index}`);
      if (chunk === null) {
        return null;
      }
      value += chunk;
    }

    return value;
  },

  async setItem(key: string, value: string): Promise<void> {
    const existing = await SecureStore.getItemAsync(key);
    await deleteChunks(key, existing);

    if (value.length <= CHUNK_SIZE) {
      await SecureStore.setItemAsync(key, value);
      return;
    }

    const chunkCount = Math.ceil(value.length / CHUNK_SIZE);
    for (let index = 0; index < chunkCount; index += 1) {
      const chunk = value.slice(index * CHUNK_SIZE, (index + 1) * CHUNK_SIZE);
      await SecureStore.setItemAsync(`${key}.${index}`, chunk);
    }

    await SecureStore.setItemAsync(key, `${CHUNK_MANIFEST_PREFIX}${chunkCount}`);
  },

  async removeItem(key: string): Promise<void> {
    const manifest = await SecureStore.getItemAsync(key);
    await deleteChunks(key, manifest);
  },
};
