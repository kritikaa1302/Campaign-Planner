const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { createStore } = require('./store');
const rules = require('./rules');
const { parseBrief } = require('./chat');
const { createGenerator } = require('./generator');

// Demo accounts (fictional).
const USERS = {
  'marketing@example.edu': { password: 'demo123', role: 'marketing' },
  'advisor@example.edu': { password: 'demo123', role: 'advisor' },
};
const fail = (status, error, details) => { throw Object.assign(new Error(error), { status, details }); };

function createApp(dataFile, generator = createGenerator()) {
  const { data, save } = createStore(dataFile);
  const sessions = new Map();
  const log = (user, action, campaignId) => data.audit.push({ user: user.email, time: new Date().toISOString(), action, campaignId });
  const view = c => ({ ...c, assets: c.assets.map(a => ({ ...a, issues: rules.checkAsset(a) })) });
  const draft = async (c, a) => generator.generate({ type: a.type, channel: a.channel, brief: c.brief, variant: a.variant });

  async function route(method, url, body, user) {
    if (url === '/api/chat' && method === 'POST') return parseBrief(String(body.message || '').slice(0, 500));
    if (url === '/api/campaigns' && method === 'GET') return data.campaigns.map(view).reverse();
    if (url === '/api/audit' && method === 'GET') return [...data.audit].reverse();
    if (url === '/api/campaigns' && method === 'POST') {
      const errors = rules.validateBrief(body);
      if (errors.length) fail(400, 'Fix the brief', errors);
      const brief = { ...body, goal: Number(body.goal), budget: Number(body.budget) };
      const c = { id: crypto.randomUUID(), brief, options: rules.recommend(brief), assets: [], status: 'draft' };
      data.campaigns.push(c); log(user, 'created brief', c.id);
      return view(c);
    }
    const m = url.match(/^\/api\/campaigns\/([\w-]+)\/(plan|launch|assets\/([\w-]+)\/(approve|edit|regenerate))$/);
    const c = m && data.campaigns.find(x => x.id === m[1]);
    if (!c || method !== 'POST') fail(404, 'Not found');
    if (c.status === 'launched') fail(409, 'Campaign already launched');

    if (m[2] === 'plan') {
      const picks = Array.isArray(body.options) ? body.options : [];
      if (!picks.length) fail(400, 'Select at least one channel');
      for (const p of picks) {
        if (!c.options.some(o => o.channel === p.channel) || !(Number(p.budget) >= 0)) fail(400, 'Invalid channel or budget');
      }
      const total = picks.reduce((s, p) => s + Number(p.budget), 0);
      if (total > c.brief.budget) fail(422, `Selected budgets exceed the paid budget of $${c.brief.budget}`);
      for (const o of c.options) {
        const p = picks.find(x => x.channel === o.channel);
        o.selected = !!p;
        if (p) { o.budget = Number(p.budget); o.estimated = rules.estimate(o.channel, o.budget); }
      }
      const specs = [...c.options.filter(o => o.selected).map(o => ({ type: 'ad', channel: o.channel })), { type: 'landing' }, { type: 'form' }];
      const assets = [];
      for (const s of specs) {
        const a = { id: crypto.randomUUID(), ...s, variant: 0, approved: false };
        a.content = await draft(c, a); assets.push(a);
      }
      c.assets = assets; c.status = 'drafting'; log(user, 'approved plan', c.id);
      return view(c);
    }
    if (m[2] === 'launch') {
      if (!c.assets.length || c.assets.some(a => !a.approved || rules.checkAsset(a).length)) fail(422, 'Every asset must be approved before launch');
      if (body.confirm !== true) fail(400, 'Launch needs confirmation');
      c.status = 'launched';
      c.live = [...c.options.filter(o => o.selected).map(o => `${o.name} campaign ($${o.budget})`), 'Landing page', 'Registration form'];
      c.launchedAt = new Date().toISOString(); log(user, 'launched campaigns', c.id);
      return view(c);
    }
    const a = c.assets.find(x => x.id === m[3]);
    if (!a) fail(404, 'Asset not found');
    const label = `${a.type}${a.channel ? ' ' + a.channel : ''}`;
    if (m[4] === 'approve') {
      const issues = rules.checkAsset(a);
      if (issues.length) fail(422, 'Approval blocked', issues);
      a.approved = true; log(user, `approved ${label}`, c.id);
    } else if (m[4] === 'edit') {
      const n = body.content || {};
      const str = v => String(v ?? '').trim();
      if (a.type === 'form') {
        if (!Array.isArray(n.fields) || !n.fields.every(f => f && str(f.name))) fail(400, 'fields must be a list of named fields');
        a.content = { fields: n.fields.map(f => ({ name: str(f.name), label: str(f.label), type: str(f.type), required: f.required === true })), consentText: str(n.consentText) };
      } else {
        a.content = { headline: str(n.headline), description: str(n.description), ...(a.type === 'landing' && { cta: str(n.cta) || 'Register' }) };
      }
      a.approved = false; log(user, `edited ${label}`, c.id);
    } else {
      a.variant++; a.content = await draft(c, a); a.approved = false; log(user, `regenerated ${label}`, c.id);
    }
    return view(c);
  }

  async function readBody(req) {
    let raw = '';
    for await (const chunk of req) { raw += chunk; if (raw.length > 1e5) fail(413, 'Body too large'); }
    try { return JSON.parse(raw || '{}') || {}; } catch { fail(400, 'Invalid JSON'); }
  }

  return http.createServer(async (req, res) => {
    const send = (status, value) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(value)); };
    try {
      const url = req.url.split('?')[0];
      if (!url.startsWith('/api/')) {
        if (url !== '/') return send(404, { error: 'Not found' });
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
        return res.end(fs.readFileSync(path.join(__dirname, '../public/index.html')));
      }
      const body = req.method === 'POST' ? await readBody(req) : {};
      if (url === '/api/login' && req.method === 'POST') {
        const u = Object.hasOwn(USERS, body.email) && USERS[body.email];
        if (!u || u.password !== body.password) fail(401, 'Wrong email or password');
        const token = crypto.randomBytes(24).toString('hex');
        sessions.set(token, { email: body.email, role: u.role });
        return send(200, { token, email: body.email, role: u.role });
      }
      const user = sessions.get((req.headers.authorization || '').replace('Bearer ', ''));
      if (!user) fail(401, 'Please sign in');
      if (user.role !== 'marketing') fail(403, 'Admissions advisors cannot use the planner');
      const result = await route(req.method, url, body, user);
      if (req.method === 'POST') save();
      send(200, result);
    } catch (e) {
      send(e.status || 500, { error: e.status ? e.message : 'Server error', details: e.details });
    }
  });
}
module.exports = { createApp };
