import type { AppPlugin } from '@capacitor/app';
import type { PluginListenerHandle } from '@capacitor/core';

interface LifecycleAuth {
  startAutoRefresh(): Promise<void>;
  stopAutoRefresh(): Promise<void>;
}

/** Subscribe before reading the launch URL so a cold/warm handoff cannot be lost. */
export async function attachMobileLifecycle(app: AppPlugin, auth: LifecycleAuth, callbacks: {
  onUrl: (url: string) => Promise<unknown>;
  onBack: () => boolean;
}): Promise<() => Promise<void>> {
  const handles: PluginListenerHandle[] = [];
  let active = true;
  let appStateVersion = 0;
  let refresh = Promise.resolve();
  const setRefresh = (foreground: boolean) => {
    // The SDK start operation awaits a stop internally. Preserve event order so
    // a rapid background transition cannot be overtaken by an earlier start.
    refresh = refresh.catch(() => {}).then(async () => {
      if (active) await (foreground ? auth.startAutoRefresh() : auth.stopAutoRefresh());
    });
    return refresh;
  };
  const dispose = async () => {
    active = false;
    await Promise.allSettled([...handles.map(handle => handle.remove()), refresh]);
    await auth.stopAutoRefresh();
  };
  try {
    handles.push(await app.addListener('appUrlOpen', ({ url }) => { if (active) void callbacks.onUrl(url); }));
    handles.push(await app.addListener('appStateChange', ({ isActive }) => {
      appStateVersion++;
      if (active) void setRefresh(isActive).catch(() => {});
    }));
    handles.push(await app.addListener('backButton', () => {
      if (active && !callbacks.onBack()) void app.minimizeApp();
    }));
    const version = appStateVersion;
    const current = await app.getState();
    if (version === appStateVersion) await setRefresh(current.isActive);
    else await refresh;
    const launch = await app.getLaunchUrl();
    if (launch?.url) await callbacks.onUrl(launch.url);
    return dispose;
  } catch {
    await dispose();
    throw new Error('Native app initialization failed');
  }
}
