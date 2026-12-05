const reportReasons = ['Spam', 'Unsafe activity', 'Misleading information', 'Other'];

function isAdmin(env, account) {
  if (!account?.email) return false;
  return (env.SAATH_ADMIN_EMAILS || '').split(',').some(email => email.trim().toLowerCase() === account.email.toLowerCase());
}

async function saveReport(db, user, idea, body) {
  const reason = clean(body.reason, 30);
  if (!reportReasons.includes(reason)) return fail('Choose a reason for the report.');
  const details = clean(body.details, 500);
  if (body.details && !details) return fail('Keep report details to 500 characters.');
  if (!await allowAction(db, user, 'report', 5)) return fail('You’ve reached the hourly reporting limit.', 429);
  const result = await db.prepare(`INSERT OR IGNORE INTO reports (id, idea_id, reporter_id, reason, details)
    SELECT ?, id, ?, ?, ? FROM ideas WHERE id = ? AND owner_id != ? AND hidden = 0`).bind(crypto.randomUUID(), user, reason, details, idea, user).run();
  if (!result.meta.changes) return fail('This idea is unavailable or you already reported it.', 409);
  return json({ ok: true }, 201);
}

async function pilotEnquiry(db, account, body) {
  const organization = clean(body.organization, 100);
  const description = clean(body.description, 1200);
  if (!organization || !description) return fail('Enter your organization’s name and tell us what you’d like to run.');
  if (!await allowAction(db, account.id, 'pilot', 3)) return fail('Please wait before updating your enquiry again.', 429);
  await db.prepare(`INSERT INTO pilot_enquiries (id, account_id, email, organization, description) VALUES (?, ?, ?, ?, ?)
    ON CONFLICT (account_id) DO UPDATE SET organization = excluded.organization, description = excluded.description, email = excluded.email`)
    .bind(crypto.randomUUID(), account.id, account.email, organization, description).run();
  return json({ ok: true });
}

async function moderationQueue(db) {
  const [reports, enquiries, posts] = await db.batch([
    db.prepare(`SELECT r.id, r.reason, r.details, r.status, r.created_at AS createdAt, i.title, i.hidden, i.id AS ideaId
      FROM reports r JOIN ideas i ON i.id = r.idea_id ORDER BY (r.status = 'open') DESC, r.created_at DESC LIMIT 100`),
    db.prepare(`SELECT e.id,e.email,e.organization,e.description,e.created_at AS createdAt,COALESCE(p.active,0) AS active
      FROM pilot_enquiries e LEFT JOIN organization_plans p ON p.account_id=e.account_id ORDER BY e.created_at DESC LIMIT 100`),
    db.prepare(`SELECT id,kind,title,body,city,author_name AS author,status,media_type AS mediaType
      FROM feed_posts WHERE status != 'removed' ORDER BY (status='pending') DESC,created_at DESC LIMIT 60`),
  ]);
  return json({ reports: reports.results, enquiries: enquiries.results, posts: posts.results });
}

async function moderate(db, reportId, action) {
  if (!['hide', 'restore', 'dismiss'].includes(action)) return fail('Choose a valid moderation action.');
  if (action === 'dismiss') {
    const result = await db.prepare("UPDATE reports SET status = 'dismissed' WHERE id = ? AND status = 'open'").bind(reportId).run();
    return result.meta.changes ? json({ ok: true }) : fail('This report was already reviewed.', 409);
  }
  const [result] = await db.batch([
    db.prepare('UPDATE ideas SET hidden = ? WHERE id = (SELECT idea_id FROM reports WHERE id = ?)').bind(Number(action === 'hide'), reportId),
    db.prepare("UPDATE reports SET status = 'reviewed' WHERE idea_id = (SELECT idea_id FROM reports WHERE id = ?) AND status = 'open'").bind(reportId),
  ]);
  return result.meta.changes ? json({ ok: true }) : fail('Report not found.', 404);
}
