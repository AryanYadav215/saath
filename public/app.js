const categories = ['Children & Families', 'Environment', 'Education', 'Community Care'];
const styles = [ ['families', '✿'], ['environment', '❋'], ['education', '▤'], ['community', '♡'] ];
const cards = document.querySelector('#cards');
const dialog = document.querySelector('#dialog');
const content = document.querySelector('#dialog-content');
const filters = document.querySelector('#filters');
const query = document.querySelector('#query');
const signIn = '/signin-with-chatgpt?return_to=';
let data = null;
let category = '';
const view = location.pathname === '/activity' ? 'mine' : 'all';
let toastTimer;
const sampleOffers = new Set();
const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' })[char]);

async function request(path, method = 'GET', body) {
  const result = await fetch(path, {
    method,
    ...(body === undefined ? {} : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
  });
  const payload = await result.json();
  if (!result.ok) throw new Error(payload.error || 'Something went wrong. Please try again.');
  return payload;
}

function announce(message) {
  const toast = document.querySelector('#toast');
  toast.textContent = message;
  toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toast.hidden = true; }, 4200);
}

function renderBoard() {
  document.querySelector('#board-title').textContent = view === 'all' ? 'Community ideas' : 'My activity';
  document.querySelector('#board-description').textContent = view === 'all' ? 'Find something you’d like to help make happen.' : 'Ideas you’ve posted and roles you’ve offered to help with.';
  filters.innerHTML = ['', ...categories].map(name => `<button class="filter" type="button" data-filter="${escape(name)}" aria-pressed="${category === name}">${escape(name || 'All ideas')}</button>`).join('');
  if (!data) return;
  const search = query.value.trim().toLowerCase();
  const visible = data.ideas.filter(idea => (view === 'all' || idea.own || idea.roles.some(role => role.joined || sampleOffers.has(role.id))) &&
    (!category || category === idea.category) && `${idea.title} ${idea.city} ${idea.description}`.toLowerCase().includes(search));
  cards.innerHTML = visible.map(idea => {
    const [style, symbol] = styles[categories.indexOf(idea.category)] ?? styles[0];
    const spots = idea.roles.reduce((sum, role) => sum + role.capacity - role.filled - Number(sampleOffers.has(role.id)), 0);
    const state = idea.attended ? 'Attendance confirmed' : idea.completed ? 'Completed' : spots ? `${spots} open ${spots === 1 ? 'spot' : 'spots'}` : 'All spots filled';
    return `<article class="card">
      <div class="card-band" data-category="${style}"><span class="category">${escape(idea.category)}</span><span class="category-symbol" aria-hidden="true">${symbol}</span></div>
      <div class="card-content"><p class="city">${escape(idea.city)}${idea.sample ? ' · Sample idea' : ''}</p>
        <h3><a href="#idea-${escape(idea.id)}">${escape(idea.title)}</a></h3><p class="summary">${escape(idea.description)}</p>
        <div class="card-bottom"><span class="availability">${state}</span><a class="idea-link" href="#idea-${escape(idea.id)}">View idea</a></div></div></article>`;
  }).join('') || `<p class="empty">${view === 'mine' && !category && !search ? 'Your posted ideas and volunteer offers will appear here.' : 'No ideas match your search.'}</p>`;
}

async function refresh() {
  data = await request('/api/ideas');
  cards.setAttribute('aria-busy', 'false');
  renderBoard();
}

function show(markup) {
  content.innerHTML = markup;
  if (!dialog.open) dialog.showModal();
  const heading = content.querySelector('#dialog-title');
  heading.tabIndex = -1;
  heading.focus();
}

function signInPrompt(returnTo) {
  show(`<h2 class="dialog-title" id="dialog-title">Sign in to take part</h2><p class="dialog-intro">Use your ChatGPT account to post an idea or offer to help.</p><a class="button primary" target="_top" href="${signIn}${encodeURIComponent(returnTo)}">Sign in with ChatGPT</a>`);
}

function showIdea(idea) {
  const roles = idea.roles.map(role => {
    const joined = role.joined || sampleOffers.has(role.id);
    const remaining = role.capacity - role.filled - Number(sampleOffers.has(role.id));
    const action = idea.completed || idea.own ? '' : joined ? `<button class="button secondary small" data-leave="${escape(role.id)}">Withdraw offer</button>` : remaining ? `<button class="button primary small" data-join="${escape(role.id)}">${idea.sample ? 'Try volunteering' : 'Offer to help'}</button>` : '';
    const offers = idea.own && role.offers.length ? `<ul class="offer-list">${role.offers.map(offer => `
      <li><span><strong>${escape(offer.name)}</strong> · ${escape(offer.contact)}</span>${idea.completed ? `
        <button class="button secondary small" data-attendance="${escape(role.id)}/${escape(offer.reference)}" data-confirmed="${offer.attended}">${offer.attended ? 'Undo attendance' : 'Confirm attendance'}</button>` : ''}</li>`).join('')}</ul>` : '';
    return `<div class="role"><span class="role-title">${escape(role.title)}</span><span class="role-meta">${joined ? 'You offered to help · ' : ''}${remaining ? `${remaining} of ${role.capacity} spots open` : 'All spots filled'}</span>${action}${offers}</div>`;
  }).join('');
  show(`<p class="city">${escape(idea.category)} · ${escape(idea.city)}${idea.completed ? ' · Completed' : ''}</p>
    <h2 class="dialog-title" id="dialog-title">${escape(idea.title)}</h2>
    <p class="dialog-intro">${escape(idea.description)}</p><p class="note">${idea.sample ? 'Sample idea. You can try a role here to see how volunteering works.' : `Organized by ${escape(idea.organizer)}`}</p>
    <p class="label">${idea.completed ? 'Volunteer roles' : 'Ways to help'}</p>
    ${idea.own && idea.completed ? '<p class="note">Confirm only the volunteers you saw at the event. Each person earns points once per event.</p>' : ''}
    ${idea.attended ? '<p class="note">Your organizer confirmed your attendance. Your points appear on your profile.</p>' : ''}
    <div class="role-list">${roles}</div>
    <p class="error" role="alert" id="dialog-error" hidden></p>
    ${idea.own && !idea.completed ? '<div class="form-actions"><button class="button secondary" data-complete>Mark idea complete</button></div>' : ''}`);
  content.onclick = async event => {
    const control = event.target.closest('button');
    if (!control) return;
    const roleId = control.dataset.join || control.dataset.leave;
    if (roleId && idea.sample) {
      if (control.dataset.join) sampleOffers.add(roleId);
      else sampleOffers.delete(roleId);
      renderBoard();
      showIdea(idea);
      announce(control.dataset.join ? 'Sample volunteer offer recorded for this visit.' : 'Sample offer withdrawn.');
      return;
    }
    if (control.dataset.join) {
      if (!data.signedIn) return signInPrompt(`/#idea-${idea.id}`);
      return showOffer(idea, idea.roles.find(role => role.id === roleId));
    }
    if (control.dataset.leave) return mutate(control, `/api/roles/${roleId}/offer`, 'DELETE', undefined, idea.id, 'Volunteer offer withdrawn.');
    if (control.dataset.attendance) {
      const confirmed = control.dataset.confirmed === 'true';
      return mutate(control, `/api/ideas/${idea.id}/attendance/${control.dataset.attendance}`, confirmed ? 'DELETE' : 'POST', confirmed ? undefined : {}, idea.id, confirmed ? 'Attendance cleared.' : 'Attendance confirmed.');
    }
    if (control.hasAttribute('data-complete')) showCompletion(idea);
  };
}

function showCompletion(idea) {
  show(`<h2 class="dialog-title" id="dialog-title">Mark this idea complete?</h2><p class="dialog-intro">This closes all volunteer roles for ${escape(idea.title)} and marks the idea complete on the board.</p>
    <p class="error" id="dialog-error" role="alert" hidden></p><div class="form-actions"><button class="button secondary" data-back>Go back</button><button class="button primary" data-confirm>Mark complete</button></div>`);
  content.onclick = event => {
    if (event.target.closest('[data-back]')) showIdea(idea);
    const confirm = event.target.closest('[data-confirm]');
    if (confirm) mutate(confirm, `/api/ideas/${idea.id}/complete`, 'POST', {}, idea.id, 'Idea marked complete.');
  };
}

function showOffer(idea, role) {
  show(`<h2 class="dialog-title" id="dialog-title">Offer to help</h2><p class="dialog-intro">${escape(role.title)} · ${escape(idea.title)}</p>
    <form id="offer-form"><label class="field">Your name<input name="name" maxlength="60" autocomplete="name" required></label>
    <label class="field">Email or phone<input name="contact" maxlength="180" required></label>
    <p class="note">Only the organizer can see your contact details.</p><p class="error" id="dialog-error" role="alert" hidden></p>
    <div class="form-actions"><button type="button" class="button secondary" data-back>Go back</button><button class="button primary" type="submit">Send offer</button></div></form>`);
  content.onclick = event => { if (event.target.closest('[data-back]')) showIdea(idea); };
  document.querySelector('#offer-form').onsubmit = event => {
    event.preventDefault();
    const body = Object.fromEntries(new FormData(event.currentTarget));
    mutate(event.submitter, `/api/roles/${role.id}/offer`, 'POST', body, idea.id, 'Your volunteer offer was sent.');
  };
}

function showPost() {
  if (data && !data.signedIn) return signInPrompt('/#post');
  if (!data) { announce('The community board is still loading. Please try again.'); return; }
  show(`<h2 class="dialog-title" id="dialog-title">Post an idea</h2><p class="dialog-intro">Tell people what you want to do and how they can pitch in.</p>
    <form id="post-form"><label class="field">Idea title<input name="title" placeholder="A day at the mela" maxlength="80" required></label>
    <div class="two"><label class="field">City or neighbourhood<input name="city" maxlength="70" required></label>
    <label class="field">Category<select name="category" required><option value="">Select a category</option>${categories.map(name => `<option>${escape(name)}</option>`).join('')}</select></label></div>
    <label class="field">Organizer name<input name="organizer" maxlength="60" required></label>
    <label class="field">What are you planning?<textarea name="description" maxlength="1500" required></textarea></label>
    <fieldset class="fieldset"><legend>Volunteer roles</legend><div id="post-roles"></div><button class="button secondary small" data-add-role type="button">Add another role</button></fieldset>
    <p class="error" id="dialog-error" role="alert" hidden></p><div class="form-actions"><button class="button primary" type="submit">Post idea</button></div></form>`);
  const rows = document.querySelector('#post-roles');
  const add = content.querySelector('[data-add-role]');
  const updateRoles = () => {
    add.disabled = rows.children.length >= 6;
    for (const button of rows.querySelectorAll('[data-remove-role]')) button.hidden = rows.children.length === 1;
  };
  const addRole = () => {
    rows.insertAdjacentHTML('beforeend', `<div class="post-role"><label class="field">Role<input name="role" maxlength="70" placeholder="Transport coordination" required></label>
      <label class="field">Spots<input type="number" name="capacity" min="1" max="50" value="1" required></label>
      <button class="close" data-remove-role type="button" aria-label="Remove role">×</button></div>`);
    updateRoles();
  };
  addRole();
  content.onclick = event => {
    if (event.target.closest('[data-add-role]')) { addRole(); rows.lastElementChild.querySelector('input').focus(); }
    if (event.target.closest('[data-remove-role]')) { event.target.closest('.post-role').remove(); updateRoles(); add.focus(); }
  };
  document.querySelector('#post-form').onsubmit = event => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const body = Object.fromEntries(['title', 'city', 'category', 'organizer', 'description'].map(key => [key, form.get(key)]));
    body.roles = form.getAll('role').map((title, index) => ({ title, capacity: Number(form.getAll('capacity')[index]) }));
    mutate(event.submitter, '/api/ideas', 'POST', body, null, 'Your idea is on the board.');
  };
}

async function mutate(button, path, method, body, ideaId, message) {
  button.disabled = true;
  const errorBox = content.querySelector('#dialog-error');
  errorBox.hidden = true;
  try {
    const result = await request(path, method, body);
    const target = `#idea-${ideaId || result.id}`;
    history.replaceState(null, '', target);
    announce(message);
    try { await refresh(); openHash(); }
    catch { dialog.close(); announce(`${message} Reload the page to see the update.`); }
  } catch (error) {
    errorBox.textContent = error.message;
    errorBox.hidden = false;
  } finally { button.disabled = false; }
}

function openHash() {
  if (location.hash === '#post') return showPost();
  const idea = data?.ideas.find(item => location.hash === `#idea-${item.id}`);
  if (idea) showIdea(idea);
  else if (dialog.open) dialog.close();
}

document.querySelectorAll('[data-post]').forEach(button => { button.onclick = () => showPost(); });
filters.onclick = event => {
  const filter = event.target.closest('[data-filter]');
  if (!filter) return;
  category = filter.dataset.filter;
  renderBoard();
  [...filters.children].find(button => button.dataset.filter === category)?.focus();
};
query.oninput = renderBoard;
document.querySelector('[data-close]').onclick = () => dialog.close();
dialog.onclick = event => { if (event.target === dialog) dialog.close(); };
dialog.onclose = () => {
  content.onclick = null;
  if (location.hash.startsWith('#idea-') || location.hash === '#post') history.replaceState(null, '', location.pathname + location.search);
};
window.addEventListener('hashchange', openHash);
renderBoard();
refresh().then(openHash).catch(() => {
  cards.setAttribute('aria-busy', 'false');
  cards.innerHTML = '<p class="empty">The board is unavailable right now. <button type="button" class="button secondary small" id="retry">Try again</button></p>';
  document.querySelector('#retry').onclick = () => location.reload();
});
