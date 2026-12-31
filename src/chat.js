// Turns plain language into a brief. Pattern-based, so it works offline.
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const M = '(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*';
const pad = n => String(n).padStart(2, '0');

function findDate(text, now) {
  const a = text.match(new RegExp(`\\b${M}\\.? (\\d{1,2})(?!\\d)(?:st|nd|rd|th)?(?:,? (20\\d\\d))?`, 'i'));
  const b = text.match(new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)? ${M}(?:,? (20\\d\\d))?`, 'i'));
  if (!a && !b) return '';
  const month = MONTHS.indexOf((a ? a[1] : b[2]).toLowerCase());
  const day = Number(a ? a[2] : b[1]);
  let year = Number((a || b)[3]) || now.getFullYear();
  if (!(a || b)[3] && new Date(year, month, day, 23, 59) < now) year++;
  if (new Date(year, month, day).getDate() !== day) return ''; // e.g. Feb 30
  const t = text.match(/\b(\d{1,2})(?::(\d\d))? ?(am|pm)\b/i);
  const hour = t ? (Number(t[1]) % 12) + (t[3].toLowerCase() === 'pm' ? 12 : 0) : 18;
  return `${year}-${pad(month + 1)}-${pad(day)}T${pad(hour)}:${t?.[2] || '00'}`;
}

function parseBrief(text, now = new Date()) {
  const type = text.match(/webinar|open day|info(?:rmation)? session/i)?.[0].toLowerCase();
  const eventType = !type ? '' : type === 'webinar' ? 'Webinar' : type === 'open day' ? 'Open day' : 'Info session';
  const program = text.match(/\bfor (?:the |our |an? )?(?!\$|\d)(.+?)(?= on | with | at | targeting |[,.]|$)/i)?.[1].trim() || '';
  const money = text.match(/\$ ?([\d,]+(?:\.\d+)?)(k\b)?/i) || text.match(/budget (?:of )?([\d,]+)(k\b)?/i);
  const budget = money ? Number(money[1].replace(/,/g, '')) * (money[2] ? 1000 : 1) : '';
  const goal = Number(text.match(/(\d+) (?:registrations|sign-?ups)/i)?.[1] || text.match(/goal (?:of )?(\d+)/i)?.[1] || 100);
  const audience = text.match(/(?:targeting|audience:?) (.+?)(?= on | with |[,.]|$)/i)?.[1].trim() || 'Working professionals';
  const dateTime = findDate(text, now);
  const brief = { eventType, program, title: `${program} ${eventType}`, dateTime, audience, goal, budget };
  const missing = Object.entries({ 'event type (webinar, open day or info session)': eventType, 'program ("for the ...")': program, 'date': dateTime, 'budget (like $4,000)': budget })
    .filter(([, v]) => v === '').map(([k]) => k);
  return { brief, missing };
}
module.exports = { parseBrief };
