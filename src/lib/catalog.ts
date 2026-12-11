/** Public and authorized cards share filtering; private searches never enter the URL. */
export function setupCatalog(signedIn: boolean, signal: AbortSignal) {
  const input = document.querySelector<HTMLInputElement>('#project-search');
  if (!input) return;
  const cards = [...document.querySelectorAll<HTMLElement>('.archive-grid [data-project]')];
  const group = document.querySelector<HTMLElement>('.filter-group')!;
  group.querySelectorAll('[data-private-filter]').forEach(el => el.remove());
  for (const category of new Set(cards.map(card => card.dataset.category!))) {
    if ([...group.querySelectorAll<HTMLElement>('[data-filter]')].some(b => b.dataset.filter === category)) continue;
    const button = document.createElement('button'); button.type = 'button'; button.dataset.filter = category;
    button.dataset.privateFilter = ''; button.textContent = category; button.setAttribute('aria-pressed', 'false'); group.append(button);
  }
  const filters = [...group.querySelectorAll<HTMLButtonElement>('[data-filter]')];
  const visibilityButtons = [...document.querySelectorAll<HTMLButtonElement>('[data-visibility]')];
  let selected = '全部', visibility = 'all';
  const params = new URLSearchParams(location.search);
  input.value = signedIn ? '' : params.get('q') || '';
  if (!signedIn && filters.some(button => button.dataset.filter === params.get('category'))) selected = params.get('category')!;
  function update() {
    const terms = input!.value.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
    let count = 0;
    for (const card of cards) {
      const match = (selected === '全部' || card.dataset.category === selected) &&
        (visibility === 'all' || (visibility === 'private') === card.hasAttribute('data-private-project')) &&
        terms.every(term => card.dataset.search?.includes(term));
      card.hidden = !match; if (match) count++;
    }
    document.querySelector('#search-status')!.textContent = `显示 ${count} / ${cards.length} 个${signedIn ? '' : '公开'}项目`;
    document.querySelector<HTMLElement>('#empty-state')!.hidden = count !== 0;
    filters.forEach(button => button.setAttribute('aria-pressed', String(button.dataset.filter === selected)));
    visibilityButtons.forEach(button => button.setAttribute('aria-pressed', String(button.dataset.visibility === visibility)));
    const url = new URL(location.href);
    !signedIn && input!.value.trim() ? url.searchParams.set('q', input!.value.trim()) : url.searchParams.delete('q');
    !signedIn && selected !== '全部' ? url.searchParams.set('category', selected) : url.searchParams.delete('category');
    history.replaceState(history.state, '', url);
  }
  input.addEventListener('input', update, { signal });
  filters.forEach(button => button.addEventListener('click', () => { selected = button.dataset.filter!; update(); }, { signal }));
  visibilityButtons.forEach(button => button.addEventListener('click', () => { visibility = button.dataset.visibility!; update(); }, { signal }));
  document.querySelector('#reset-search')?.addEventListener('click', () => { input.value = ''; selected = '全部'; visibility = 'all'; update(); input.focus(); }, { signal });
  update();
}
