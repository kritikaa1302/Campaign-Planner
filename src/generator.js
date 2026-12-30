// One interface: generate({type, channel, brief, variant}) -> content
const { CHANNELS } = require('./rules');

const clip = (s, n) => s.length <= n ? s : s.slice(0, n + 1).replace(/\s+\S*$/, '').slice(0, n);

const template = {
  async generate({ type, channel, brief, variant = 0 }) {
    const { program, title, eventType, audience } = brief;
    const when = new Date(brief.dateTime).toDateString();
    const pick = list => list[variant % list.length];
    if (type === 'form') return {
      fields: [
        { name: 'full_name', label: 'Full name', type: 'text', required: true },
        { name: 'email', label: 'Email', type: 'email', required: true },
        { name: 'email_consent', label: 'Email consent', type: 'consent', required: true },
      ],
      consentText: pick(['I agree to receive emails from Connected University about this event.',
        'Yes, Connected University may email me event details and updates.']),
    };
    const headline = pick([`${program} ${eventType}`, `Explore ${program}`, `Meet ${program} faculty`]);
    const description = pick([`Join our ${eventType.toLowerCase()} on ${when}. Register free.`,
      `Ask your questions about ${program} on ${when}.`,
      `${title}: a session for ${audience}. Save your spot.`]);
    if (type === 'landing') return { headline: title, description: `${description} Hosted by Connected University. Questions: admissions@example.edu`, cta: 'Register for the event' };
    const [h, d] = CHANNELS[channel].limits;
    return { headline: clip(headline, h), description: clip(description, d) };
  },
};

function llm(apiKey, model) {
  return {
    async generate(input) {
      if (input.type === 'form') return template.generate(input); // consent wording stays fixed
      const limits = input.type === 'ad' ? CHANNELS[input.channel].limits : [80, 300];
      const res = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST', signal: AbortSignal.timeout(15000),
        headers: { 'content-type': 'application/json', 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' },
        body: JSON.stringify({ model, max_tokens: 400, messages: [{ role: 'user', content:
          `Write ${input.type} copy for Connected University (fictional). Channel: ${input.channel || 'web'}. Brief: ${JSON.stringify(input.brief)}. Variation ${input.variant}. Headline max ${limits[0]} characters, description max ${limits[1]}. Never promise admission or outcomes. Reply with only JSON: {"headline":"","description":""}` }] }),
      });
      if (!res.ok) throw new Error('LLM request failed');
      const text = (await res.json()).content[0].text;
      const out = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1));
      return { headline: String(out.headline), description: String(out.description), ...(input.type === 'landing' && { cta: 'Register for the event' }) };
    },
  };
}

// LLM when a key is set, falling back to templates if it fails.
function createGenerator(env = process.env) {
  if (!env.ANTHROPIC_API_KEY) return template;
  const provider = llm(env.ANTHROPIC_API_KEY, env.ANTHROPIC_MODEL || 'claude-haiku-4-5');
  return { generate: input => provider.generate(input).catch(() => template.generate(input)) };
}
module.exports = { createGenerator, template };
