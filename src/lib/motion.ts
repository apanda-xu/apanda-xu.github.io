/** Reveal a section once, without hiding content before the observer is ready. */
export function setupMotion() {
  if (!('IntersectionObserver' in window) || !Element.prototype.animate) return;
  const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
  const pending = new Set(document.querySelectorAll<HTMLElement>('[data-reveal]'));
  const active = new Map<HTMLElement, Animation>();
  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      const element = entry.target as HTMLElement;
      observer.unobserve(element);
      pending.delete(element);
      if (preference.matches || element.contains(document.activeElement)) continue;
      const requestedDelay = Number(element.dataset.revealDelay || 0);
      const animation = element.animate(
        [{ opacity: 0, translate: '0 16px' }, { opacity: 1, translate: '0 0' }],
        { duration: 600, delay: Number.isFinite(requestedDelay) ? Math.min(140, Math.max(0, requestedDelay)) : 0,
          easing: 'cubic-bezier(.22, 1, .36, 1)', fill: 'backwards' },
      );
      active.set(element, animation);
      const release = () => active.delete(element);
      animation.addEventListener('finish', release, { once: true });
      animation.addEventListener('cancel', release, { once: true });
    }
  }, { threshold: 0.08 });

  const syncPreference = () => {
    if (preference.matches) {
      observer.disconnect();
      active.forEach(animation => animation.cancel());
      active.clear();
    } else {
      pending.forEach(element => observer.observe(element));
    }
  };
  preference.addEventListener('change', syncPreference);
  const onFocus = (event: FocusEvent) => {
    const element = event.target instanceof Element ? event.target.closest<HTMLElement>('[data-reveal]') : null;
    if (!element) return;
    observer.unobserve(element);
    pending.delete(element);
    active.get(element)?.cancel();
  };
  document.addEventListener('focusin', onFocus);
  syncPreference();
  return () => {
    observer.disconnect();
    active.forEach(animation => animation.cancel());
    active.clear(); pending.clear();
    preference.removeEventListener('change', syncPreference);
    document.removeEventListener('focusin', onFocus);
  };
}
