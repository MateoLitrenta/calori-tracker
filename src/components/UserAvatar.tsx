import { useEffect, useState } from 'react';
import { User } from '@phosphor-icons/react';
import type { Language } from '../i18n/language.ts';
import { navigation } from '../i18n/navigation.ts';
import { supabase } from '../lib/supabase';
import { isNativePlatform } from '../lib/mobileEnvironment.ts';
import { useNativePrivatePhoto } from '../hooks/useNativePrivatePhoto.ts';

const signedUrlCache = new Map<string, { expiresAt: number; promise: Promise<string | null> }>();

export function clearAvatarCacheForOwner(owner: string): void {
  for (const key of signedUrlCache.keys()) {
    if (key.startsWith(owner + ':')) signedUrlCache.delete(key);
  }
}

interface UserAvatarProps {
  userId: string;
  path?: string | null;
  size: number;
  revision?: number;
  className?: string;
  language?: Language;
}

export default function UserAvatar({ userId, path, size, revision = 0, className = '', language = 'es' }: UserAvatarProps) {
  const copy = navigation[language].avatar;
  const key = `${userId}:${path ?? ''}:${revision}`;
  const [resolved, setResolved] = useState<{ key: string; url: string | null } | null>(null);
  const validPath = path === `${userId}/profile.webp` || path === `${userId}/profile.jpg`;

  const native = isNativePlatform();
  const privateUrl = useNativePrivatePhoto('avatars', native && validPath ? path ?? null : null, revision);

  useEffect(() => {
    if (native || !validPath || !path) return;
    let current = true;
    let cached = signedUrlCache.get(key);
    if (!cached || cached.expiresAt < Date.now()) {
      const promise = supabase.storage.from('avatars').createSignedUrl(path, 3600)
        .then(({ data, error }) => error || !data ? null : `${data.signedUrl}&v=${revision}`);
      cached = { expiresAt: Date.now() + 50 * 60 * 1000, promise };
      signedUrlCache.set(key, cached);
    }
    void cached.promise.then(url => {
      if (current) setResolved({ key, url });
      if (!url) signedUrlCache.delete(key);
    });
    return () => { current = false; };
  }, [key, native, path, revision, validPath]);

  const url = native ? privateUrl : validPath && resolved?.key === key ? resolved.url : null;
  return (
    <span
      className={`inline-flex flex-none items-center justify-center overflow-hidden rounded-full bg-[var(--fit-soft)] text-[var(--fit-quiet)] ${className}`}
      style={{ width: size, height: size }}
    >
      {url ? (
        <img src={url} alt={copy.photo} className="h-full w-full object-cover" onError={() => {
          if (native) return;
          signedUrlCache.delete(key);
          setResolved({ key, url: null });
        }} />
      ) : (
        <User size={Math.round(size * 0.48)} weight="regular" role="img" aria-label={copy.empty} />
      )}
    </span>
  );
}
