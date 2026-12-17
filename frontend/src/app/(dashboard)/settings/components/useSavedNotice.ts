import { useEffect, useState } from "react";

const SAVED_NOTICE_MS = 2500;

/** Returns [visible, flash]: flash() shows the "Saved" notice for a moment. */
export function useSavedNotice() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (!visible) return;
    const timer = setTimeout(() => setVisible(false), SAVED_NOTICE_MS);
    return () => clearTimeout(timer);
  }, [visible]);

  return [visible, () => setVisible(true)] as const;
}
