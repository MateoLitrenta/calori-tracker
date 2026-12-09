import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';

type PhotoBucket = 'avatars' | 'meal-photos';

// Native previews use owner-authenticated reads and only keep the bytes in memory.
export function useNativePrivatePhoto(bucket: PhotoBucket, path: string | null, revision = 0): string | null {
  const key = path ? `${path}:${revision}` : null;
  const [preview, setPreview] = useState<{ key: string; url: string } | null>(null);

  useEffect(() => {
    if (!path || !key) return;
    const request = new AbortController();
    let objectUrl: string | undefined;

    void (async () => {
      try {
        const { data, error } = await supabase.storage.from(bucket)
          .download(path, {}, { signal: request.signal, cache: 'no-store' });
        if (request.signal.aborted || error || !data?.size) return;
        objectUrl = URL.createObjectURL(data);
        setPreview({ key, url: objectUrl });
      } catch { /* The owner can still use the remaining record or profile UI. */ }
    })();

    return () => {
      request.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [bucket, key, path]);

  return preview?.key === key ? preview.url : null;
}
