import { request } from './api.js';
import { control, mediaElement, post } from './community-ui.js';

const status = document.querySelector('#admin-status');
const reportList = document.querySelector('#reports');
const enquiryList = document.querySelector('#enquiries');
const feedList = document.querySelector('#feed-reviews');

function element(tag, text, className) {
  const node = document.createElement(tag);
  node.textContent = text;
  if (className) node.className = className;
  return node;
}

function reportItem(report) {
  const row = element('li', '');
  row.append(element('h3', report.title), element('p', `${report.reason} · ${report.status}${report.hidden ? ' · Hidden' : ''}`, 'note'));
  if (report.details) row.append(element('p', report.details));
  const actions = element('div', '', 'review-actions');
  for (const [action, label] of [[report.hidden ? 'restore' : 'hide', report.hidden ? 'Restore idea' : 'Hide idea'], ['dismiss', 'Dismiss report']]) {
    if (action === 'dismiss' && report.status !== 'open') continue;
    if (action === 'hide' && report.status === 'dismissed') continue;
    const button = element('button', label, 'button secondary small');
    button.type = 'button';
    button.onclick = async () => {
      actions.querySelectorAll('button').forEach(control => { control.disabled = true; });
      try {
        await request(`/api/admin/reports/${report.id}`, { method:'POST', headers:{ 'Content-Type':'application/json' }, body:JSON.stringify({action}) });
        await load();
        status.textContent = 'Moderation action saved.';
      } catch (error) { status.textContent = error.message; actions.querySelectorAll('button').forEach(control => { control.disabled = false; }); }
    };
    actions.append(button);
  }
  if (actions.childElementCount) row.append(actions);
  return row;
}

function enquiryItem(enquiry) {
  const row = element('li', '');
  row.append(element('h3', enquiry.organization), element('p', enquiry.email, 'note'), element('p', enquiry.description));
  row.append(element('p', enquiry.active ? 'Organization plan active' : 'Plan inactive', 'note'),
    action(enquiry.active ? 'Deactivate organization plan' : 'Activate organization plan', `/api/admin/plans/${enquiry.id}`, { active: !enquiry.active }));
  return row;
}

function action(label, path, values) {
  return control(label, async event => {
    const button = event.currentTarget;
    button.disabled = true;
    try { await post(path, values); await load(); status.textContent = 'Changes saved.'; }
    catch (error) { status.textContent = error.message; button.disabled = false; }
  });
}

function feedReview(item) {
  const row = element('li', '');
  row.append(element('h3', item.title), element('p', `${item.kind === 'help' ? 'Help appeal' : 'Event photo'} · ${item.author} · ${item.city} · ${item.status}`, 'note'), element('p', item.body, 'community-copy'));
  if (item.mediaType) row.append(mediaElement(item.id,item.mediaType,item.title));
  const actions = element('div','','review-actions');
  if (item.status !== 'approved') actions.append(action('Publish to feed',`/api/admin/feed/${item.id}`,{status:'approved'}));
  if (item.status !== 'rejected') actions.append(action('Decline or take down',`/api/admin/feed/${item.id}`,{status:'rejected'}));
  row.append(actions);
  return row;
}

async function load() {
  const { reports, enquiries, posts } = await request('/api/admin');
  reportList.replaceChildren(...(reports.length ? reports.map(reportItem) : [element('li','No reports submitted.') ]));
  enquiryList.replaceChildren(...(enquiries.length ? enquiries.map(enquiryItem) : [element('li','No enquiries received.') ]));
  feedList.replaceChildren(...(posts.length ? posts.map(feedReview) : [element('li','No feed posts to review.') ]));
  status.textContent = '';
}

load().catch(error => { status.textContent = error.message; });
