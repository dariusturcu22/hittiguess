import { useCallback, useEffect, useState } from "react";

import { SONG_SKIPPED_NOTICE_DURATION_MILLISECONDS } from "@/lib/song-skip";

export function useSongSkippedNotice() {
  // Counts skips so that a second skip restarts the timer of a notice still on screen.
  const [noticeSequence, setNoticeSequence] = useState(0);
  const [dismissedSequence, setDismissedSequence] = useState(0);
  const showNotice = useCallback(() => setNoticeSequence((sequence) => sequence + 1), []);

  useEffect(() => {
    if (noticeSequence === 0) return;
    const timeout = window.setTimeout(() => setDismissedSequence(noticeSequence), SONG_SKIPPED_NOTICE_DURATION_MILLISECONDS);
    return () => window.clearTimeout(timeout);
  }, [noticeSequence]);

  return { isNoticeVisible: noticeSequence > dismissedSequence, showNotice };
}
