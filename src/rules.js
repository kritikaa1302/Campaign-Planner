// Pure business rules: channels, recommendations and approval checks.
// Google limits come from the brief; the others are this project's own assumptions.
const CHANNELS = {
  meta:        { name: 'Meta',          cpr: 40, share: 0.30, limits: [40, 125], why: 'Broad reach and interest targeting to create demand' },
  linkedin:    { name: 'LinkedIn',      cpr: 90, share: 0.20, limits: [70, 150], why: 'Targets working professionals by job title and seniority' },
  google:      { name: 'Google Search', cpr: 55, share: 0.25, limits: [30, 90],  why: 'Captures people already searching for this program' },
  retargeting: { name: 'Retargeting',   cpr: 30, share: 0.10, limits: [40, 125], why: 'Brings back visitors who did not register' },
  email:       { name: 'Email',         cpr: 10, share: 0.10, limits: [60, 500], why: 'Cheapest way to reach opted-in prospects' },
  organic:     { name: 'Organic social',cpr: 8,  share: 0.05, limits: [100, 500],why: 'Builds trust with existing followers' },
};
const BRIEF_FIELDS = ['eventType', 'program', 'title', 'dateTime', 'audience', 'goal', 'budget'];

function validateBrief(b = {}) {
  const errors = BRIEF_FIELDS.filter(k => !String(b[k] ?? '').trim()).map(k => `${k} is required`);
  if (!(Number.isInteger(Number(b.goal)) && Number(b.goal) > 0)) errors.push('goal must be a positive whole number');
  if (!(Number(b.budget) >= 0)) errors.push('budget must be 0 or more');
  if (Number.isNaN(Date.parse(b.dateTime))) errors.push('dateTime must be a valid date');
  return errors;
}

const estimate = (channel, budget) => Math.floor(budget / CHANNELS[channel].cpr);

const recommend = brief => Object.entries(CHANNELS).map(([channel, c]) => {
  const budget = Math.round(brief.budget * c.share);
  return {
    channel, name: c.name, cpr: c.cpr, budget, estimated: estimate(channel, budget), selected: false,
    audience: channel === 'retargeting' ? `Past visitors to the ${brief.program} pages`
      : channel === 'email' ? `Opted-in ${brief.program} inquiries` : brief.audience,
    reason: `${c.why} for your ${brief.eventType.toLowerCase()}.`,
  };
});

const PROMISE = /guarantee|assured|100\s*%|(you('| wi)ll|will) (be )?(get |gets )?(admitted|accepted|hired|promoted|a job|admission|placed)|(get|secure|land) (your |a )?(admission|seat|job|offer|placement)|admission (is )?(confirmed|certain)|double your (salary|income)/i;

function checkAsset(asset) {
  const c = asset.content || {};
  const issues = [];
  const texts = [c.headline, c.description, c.cta, c.consentText, ...(c.fields || []).map(f => f.label)];
  if (texts.some(t => PROMISE.test(t || ''))) issues.push('Text promises admission or outcomes');
  if (asset.type === 'form') {
    const consent = (c.fields || []).some(f => f.type === 'consent' && f.required);
    if (!consent || !String(c.consentText || '').trim()) issues.push('Form needs a required email-consent field with consent text');
    if (!(c.fields || []).some(f => f.type === 'email')) issues.push('Form needs an email field');
    return issues;
  }
  for (const key of ['headline', 'description']) if (!String(c[key] || '').trim()) issues.push(`${key} is empty`);
  if (asset.type === 'ad') {
    const { name, limits: [h, d] } = CHANNELS[asset.channel];
    if ((c.headline || '').length > h) issues.push(`${name} headline is over ${h} characters`);
    if ((c.description || '').length > d) issues.push(`${name} description is over ${d} characters`);
  }
  return issues;
}
module.exports = { CHANNELS, validateBrief, estimate, recommend, checkAsset };
