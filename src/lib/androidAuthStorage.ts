import { registerPlugin } from '@capacitor/core';

interface AndroidAuthStoragePlugin {
  initialize(options: { namespace: string; legacy: Record<string, string> }): Promise<void>;
  get(options: { namespace: string; key: string }): Promise<{ value?: string }>;
  set(options: { namespace: string; key: string; value: string }): Promise<void>;
  remove(options: { namespace: string; key: string }): Promise<void>;
}

export function createAndroidAuthStorage(
  supabaseUrl: string,
  bridge = registerPlugin<AndroidAuthStoragePlugin>('CaloriAuthStorage'),
  legacyStorage: Pick<Storage, 'length' | 'key' | 'getItem' | 'removeItem'> = localStorage,
) {
  // Keep the same storage namespace that the installed SDK used in the WebView.
  const storageKey = `sb-${new URL(supabaseUrl).hostname.split('.')[0]}-auth-token`;
  let initialized: Promise<void> | undefined;

  function initialize() {
    initialized ??= (async () => {
      const legacy: Record<string, string> = {};
      for (let index = 0; index < legacyStorage.length; index++) {
        const key = legacyStorage.key(index);
        if (!key?.startsWith(storageKey)) continue;
        const suffix = key.slice(storageKey.length);
        if (suffix && !/^-(?:user|code-verifier|flows-code-verifier|flow-[A-Za-z0-9_-]{8,64}-code-verifier)$/.test(suffix)) continue;
        const value = legacyStorage.getItem(key);
        if (value !== null) legacy[key] = value;
      }
      await bridge.initialize({ namespace: storageKey, legacy });
      for (const key of Object.keys(legacy)) legacyStorage.removeItem(key);
    })().catch(error => {
      initialized = undefined;
      throw error;
    });
    return initialized;
  }

  const storage = {
    async getItem(key: string) {
      await initialize();
      return (await bridge.get({ namespace: storageKey, key })).value ?? null;
    },
    async setItem(key: string, value: string) {
      await initialize();
      await bridge.set({ namespace: storageKey, key, value });
    },
    async removeItem(key: string) {
      await initialize();
      await bridge.remove({ namespace: storageKey, key });
    },
  };
  return { storageKey, storage };
}
