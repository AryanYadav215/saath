async function opportunities(db, account) {
  const [listing, company, applicants] = await db.batch([
    db.prepare(`SELECT j.id,j.title,j.city,j.description,j.amount,j.pay_unit AS payUnit,j.minimum_points AS minimumPoints,
      j.closed,p.name AS company,j.account_id = ? AS own,
      EXISTS(SELECT 1 FROM paid_applications WHERE role_id=j.id AND user_id=?) AS applied
      FROM paid_roles j JOIN organization_plans p ON p.account_id=j.account_id
      WHERE (p.active=1 AND j.closed=0) OR j.account_id=? ORDER BY j.created_at DESC LIMIT 60`).bind(account.id, account.id, account.id),
    db.prepare('SELECT name,active FROM organization_plans WHERE account_id=?').bind(account.id),
    db.prepare(`SELECT j.title,a.name,a.email,a.message FROM paid_applications a JOIN paid_roles j ON j.id=a.role_id
      WHERE j.account_id=? ORDER BY a.rowid DESC LIMIT 50`).bind(account.id),
  ]);
  const activity = await profile(db, account.id);
  return json({ items: listing.results, company: company.results[0] ?? null, applicants: applicants.results, points: activity.events * pointsPerEvent });
}

async function postPaidRole(db, account, body) {
  const title = clean(body.title, 90);
  const city = clean(body.city, 80);
  const description = clean(body.description, 1400);
  const { amount, payUnit, minimumPoints } = body;
  if (!title || !city || !description || !['hour','shift'].includes(payUnit) || !Number.isInteger(amount) || amount < 1 || amount > 1000000 ||
      !Number.isInteger(minimumPoints) || minimumPoints < 0 || minimumPoints > 100000) return fail('Add a title, location, duties, pay and a valid points requirement.');
  if (!await allowAction(db, account.id, 'paid-role', 5)) return fail('You’ve reached the hourly listing limit.', 429);
  const id = crypto.randomUUID();
  const result = await db.prepare(`INSERT INTO paid_roles (id,account_id,title,city,description,amount,pay_unit,minimum_points)
    SELECT ?,account_id,?,?,?,?,?,? FROM organization_plans WHERE account_id=? AND active=1`)
    .bind(id,title,city,description,amount,payUnit,minimumPoints,account.id).run();
  return result.meta.changes ? json({ id }, 201) : fail('An active organization plan is required to post paid roles.', 403);
}

async function applyPaidRole(db, account, id, body) {
  const message = clean(body.message, 700);
  if (!message) return fail('Tell the organization why you’re interested.');
  if (!await allowAction(db, account.id, 'paid-apply', 10)) return fail('You’ve reached the hourly application limit.', 429);
  const result = await db.prepare(`INSERT OR IGNORE INTO paid_applications (role_id,user_id,name,email,message)
    SELECT j.id,?,?,?,? FROM paid_roles j JOIN organization_plans p ON p.account_id=j.account_id
    WHERE j.id=? AND j.closed=0 AND p.active=1 AND j.account_id!=? AND
      (SELECT COUNT(*) * ? FROM attendance WHERE user_id=?) >= j.minimum_points`)
    .bind(account.id,account.name,account.email,message,id,account.id,pointsPerEvent,account.id).run();
  return result.meta.changes ? json({ ok: true }, 201) : fail('The role is unavailable, you already applied, or you haven’t reached its points requirement.', 409);
}

async function setOrganizationPlan(db, id, body) {
  if (typeof body.active !== 'boolean') return fail('Choose whether to activate this plan.');
  const result = await db.prepare(`INSERT INTO organization_plans (account_id,name,active)
    SELECT account_id,organization,? FROM pilot_enquiries WHERE id=?
    ON CONFLICT(account_id) DO UPDATE SET name=excluded.name, active=excluded.active`).bind(Number(body.active),id).run();
  return result.meta.changes ? json({ ok: true }) : fail('Organization enquiry not found.', 404);
}
