import { request } from './api.js';

export function node(tag, text = '', className = '') {
  const item = document.createElement(tag);
  item.textContent = text;
  if (className) item.className = className;
  return item;
}

export function link(text, href, className = 'idea-link') {
  const item = node('a', text, className);
  item.href = href;
  return item;
}

export function control(text, action, className = 'button secondary small') {
  const item = node('button', text, className);
  item.type = 'button';
  item.onclick = action;
  return item;
}

export function post(path, data) {
  return request(path, { method:'POST', headers:{ 'Content-Type':'application/json' }, body:JSON.stringify(data) });
}

export async function submit(event, status, action) {
  event.preventDefault();
  const button = event.submitter;
  button.disabled = true;
  status.textContent = 'Saving…';
  try { status.textContent = await action(new FormData(event.currentTarget)); }
  catch (error) { status.textContent = error.message; }
  finally { button.disabled = false; }
}

export function mediaElement(id, type, description) {
  const video = type.startsWith('video/');
  const item = node(video ? 'video' : 'img', '', 'feed-media');
  if (video) {
    item.controls = true;
    item.playsInline = true;
    item.preload = 'metadata';
    item.setAttribute('aria-label', description);
  } else { item.alt = description; item.loading = 'lazy'; }
  item.src = `/api/feed/${id}/media`;
  return item;
}
