import { useEffect, useRef, useState } from "react";
import { forensicApi } from "../api/client";

/**
 * Fetches an auth-protected evidence frame as a blob URL.
 *
 * The previous image stays on screen until the next one has loaded, and a
 * blob URL is only revoked once nothing renders it any more — revoking it
 * early is what produced broken-image flashes and ERR_FILE_NOT_FOUND.
 */
export function useProtectedImage(caseId: string, path: string | null | undefined) {
  const [url, setUrl] = useState("");
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const currentRef = useRef("");

  useEffect(() => {
    let cancelled = false;
    if (!path) {
      setLoading(false);
      setFailed(false);
      return;
    }
    setLoading(true);
    setFailed(false);
    forensicApi
      .fetchProtectedImageUrl(caseId, path)
      .then((next) => {
        if (cancelled) {
          if (next) URL.revokeObjectURL(next);
          return;
        }
        const prev = currentRef.current;
        currentRef.current = next;
        setUrl(next);
        setFailed(!next);
        if (prev) window.setTimeout(() => URL.revokeObjectURL(prev), 1000);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [caseId, path]);

  // Revoke whatever is still held when the component unmounts.
  useEffect(
    () => () => {
      if (currentRef.current) URL.revokeObjectURL(currentRef.current);
    },
    []
  );

  return { url, loading, failed };
}
