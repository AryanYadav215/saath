import { request } from './api.js';
import { control, node, post, submit } from './community-ui.js';

const byId = id => document.getElementById(id);
const status = byId('paid-status');
const form = byId('paid-form');
const price = new Intl.NumberFormat('en-IN', { style:'currency', currency:'INR', maximumFractionDigits:0 });

function application(item) {
  const form = node('form', '', 'inline-response');
  const label = node('label', 'Why are you interested?', 'field');
  const message = node('textarea');
  message.name = 'message'; message.maxLength = 700; message.required = true;
  label.append(message);
  const state = node('p'); state.setAttribute('role','status');
  form.append(label, node('p','Your name, account email and message go only to the organization.','note'), node('button','Send application','button primary small'), state);
  form.onsubmit = event => submit(event,state,async values => {
    await post(`/api/opportunities/${item.id}/apply`,Object.fromEntries(values));
    await load();
    status.textContent = 'Application sent. The organization can contact you by email.';
    return '';
  });
  return form;
}

function roleCard(item, points) {
  const ready = points >= item.minimumPoints;
  const card = node('article','','page-panel feed-card');
  card.append(node('span',item.closed?'Closed':'Paid role','feed-tag'),node('h3',item.title),node('div',`${item.company} · ${item.city}`,'note'),
    node('p',`${price.format(item.amount)} per ${item.payUnit} · ${item.minimumPoints} points to apply`,'company-meta'),node('p',item.description));
  if (item.own && !item.closed) card.append(control('Close listing',async event => {
    const button=event.currentTarget; button.disabled=true;
    try { await post(`/api/opportunities/${item.id}/close`,{}); await load(); }
    catch(error) { status.textContent=error.message; button.disabled=false; }
  }));
  if (!item.own && !item.closed) {
    if (item.applied) card.append(node('span','Application sent','note'));
    else if (ready) card.append(control('Apply',event => { event.currentTarget.hidden=true; card.append(application(item)); },'button primary small'));
    else card.append(node('p',`Earn ${item.minimumPoints - points} more points to apply.`,'note'));
  }
  return card;
}

async function load() {
  const data = await request('/api/opportunities');
  byId('available-points').textContent = `${data.points} community points`;
  byId('paid-list').replaceChildren(...data.items.map(item => roleCard(item,data.points)));
  status.textContent = data.items.length ? '' : 'No paid roles are available yet.';
  form.hidden = !data.company?.active;
  byId('plan-link').hidden = Boolean(data.company?.active);
  if (data.company?.active) byId('company-note').textContent = `Your ${data.company.name} plan is active.`;
  byId('candidate-panel').hidden = !data.company;
  byId('candidates').replaceChildren(...(data.applicants.length ? data.applicants.map(applicant => {
    const row=node('div','','feed-mini');
    row.append(node('strong',applicant.title),node('p',`${applicant.name} · ${applicant.email}`,'note'),node('p',applicant.message,'community-copy'));
    return row;
  }) : [node('p','Applications will appear here.','note')]));
}

form.onsubmit = event => submit(event,byId('paid-form-status'),async values => {
  const body=Object.fromEntries(values); body.amount=Number(body.amount); body.minimumPoints=Number(body.minimumPoints);
  await post('/api/opportunities',body); form.reset(); await load(); return 'Role published.';
});
load().catch(error => { status.textContent=error.message; });
