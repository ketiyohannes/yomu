const icons = {
  library: '<path d="M4 4h6v16H4zM14 4l5-1 3 16-5 1z"/>',
  search: '<circle cx="10" cy="10" r="6"/><path d="m15 15 6 6"/>',
  downloads: '<path d="M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5"/>',
  play: '<path d="m8 5 11 7-11 7z"/>',
  plus: '<path d="M12 4v16M4 12h16"/>',
  theme: '<circle cx="12" cy="12" r="6"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3"/>',
  bookmark: '<path d="M6 3h12v18l-6-4-6 4z"/>',
  back: '<path d="m14 5-7 7 7 7"/>',
  sidebar: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6m0-10v1"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  rows: '<path d="M3 5h18M3 12h18M3 19h18"/>',
  next: '<path d="m10 5 7 7-7 7"/>'
};

const icon = name => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name]}</svg>`;
const books = [
  { id:'orbital', name:'Orbital', issue:'07', year:'2026', owned:8, progress:29, description:'Somewhere beyond the last relay, a signal is still coming through. A quiet story about distance, discovery, and finding a way home.' },
  { id:'longway', name:'The Long Way', issue:'02', year:'2025', owned:4, progress:0, description:'A road without an end. Two travelers follow a forgotten map through a landscape that seems to remember them.' },
  { id:'signal', name:'Night Signal', issue:'01', year:'2026', owned:6, progress:64, description:'At midnight, a strange transmission interrupts the silence. Following its source means leaving the familiar behind.' },
  { id:'hollow', name:'Hollow Earth', issue:'01', year:'2024', owned:1, progress:0, description:'Under the surface, another world waits. An expedition into the unknown, told through fragments of a field journal.' }
];

const state = { screen:'library', filter:'Series', selected:'orbital', query:'', submitted:false, page:7, paused:false, cancelled:false, saved:new Set(), list:null, details:false, rows:false, customLists:[] };
const esc = value => String(value).replace(/[&<>"']/g, character => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[character]));
const meter = percent => `<div class="meter"><i style="width:${percent}%"></i></div>`;
const selected = () => books.find(book => book.id === state.selected);

function cards(items) {
  return `<div class="catalog ${state.rows ? 'rows' : ''}" aria-label="Comics">${items.map(book => `<button class="book" data-book="${book.id}" aria-pressed="${state.selected === book.id}"><span class="cover"><img src="assets/${book.id}.svg" alt="${book.name} cover">${book.progress ? `<span class="cover-progress">${book.progress}% read</span>` : ''}</span><span class="book-text"><strong>${book.name}</strong><small>${state.screen === 'search' ? `Issue #${book.issue} · ${book.year}` : `${book.owned} issues · ${book.progress ? 'Reading' : 'Unread'}`}</small></span><span class="row-year">${book.year}</span><span class="row-type">${book.id === 'hollow' ? 'PDF' : 'CBZ'}</span></button>`).join('')}</div>`;
}

function library() {
  const listBooks = state.list === 'After dark' ? books.slice(2) : state.customLists.includes(state.list) ? [] : books.slice(0,3);
  return `<div class="page-heading"><div><h1>${state.list ? esc(state.list) : 'Library'}</h1><p class="subheading">${state.list ? 'Your own reading order' : '19 comics, all yours.'}</p></div><button class="secondary" data-action="import">${icon('plus')}Import comics</button></div>
  ${state.list ? '' : `<div class="resume"><img src="assets/orbital.svg" alt="Orbital cover"><div><span class="resume-label">Continue reading</span><h2>Orbital <span>#07</span></h2><p>Page 7 of 24 · Opened today</p></div><div class="resume-progress">${meter(29)}<span>29% read</span></div><button class="primary" data-action="resume">${icon('play')}Resume</button></div><div class="filters" aria-label="Library view">${['Series','Lists','Ungrouped'].map(filter => `<button data-filter="${filter}" aria-pressed="${state.filter === filter}">${filter}<span>${filter === 'Series' ? 4 : filter === 'Lists' ? 2+state.customLists.length : 1}</span></button>`).join('')}</div>`}
  <div class="section-heading"><h2>${state.list ? 'Reading order' : state.filter === 'Series' ? 'All series' : state.filter}</h2><div class="view-tools"><span class="sort-label">Recently added</span><button class="icon-button ${!state.rows ? 'active' : ''}" data-view="grid" aria-label="Cover grid" aria-pressed="${!state.rows}">${icon('grid')}</button><button class="icon-button ${state.rows ? 'active' : ''}" data-view="rows" aria-label="List view" aria-pressed="${state.rows}">${icon('rows')}</button></div></div>
  ${state.list ? listBooks.length ? cards(listBooks) : '<div class="empty-state"><h2>Your list is ready</h2><p>Find a comic in Search to start your reading list.</p><button class="secondary" data-screen="search">Search comics</button></div>' : state.filter === 'Lists' ? ['Quiet science fiction','After dark',...state.customLists].map((name,index) => `<button class="list-row" data-list="${esc(name)}">${icon('library')}<div><strong>${esc(name)}</strong><small>${index === 0 ? 3 : index === 1 ? 2 : 0} comics</small></div></button>`).join('') : cards(state.filter === 'Ungrouped' ? [books[3]] : books)}`;
}

function search() {
  const results = books.filter(book => book.name.toLowerCase().includes(state.query.toLowerCase()));
  return `<div class="page-heading"><div><h1>${state.submitted ? 'Search results' : 'Search'}</h1></div><span class="tiny">${results.length} ISSUES</span></div><p class="tiny" style="margin:0 0 28px">${state.submitted ? `RESULTS FOR “${esc(state.query)}”` : 'GETCOMICS · SAMPLE CATALOG'}</p>${results.length ? cards(results) : '<div class="notice">No matching comics. Try “Orbital” or “Night”.</div>'}<div class="notice">Select an issue to inspect its details, save it to a list, or start reading.</div>`;
}

function downloads() {
  return `<div class="page-heading"><div><h1>Downloads</h1></div><span class="tiny">${state.cancelled ? '0' : '1'} ACTIVE · 2 SAVED</span></div><div class="transfer"><img src="assets/orbital.svg" alt="Orbital cover"><div><h2>Orbital / 08</h2><span class="tiny">${state.cancelled ? 'CANCELLED' : state.paused ? 'PAUSED · 64%' : 'DOWNLOADING · CBZ · 64%'}</span>${meter(state.cancelled ? 0 : 64)}<span class="tiny">${state.cancelled ? 'Ready to try again.' : '82 / 128 MB · '+(state.paused ? 'Ready when you are.' : 'about 40 seconds left')}</span></div><div class="transfer-actions">${state.cancelled ? '<button class="secondary" data-action="retry">Retry</button>' : `<button class="secondary" data-action="pause">${state.paused ? 'Resume' : 'Pause'}</button><button class="secondary" data-action="cancel">Cancel</button>`}</div></div>${[books[1],books[3]].map(book => `<div class="transfer"><img src="assets/${book.id}.svg" alt="${book.name} cover"><div><h2>${book.name} / ${book.issue}</h2><span class="tiny">SAVED · READY TO READ</span></div><button class="secondary" data-book="${book.id}">View comic</button></div>`).join('')}<div class="notice">Files stay saved, even when a format cannot be opened in the reader. This concept simulates transfer states.</div>`;
}

function reader() {
  return `<div class="reader-page"><img src="assets/page.svg" alt="Sample comic page with an astronaut beneath an orbital station"></div><div class="reader-controls"><div class="reader-meta"><button class="round" data-action="prev" aria-label="Previous page">${icon('back')}</button><span class="tiny" id="page-label">PAGE ${String(state.page).padStart(2,'0')} / 24</span><span class="tiny">SINGLE PAGE · FIT TO SCREEN</span><button class="round" data-action="next" aria-label="Next page">${icon('next')}</button></div><div class="scrubber">${meter(state.page/24*100)}<input type="range" min="1" max="24" value="${state.page}" aria-label="Jump to page"></div></div>`;
}

function inspector() {
  const book = selected();
  return `<div class="inspector-top"><strong>Details</strong><button class="icon-button" data-action="details" aria-label="Close details">×</button></div><img class="inspector-cover" src="assets/${book.id}.svg" alt="${book.name} cover"><h2>${book.name}</h2><p class="subtitle">Issue ${book.issue} · ${book.year}</p><p class="description">${book.description}</p><dl><div><dt>Format</dt><dd>${book.id === 'hollow' ? 'PDF' : 'CBZ'}</dd></div><div><dt>Length</dt><dd>24 pages</dd></div><div><dt>On device</dt><dd>128 MB</dd></div><div><dt>Reading position</dt><dd>${book.progress ? 'In progress' : 'Unread'}</dd></div></dl><button class="primary" data-action="read">${icon('play')}Read issue</button><button class="secondary" data-action="save">${state.saved.has(book.id) ? 'Saved to list ✓' : '+ Add to reading list'}</button>`;
}

function render() {
  document.querySelector('#sidebar-lists').innerHTML = `<p class="section-label">Lists <button data-action="new-list" aria-label="New list">+</button></p>${['Quiet science fiction','After dark',...state.customLists].map(name => `<button data-list="${esc(name)}"><span class="list-dot"></span>${esc(name)}</button>`).join('')}`;
  document.body.classList.toggle('reading', state.screen === 'reader');
  document.body.classList.toggle('has-details', state.details && state.screen !== 'reader');
  document.querySelector('#navigation').innerHTML = ['library','search','downloads'].map(name => `<button data-screen="${name}" ${state.screen === name ? 'aria-current="page"' : ''}>${icon(name)}<span class="nav-label">${name[0].toUpperCase()+name.slice(1)}</span><small>${name === 'library' ? '19' : name === 'downloads' && !state.cancelled ? '1' : ''}</small></button>`).join('');
  document.querySelector('#theme-button').innerHTML = `${icon('theme')}${document.body.classList.contains('dark') ? 'Light appearance' : 'Dark appearance'}`;
  document.querySelector('#toolbar').innerHTML = `<div class="toolbar-title"><button class="icon-button sidebar-reveal" data-action="sidebar" aria-label="Show sidebar">${icon('sidebar')}</button>${state.screen === 'reader' ? `<button class="icon-button" data-screen="library" aria-label="Back to library">${icon('back')}</button><strong>${selected().name} <span>#${selected().issue}</span></strong>` : `<strong>${state.list ? esc(state.list) : state.screen[0].toUpperCase()+state.screen.slice(1)}</strong>`}</div><div class="tools">${state.screen === 'reader' ? `<button class="icon-button" data-action="save" aria-label="Bookmark comic">${icon('bookmark')}</button>` : `<form class="search-box"><input aria-label="Search comics" placeholder="Search comics" value="${esc(state.query)}"><button aria-label="Run search">${icon('search')}</button></form><button class="icon-button ${state.details ? 'active' : ''}" data-action="details" aria-label="Toggle details" title="Details (Space)">${icon('info')}</button>`}</div>`;
  document.querySelector('#content').innerHTML = ({library,search,downloads,reader}[state.screen])();
  const pane = document.querySelector('#inspector');
  pane.hidden = !state.details || state.screen === 'reader';
  pane.innerHTML = inspector();
  document.querySelector('#selection-status').textContent = state.screen === 'reader' ? 'Progress saved locally' : selected().name+' selected';
  document.querySelector('.sidebar-transfer small').textContent = state.cancelled ? 'Cancelled' : state.paused ? 'Paused · 64%' : 'Downloading · 64%';
  document.querySelector('.sidebar-foot .meter i').style.width = state.cancelled ? '0%' : '64%';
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
  if(button.dataset.view) state.rows = button.dataset.view === 'rows';
  if(button.dataset.open) { state.selected = button.dataset.open; state.screen = 'reader'; }
  if(action === 'sidebar') document.body.classList.toggle('sidebar-hidden');
  if(action === 'details') state.details = !state.details;
  if(action === 'commands') { openCommands(); return; }
  if(action === 'close-list') { document.querySelector('#list-dialog').close(); return; }
  if(action === 'new-list') { document.querySelector('#list-dialog').showModal(); document.querySelector('#list-name').focus(); return; }
  if(action === 'about') { toast('Yomu desktop study · sample content and simulated transfers.'); return; }
  document.querySelector('#context-menu').hidden = true;
  if (button.dataset.screen) { state.screen = button.dataset.screen; state.list = null; }
  if (button.dataset.book) {
    state.selected = button.dataset.book;
    document.querySelectorAll('[data-book]').forEach(card => card.setAttribute('aria-pressed', String(card.dataset.book === state.selected)));
    document.querySelector('#inspector').innerHTML = inspector();
    document.querySelector('#selection-status').textContent = selected().name+' selected';
    return;
  }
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
  if (action === 'import') {
    toast(action === 'import' ? 'Concept: import files from your computer.' : 'Concept: create a named list and arrange its reading order.');
    return;
  }
  render();

});

document.addEventListener('submit', event => {
  if (event.target.matches('#create-list-form')) {
    event.preventDefault();
    const name = document.querySelector('#list-name').value.trim();
    if(!name) return;
    if(!state.customLists.includes(name)) state.customLists.push(name);
    state.list=name;state.screen='library';
    document.querySelector('#list-dialog').close();event.target.reset();render();return;
  }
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
function commandResults(query = '') {
  const matches = books.filter(book => book.name.toLowerCase().includes(query.toLowerCase()));
  document.querySelector('#command-results').innerHTML = `<p>Comics</p>${matches.map(book => `<button data-command-book="${book.id}"><img src="assets/${book.id}.svg" alt=""><span>${book.name}<small>Issue #${book.issue}</small></span><kbd>↵</kbd></button>`).join('')}${!matches.length ? '<p>No matching comics</p>' : ''}<p>Actions</p><button data-command-action="theme">${icon('theme')}Switch appearance</button><button data-command-action="downloads">${icon('downloads')}Open downloads</button>`;
}
function openCommands() {
  document.querySelector('#command-dialog').showModal();
  const input = document.querySelector('#command-input');
  input.value = '';
  commandResults();
  input.focus();
}
document.querySelector('#command-input').addEventListener('input', event => commandResults(event.target.value));
document.querySelector('#command-results').addEventListener('click', event => {
  const button = event.target.closest('button');
  if(!button) return;
  if(button.dataset.commandBook) { state.selected=button.dataset.commandBook;state.screen='reader'; }
  if(button.dataset.commandAction==='theme') document.body.classList.toggle('dark');
  if(button.dataset.commandAction==='downloads') state.screen='downloads';
  document.querySelector('#command-dialog').close();render();
});
document.addEventListener('dblclick', event => {
  const book=event.target.closest('[data-book]');
  if(book) { state.selected=book.dataset.book;state.screen='reader';render(); }
});
document.addEventListener('contextmenu', event => {
  const book=event.target.closest('[data-book]');
  if(!book) return;
  event.preventDefault();state.selected=book.dataset.book;render();
  const menu=document.querySelector('#context-menu');
  menu.hidden=false;menu.style.left=Math.min(event.clientX,innerWidth-240)+'px';menu.style.top=Math.min(event.clientY,innerHeight-150)+'px';
});
document.addEventListener('pointerdown', event => {
  if(!event.target.closest('#context-menu')) document.querySelector('#context-menu').hidden=true;
});
document.addEventListener('keydown', event => {
  if((event.metaKey||event.ctrlKey)&&event.key.toLowerCase()==='k') { event.preventDefault();openCommands();return; }
  if((event.metaKey||event.ctrlKey)&&event.key.toLowerCase()==='b') { event.preventDefault();document.body.classList.toggle('sidebar-hidden');return; }
  const dialog=document.querySelector('#command-dialog');
  if(dialog.open && ['ArrowDown','ArrowUp','Enter'].includes(event.key)) {
    const buttons=[...dialog.querySelectorAll('#command-results button')];
    const index=buttons.indexOf(document.activeElement);
    if(event.key==='Enter'&&event.target.id==='command-input') { event.preventDefault();buttons[0]?.click(); }
    else if(event.key!=='Enter') { event.preventDefault();buttons[(index+(event.key==='ArrowDown'?1:-1)+buttons.length)%buttons.length]?.focus(); }
    return;
  }
  if(event.key==='Escape') {
    document.querySelector('#context-menu').hidden=true;
    if(document.querySelector('dialog[open]')) return;
    if(state.screen==='reader') { state.screen='library';render(); }
    else if(state.details) { state.details=false;render(); }
    return;
  }
  if(event.target.matches('input,textarea,select')||document.querySelector('dialog[open]')||event.metaKey||event.ctrlKey||event.altKey) return;
  if(event.key===' '&&state.screen!=='reader'&&!event.target.closest('button')) {event.preventDefault();state.details=!state.details;render();}
  if(event.key==='Enter'&&!event.target.closest('button,a')) {state.screen='reader';render();}
  if(['ArrowLeft','ArrowRight'].includes(event.key)) {
    event.preventDefault();const delta=event.key==='ArrowRight'?1:-1;
    if(state.screen==='reader') state.page=Math.max(1,Math.min(24,state.page+delta));
    else {const visible=[...document.querySelectorAll('[data-book]')].map(b=>b.dataset.book);const index=visible.indexOf(state.selected);if(visible.length)state.selected=visible[(index+delta+visible.length)%visible.length];}
    render();
  }
});
