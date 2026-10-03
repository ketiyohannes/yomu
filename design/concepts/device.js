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

const state = {
  screen: 'library',
  filter: 'Series',
  selected: 'orbital',
  query: '',
  submitted: false,
  pages: { orbital: 7, longway: 1, signal: 16, hollow: 1 },
  saved: new Set(),
  paused: false,
  cancelled: false,
  list: null
};

const esc = value => String(value).replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));
const selected = () => books.find(book => book.id === state.selected);
const page = () => state.pages[state.selected];
const meter = value => `<div class="meter"><i style="width:${value}%"></i></div>`;

function visibleBooks() {
  if (state.screen === 'search') return books.filter(book => book.name.toLowerCase().includes(state.query.toLowerCase()));
  if (state.filter === 'Ungrouped') return [books[3]];
  if (state.list) return state.list === 'After dark' ? books.slice(2) : books.slice(0,3);
  return books;
}

function shelf(items) {
  return `<div class="shelf">${items.map(book => `<button class="book" data-book="${book.id}" aria-pressed="${state.selected === book.id}"><span class="jacket"><img src="assets/${book.id}.svg" alt="${book.name} cover"></span><strong>${book.name}</strong><small>${state.screen === 'search' ? `ISSUE ${book.issue} / ${book.year}` : `${String(book.owned).padStart(2,'0')} ISSUES / ${book.progress ? 'READING' : 'UNREAD'}`}</small></button>`).join('')}</div>`;
}

function library() {
  return `<div class="screen-heading"><h1>${state.list ? esc(state.list) : 'Library'}</h1><div class="filters" aria-label="Library view">${['Series','Lists','Ungrouped'].map(name => `<button data-filter="${name}" aria-pressed="${state.filter === name}">${name}</button>`).join('')}</div></div>
  ${state.filter === 'Series' && !state.list ? `<div class="resume-strip"><img src="assets/orbital.svg" alt="Orbital cover"><div><strong>Orbital / 07</strong><span class="micro">CONTINUE WHERE YOU LEFT OFF</span></div><div class="reading-position"><span class="micro">PAGE ${String(state.pages.orbital).padStart(2,'0')} / 24</span>${meter(state.pages.orbital/24*100)}</div><button class="text-key" data-action="resume">Resume →</button></div>` : ''}
  <div class="shelf-header"><span class="micro">${state.list ? 'PERSONAL READING ORDER' : state.filter === 'Lists' ? 'YOUR READING LISTS' : 'ON YOUR SHELF'}</span><span class="micro">${state.filter === 'Lists' && !state.list ? '02 LISTS' : String(visibleBooks().length).padStart(2,'0')+' TITLES'}</span></div>
  ${state.filter === 'Lists' && !state.list ? ['Quiet science fiction','After dark'].map((name,i) => `<button class="list-row" data-list="${name}"><b>0${i+1}</b><div>${name}<small class="micro">${i ? '02' : '03'} COMICS / PERSONAL LIST</small></div></button>`).join('') : shelf(visibleBooks())}`;
}

function search() {
  const items = visibleBooks();
  return `<div class="screen-heading"><h1>Search</h1><form class="search-form"><input aria-label="Search sample comics" placeholder="Search comics…" value="${esc(state.query)}"><button aria-label="Submit search">${icon('search')}</button></form></div><div class="shelf-header"><span class="micro">${state.submitted ? `RESULTS / ${esc(state.query)}` : 'GETCOMICS / SAMPLE CATALOG'}</span><span class="micro">${items.length} ISSUES</span></div>${items.length ? shelf(items) : '<p class="micro">No matching comics. Try “Orbital” or “Night”.</p>'}`;
}

function downloads() {
  return `<div class="screen-heading"><h1>Transfers</h1><span class="micro">${state.cancelled ? '00' : '01'} ACTIVE / 02 SAVED</span></div><div class="transfer"><img src="assets/orbital.svg" alt="Orbital cover"><div><h2>Orbital / 08</h2><span class="micro">${state.cancelled ? 'CANCELLED' : state.paused ? 'PAUSED / 64%' : 'RECEIVING / 64%'}</span>${meter(state.cancelled ? 0 : 64)}<span class="micro">${state.cancelled ? 'YOUR SAVED COMICS ARE UNCHANGED' : '82 / 128 MB · CBZ'}</span></div><div class="transfer-buttons">${state.cancelled ? '<button class="text-key" data-action="retry">Retry</button>' : `<button class="text-key" data-action="pause">${state.paused ? 'Resume' : 'Pause'}</button><button class="text-key" data-action="cancel">Cancel</button>`}</div></div>${[books[1],books[3]].map(book => `<div class="transfer"><img src="assets/${book.id}.svg" alt="${book.name} cover"><div><h2>${book.name} / ${book.issue}</h2><span class="micro">SAVED / READY TO READ</span></div><button class="text-key" data-open="${book.id}">Read →</button></div>`).join('')}<p class="micro">SAMPLE TRANSFERS / NO FILES ARE DOWNLOADED IN THIS STUDY.</p>`;
}

function reader() {
  return '<img class="reader-page" src="assets/page.svg" alt="Sample page: an astronaut beneath an orbital station">';
}

function footer() {
  const book = selected();
  const label = `<div class="selection-label"><span class="selection-index">${String(books.indexOf(book)+1).padStart(2,'0')}</span><div><strong>${book.name} / ${book.issue}</strong><small>${state.screen === 'reader' ? 'YOUR PLACE IS KEPT' : book.year+' / SELECTED'}</small></div></div>`;
  if (state.screen === 'reader') return `${label}<div class="page-control"><span class="micro" id="page-label">${String(page()).padStart(2,'0')} / 24</span><div class="scrubber">${meter(page()/24*100)}<input type="range" min="1" max="24" value="${page()}" aria-label="Jump to page"></div></div>`;
  return `${label}<span class="selection-hint">${state.saved.has(book.id) ? 'BOOKMARKED / ' : ''}PRESS THE ORANGE KEY TO READ →</span>`;
}

function render() {
  document.body.classList.toggle('reading', state.screen === 'reader');
  document.querySelector('#mode-label').textContent = ({library:'LOCAL LIBRARY',search:'SOURCE / GETCOMICS',downloads:'TRANSFER STATUS',reader:'NOW READING / '+selected().name.toUpperCase()})[state.screen];
  document.querySelector('#display-info').textContent = state.screen === 'reader' ? 'SINGLE PAGE / FIT TO DISPLAY' : '19 COMICS / ON DEVICE';
  document.querySelector('#screen').innerHTML = ({library,search,downloads,reader})[state.screen]();
  document.querySelector('#display-footer').innerHTML = footer();
  document.querySelector('#rocker-label').textContent = state.screen === 'reader' ? 'PAGE' : 'SELECT';
  document.querySelector('#mode-keys').innerHTML = ['library','search','downloads'].map(name => `<button data-screen="${name}" ${state.screen === name ? 'aria-current="page"' : ''}>${icon(name)}${name === 'downloads' ? 'Transfers' : name[0].toUpperCase()+name.slice(1)}</button>`).join('');
  const key = document.querySelector('.read-key');
  key.innerHTML = state.screen === 'reader' ? `<span>${state.saved.has(state.selected) ? '◆' : '◇'}</span>MARK` : '<span>▶</span>READ';
  key.setAttribute('aria-label',state.screen === 'reader' ? 'Toggle bookmark' : 'Read selected comic');
  document.querySelector('#theme-key').setAttribute('aria-pressed',String(document.body.classList.contains('dark')));
}

function move(direction) {
  if (state.screen === 'reader') state.pages[state.selected] = Math.max(1,Math.min(24,page()+direction));
  else {
    const items = visibleBooks();
    if (!items.length) return;
    const index = items.findIndex(book => book.id === state.selected);
    state.selected = items[(Math.max(0,index)+direction+items.length)%items.length].id;
  }
  render();
  document.querySelector('.book[aria-pressed=true]')?.scrollIntoView({block:'nearest'});
}

let toastTimer;
function toast(message) {
  const element = document.querySelector('#toast');
  element.textContent = message;
  element.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => element.hidden = true, 2200);
}

function readOrMark() {
  if (state.screen === 'reader') {
    if (state.saved.has(state.selected)) state.saved.delete(state.selected);
    else state.saved.add(state.selected);
    toast(state.saved.has(state.selected) ? 'Reading place bookmarked.' : 'Bookmark removed.');
  } else state.screen = 'reader';
  render();
}

document.addEventListener('click', event => {
  const button = event.target.closest('button');
  if (!button) return;
  const action = button.dataset.action;
  if (button.dataset.screen) { state.screen = button.dataset.screen; state.list = null; }
  if (button.dataset.book) state.selected = button.dataset.book;
  if (button.dataset.open) { state.selected = button.dataset.open; state.screen = 'reader'; }
  if (button.dataset.filter) {
    state.filter = button.dataset.filter;
    state.list = null;
    state.selected = visibleBooks()[0]?.id || state.selected;
  }
  if (button.dataset.list) { state.list = button.dataset.list; state.selected = visibleBooks()[0].id; }
  if (action === 'theme') document.body.classList.toggle('dark');
  if (action === 'previous' || action === 'next') { move(action === 'next' ? 1 : -1); return; }
  if (action === 'read') { readOrMark(); return; }
  if (action === 'resume') { state.selected = 'orbital'; state.screen = 'reader'; }
  if (action === 'back') { state.screen = 'library'; state.list = null; }
  if (action === 'pause') state.paused = !state.paused;
  if (action === 'cancel') state.cancelled = true;
  if (action === 'retry') { state.cancelled = false; state.paused = false; }
  render();
});

document.addEventListener('dblclick', event => {
  const book = event.target.closest('[data-book]');
  if (book) { state.selected = book.dataset.book; state.screen = 'reader'; render(); }
});

document.addEventListener('submit', event => {
  if (!event.target.matches('.search-form')) return;
  event.preventDefault();
  state.query = event.target.querySelector('input').value.trim();
  state.submitted = true;
  state.selected = visibleBooks()[0]?.id || state.selected;
  render();
});

document.addEventListener('input', event => {
  if (!event.target.matches('.scrubber input')) return;
  state.pages[state.selected] = Number(event.target.value);
  document.querySelector('#page-label').textContent = String(page()).padStart(2,'0')+' / 24';
  document.querySelector('.scrubber i').style.width = page()/24*100+'%';
});

document.addEventListener('keydown', event => {
  if (event.target.matches('input,textarea,select') || event.ctrlKey || event.metaKey || event.altKey) return;
  if (['ArrowRight','ArrowDown','ArrowLeft','ArrowUp'].includes(event.key)) {
    event.preventDefault();
    move(['ArrowRight','ArrowDown'].includes(event.key) ? 1 : -1);
  }
  if (event.key === 'Enter' && !event.target.closest('button,a')) { event.preventDefault(); readOrMark(); }
  if (event.key === 'Escape') { state.screen = 'library'; state.list = null; render(); }
});

render();
