const icons = {
  library: '<path d="M4 4h6v16H4zM14 4l5-1 3 16-5 1z"/>',
  search: '<circle cx="10" cy="10" r="6"/><path d="m15 15 6 6"/>',
  downloads: '<path d="M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5"/>',
  play: '<path d="m8 5 11 7-11 7z"/>',
  plus: '<path d="M12 4v16M4 12h16"/>',
  theme: '<circle cx="12" cy="12" r="6"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3"/>',
  bookmark: '<path d="M6 3h12v18l-6-4-6 4z"/>',
  back: '<path d="m14 5-7 7 7 7"/>',
  next: '<path d="m10 5 7 7-7 7"/>'
};

const icon = name => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name]}</svg>`;
const books = [
  { id:'orbital', name:'Orbital', issue:'07', year:'2026', owned:8, progress:29, description:'Somewhere beyond the last relay, a signal is still coming through. A quiet story about distance, discovery, and finding a way home.' },
  { id:'longway', name:'The Long Way', issue:'02', year:'2025', owned:4, progress:0, description:'A road without an end. Two travelers follow a forgotten map through a landscape that seems to remember them.' },
  { id:'signal', name:'Night Signal', issue:'01', year:'2026', owned:6, progress:64, description:'At midnight, a strange transmission interrupts the silence. Following its source means leaving the familiar behind.' },
  { id:'hollow', name:'Hollow Earth', issue:'01', year:'2024', owned:1, progress:0, description:'Under the surface, another world waits. An expedition into the unknown, told through fragments of a field journal.' }
];

const state = { screen:'library', filter:'Series', selected:'orbital', query:'', submitted:false, page:7, paused:false, cancelled:false, saved:new Set(), list:null };
const esc = value => String(value).replace(/[&<>"']/g, character => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[character]));
const meter = percent => `<div class="meter"><i style="width:${percent}%"></i></div>`;
const selected = () => books.find(book => book.id === state.selected);

function cards(items) {
  return `<div class="catalog">${items.map(book => `<button class="book" data-book="${book.id}" aria-pressed="${state.selected === book.id}"><img src="assets/${book.id}.svg" alt="${book.name} concept cover"><strong>${book.name}</strong><small>${state.screen === 'search' ? `ISSUE ${book.issue} · ${book.year}` : `${String(book.owned).padStart(2,'0')} ISSUES · ${book.progress ? 'IN PROGRESS' : 'UNREAD'}`}</small>${meter(book.progress)}</button>`).join('')}</div>`;
}

function library() {
  const listBooks = state.list === 'After dark' ? books.slice(2) : books.slice(0,3);
  return `<div class="page-heading"><div><p class="eyebrow">PERSONAL COLLECTION / 01</p><h1>${state.list ? esc(state.list) : 'Your library'}</h1></div><span class="tiny">${state.list ? listBooks.length : '19'} COMICS</span></div>
  ${state.list ? '' : `<div class="resume"><img src="assets/orbital.svg" alt="Orbital cover"><div><p class="eyebrow">CONTINUE READING</p><h2>Orbital / 07</h2><p>Your place is kept. 17 pages to go.</p><button class="primary" data-action="resume">${icon('play')}Resume reading</button></div><div class="resume-stats"><strong>07<span style="font-size:12px"> / 24</span></strong><p>READING POSITION</p>${meter(29)}</div></div><div class="filters" aria-label="Library view">${['Series','Lists','Ungrouped'].map(filter => `<button data-filter="${filter}" aria-pressed="${state.filter === filter}">${filter}</button>`).join('')}</div>`}
  <div class="section-heading"><h2>${state.list ? 'Reading order' : state.filter === 'Series' ? 'On your shelves' : state.filter}</h2><span class="tiny">${state.list ? 'PERSONAL LIST' : 'RECENTLY ADDED ↓'}</span></div>
  ${state.list ? cards(listBooks) : state.filter === 'Lists' ? ['Quiet science fiction','After dark'].map((name,index) => `<button class="list-row" data-list="${name}"><span>0${index+1}</span><div><strong>${name}</strong><small>${index ? 2 : 3} comics · Your own reading order</small></div></button>`).join('') : cards(state.filter === 'Ungrouped' ? [books[3]] : books)}`;
}

function search() {
  const results = books.filter(book => book.name.toLowerCase().includes(state.query.toLowerCase()));
  return `<div class="page-heading"><div><p class="eyebrow">BEYOND YOUR LIBRARY / 02</p><h1>${state.submitted ? 'Search results' : 'Discover your next read'}</h1></div><span class="tiny">${results.length} ISSUES</span></div><p class="tiny" style="margin:0 0 28px">${state.submitted ? `RESULTS FOR “${esc(state.query)}”` : 'GETCOMICS · SAMPLE CATALOG'}</p>${results.length ? cards(results) : '<div class="notice">No matching comics. Try “Orbital” or “Night”.</div>'}<div class="notice">Select an issue to inspect its details, save it to a list, or start reading.</div>`;
}

function downloads() {
  return `<div class="page-heading"><div><p class="eyebrow">OFFLINE COLLECTION / 03</p><h1>Downloads</h1></div><span class="tiny">${state.cancelled ? '0' : '1'} ACTIVE · 2 SAVED</span></div><div class="transfer"><img src="assets/orbital.svg" alt="Orbital cover"><div><h2>Orbital / 08</h2><span class="tiny">${state.cancelled ? 'CANCELLED' : state.paused ? 'PAUSED · 64%' : 'DOWNLOADING · CBZ · 64%'}</span>${meter(state.cancelled ? 0 : 64)}<span class="tiny">${state.cancelled ? 'Ready to try again.' : '82 / 128 MB · '+(state.paused ? 'Ready when you are.' : 'about 40 seconds left')}</span></div><div class="transfer-actions">${state.cancelled ? '<button class="secondary" data-action="retry">Retry</button>' : `<button class="secondary" data-action="pause">${state.paused ? 'Resume' : 'Pause'}</button><button class="secondary" data-action="cancel">Cancel</button>`}</div></div>${[books[1],books[3]].map(book => `<div class="transfer"><img src="assets/${book.id}.svg" alt="${book.name} cover"><div><h2>${book.name} / ${book.issue}</h2><span class="tiny">SAVED · READY TO READ</span></div><button class="secondary" data-book="${book.id}">View comic</button></div>`).join('')}<div class="notice">Files stay saved, even when a format cannot be opened in the reader. This concept simulates transfer states.</div>`;
}

function reader() {
  return `<div class="reader-page"><img src="assets/page.svg" alt="Sample comic page with an astronaut beneath an orbital station"></div><div class="reader-controls"><div class="reader-meta"><button class="round" data-action="prev" aria-label="Previous page">${icon('back')}</button><span class="tiny" id="page-label">PAGE ${String(state.page).padStart(2,'0')} / 24</span><span class="tiny">SINGLE PAGE · FIT TO SCREEN</span><button class="round" data-action="next" aria-label="Next page">${icon('next')}</button></div><div class="scrubber">${meter(state.page/24*100)}<input type="range" min="1" max="24" value="${state.page}" aria-label="Jump to page"></div></div>`;
}

function inspector() {
  const book = selected();
  return `<div class="inspector-top"><p class="eyebrow">ISSUE DETAILS</p><span class="tiny">${book.year}</span></div><img class="inspector-cover" src="assets/${book.id}.svg" alt="${book.name} cover"><p class="eyebrow">IN YOUR COLLECTION</p><h2>${book.name}</h2><p class="subtitle">Issue ${book.issue} · ${book.year}</p><p class="description">${book.description}</p><dl><div><dt>Format</dt><dd>${book.id === 'hollow' ? 'PDF' : 'CBZ'}</dd></div><div><dt>Length</dt><dd>24 pages</dd></div><div><dt>On device</dt><dd>128 MB</dd></div><div><dt>Reading position</dt><dd>${book.progress ? 'In progress' : 'Unread'}</dd></div></dl><button class="primary" data-action="read">${icon('play')}Read issue</button><button class="secondary" data-action="save">${state.saved.has(book.id) ? 'Saved to list ✓' : '+ Add to reading list'}</button><p class="footnote">FICTIONAL COMIC / DESIGN STUDY<br>Your files. Your reading order.</p>`;
}

function render() {
  document.body.classList.toggle('reading', state.screen === 'reader');
  document.querySelector('#navigation').innerHTML = ['library','search','downloads'].map(name => `<button data-screen="${name}" ${state.screen === name ? 'aria-current="page"' : ''}>${icon(name)}<span class="nav-label">${name[0].toUpperCase()+name.slice(1)}</span><small>${name === 'library' ? '19' : name === 'downloads' ? '01' : ''}</small></button>`).join('');
  document.querySelector('#theme-button').innerHTML = `${icon('theme')}${document.body.classList.contains('dark') ? 'Switch to light' : 'Switch to dark'}`;
  document.querySelector('#toolbar').innerHTML = `<div class="breadcrumb"><span>Your workspace &nbsp; / &nbsp;</span>${state.screen === 'reader' ? selected().name+' / '+selected().issue : state.screen[0].toUpperCase()+state.screen.slice(1)}</div><div class="tools">${state.screen === 'reader' ? '<button class="secondary" data-screen="library">Back to library</button>' : `<form class="search-box"><input aria-label="Search sample catalog" placeholder="Search comics…" value="${esc(state.query)}"><button aria-label="Run search">${icon('search')}</button></form>`}<button class="round" data-action="import" aria-label="Import a comic">${icon('plus')}</button><button class="round" data-action="theme" aria-label="Switch theme">${icon('theme')}</button></div>`;
  document.querySelector('#content').innerHTML = ({library,search,downloads,reader}[state.screen])();
  document.querySelector('#inspector').innerHTML = inspector();
}

let toastTimer;
function toast(message) {
  const element = document.querySelector('#toast');
  element.textContent = message;
  element.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => element.hidden = true, 2600);
}

document.addEventListener('click', event => {
  const button = event.target.closest('button');
  if (!button) return;
  const action = button.dataset.action;
  if (button.dataset.screen) { state.screen = button.dataset.screen; state.list = null; }
  if (button.dataset.book) state.selected = button.dataset.book;
  if (button.dataset.filter) state.filter = button.dataset.filter;
  if (button.dataset.list) { state.list = button.dataset.list; state.screen = 'library'; }
  if (action === 'theme') document.body.classList.toggle('dark');
  if (action === 'resume') { state.selected = 'orbital'; state.screen = 'reader'; }
  if (action === 'read') state.screen = 'reader';
  if (action === 'prev') state.page = Math.max(1,state.page-1);
  if (action === 'next') state.page = Math.min(24,state.page+1);
  if (action === 'pause') state.paused = !state.paused;
  if (action === 'cancel') state.cancelled = true;
  if (action === 'retry') { state.cancelled = false; state.paused = false; }
  if (action === 'save') {
    if (state.saved.has(state.selected)) state.saved.delete(state.selected);
    else state.saved.add(state.selected);
    toast(state.saved.has(state.selected) ? 'Saved to your sample reading list.' : 'Removed from your sample list.');
  }
  if (action === 'import' || action === 'new-list') {
    toast(action === 'import' ? 'Concept: import files from your computer.' : 'Concept: create a named list and arrange its reading order.');
    return;
  }
  render();
  if (button.dataset.book && matchMedia('(max-width:850px)').matches) {
    toast(selected().name+' selected. Reader available through Continue reading.');
  }
});

document.addEventListener('submit', event => {
  if (!event.target.matches('.search-box')) return;
  event.preventDefault();
  state.query = event.target.querySelector('input').value.trim();
  state.submitted = true;
  state.screen = 'search';
  render();
});

document.addEventListener('input', event => {
  if (!event.target.matches('.scrubber input')) return;
  state.page = Number(event.target.value);
  document.querySelector('#page-label').textContent = `PAGE ${String(state.page).padStart(2,'0')} / 24`;
  document.querySelector('.scrubber .meter i').style.width = state.page/24*100+'%';
});

render();
