type VisibilitySource = Pick<Document, 'hidden' | 'addEventListener' | 'removeEventListener'>;

/**
 * Calls `task` every `ms` milliseconds while the page is visible, and returns a function that stops it.
 * A hidden tab makes no requests at all; when it becomes visible again, `task` runs at once so the
 * screen is current, and the interval resumes. Every live view in the app polls through this.
 */
export function pollWhileVisible(task: () => void, ms: number, page: VisibilitySource = document): () => void {
  let timer: ReturnType<typeof setInterval> | undefined;
  const start = () => { timer ??= setInterval(task, ms); };
  const pause = () => { clearInterval(timer); timer = undefined; };
  const onVisibility = () => {
    if (page.hidden) pause();
    else { task(); start(); }
  };
  if (!page.hidden) start();
  page.addEventListener('visibilitychange', onVisibility);
  return () => {
    pause();
    page.removeEventListener('visibilitychange', onVisibility);
  };
}
