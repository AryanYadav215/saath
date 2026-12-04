export async function request(path, options) {
  const response = await fetch(path, options);
  if (response.status === 401) {
    const page = location.pathname;
    location.assign(page.startsWith('/ideas/') ? `/login?next=${encodeURIComponent(page)}` : '/login');
    throw new Error('Please sign in to continue.');
  }
  const payload = await response.json();
  if (!response.ok) throw new Error(payload.error || 'Please try again.');
  return payload;
}
