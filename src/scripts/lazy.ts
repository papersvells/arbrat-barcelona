export function whenNearViewport(
  element: Element | null,
  callback: () => void,
  rootMargin = '300px 0px',
): void {
  if (!element) return;
  if (!('IntersectionObserver' in window)) {
    callback();
    return;
  }
  let done = false;
  const run = () => {
    if (done) return;
    done = true;
    observer.disconnect();
    callback();
  };
  const observer = new IntersectionObserver(
    (entries) => {
      if (entries.some((entry) => entry.isIntersecting)) run();
    },
    { rootMargin },
  );
  observer.observe(element);
}
