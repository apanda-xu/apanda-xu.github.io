/** Enhance the native article outline; never store or expose private reading state. */
export function setupReading() {
  const details = document.querySelector<HTMLDetailsElement>('[data-article-toc]');
  const prose = document.querySelector<HTMLElement>('.article-grid .prose');
  if (!details || !prose) return () => {};
  const entries = Array.from(details.querySelectorAll<HTMLElement>('[data-toc-target]')).flatMap(control => {
    const heading = document.getElementById(control.dataset.tocTarget || '');
    return heading && prose.contains(heading) ? [{ control, heading }] : [];
  });
  const mobile = matchMedia('(max-width: 760px)');
  const adapt = () => { details.open = !mobile.matches; };
  adapt(); mobile.addEventListener('change', adapt);
  let frame = 0;
  function update() {
    frame = 0;
    const visible = entries.filter(({ heading }) => heading.getClientRects().length);
    let current = visible[0];
    for (const entry of visible) {
      if (entry.heading.getBoundingClientRect().top <= 120) current = entry;
    }
    if (scrollY > 0 && scrollY + innerHeight >= document.documentElement.scrollHeight - 2) current = visible.at(-1);
    for (const entry of entries) {
      if (entry === current) entry.control.setAttribute('aria-current', 'location');
      else entry.control.removeAttribute('aria-current');
    }
  }
  const schedule = () => { if (!frame) frame = requestAnimationFrame(update); };
  const select = (event: MouseEvent) => {
    if (event.button !== 0 || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
    const control = (event.target as Element).closest<HTMLElement>('[data-toc-target]');
    const entry = entries.find(item => item.control === control);
    if (!entry) return;
    // Collapse before native anchor navigation or the private button's scroll handler.
    if (mobile.matches) details!.open = false;
    for (let ancestor = entry.heading.parentElement; ancestor && ancestor !== prose; ancestor = ancestor.parentElement) {
      if (ancestor instanceof HTMLDetailsElement) ancestor.open = true;
    }
    entry.heading.setAttribute('tabindex', '-1');
    entry.heading.focus({ preventScroll: true });
    schedule();
  };
  details.addEventListener('click', select, { capture: true });
  window.addEventListener('scroll', schedule, { passive: true });
  window.addEventListener('resize', schedule, { passive: true });
  prose.addEventListener('toggle', schedule, { capture: true });
  update();
  return () => {
    cancelAnimationFrame(frame);
    mobile.removeEventListener('change', adapt);
    details.removeEventListener('click', select, { capture: true });
    window.removeEventListener('scroll', schedule);
    window.removeEventListener('resize', schedule);
    prose.removeEventListener('toggle', schedule, { capture: true });
  };
}
