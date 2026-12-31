import { roles, cases } from './assistant-cases.mjs';
import { landing, appointment } from './assistant.mjs';

// Only these codes from a single exercise are ever stored. No free text,
// session IDs from the real app, DOM contents or URLs enter a prompt.
export const storageKey = 'stakeAssistant.exercise.v1';
export const levels = ['counts', 'details', 'propose'];
const lifetime = 15 * 60 * 1000;
const reviewLimit = 5 * 60 * 1000;
const invalid = 'Start a new practice session. This exercise has ended or changed.';
const badDraft = 'Use the exact review link or code for this exercise. Nothing changed.';
const newCode = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase();

export function remaining(s) {
  return roles[s.role].ids.filter((id) => !s.done.some((t) => t.id === id));
}

export function totals(s) {
  const counts = {};
  for (const id of remaining(s)) {
    const category = cases[id].category;
    counts[category] = (counts[category] || 0) + 1;
  }
  return (
    Object.entries(counts)
      .map(([name, n]) => name + ' (' + n + ')')
      .join(' · ') || 'All practice items reviewed'
  );
}

const dateFormat = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/Denver',
  weekday: 'short',
  year: 'numeric',
  month: 'short',
  day: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
  timeZoneName: 'short',
});

export function detail({ id, when }) {
  const entry = cases[id];
  const title = entry.timed
    ? entry.label.replace(/^Schedule (?:appointment|ordination interview): /, '')
    : entry.label;
  return title + (when ? ' · ' + dateFormat.format(appointment(when)) : '');
}

function validate(role, level, items, done, now) {
  if (level !== 'propose' || !items.length) throw Error('This exercise is read-only.');
  const used = new Set(done.map((t) => t.id));
  const times = new Set(done.map((t) => t.when).filter(Boolean));
  for (const t of items) {
    if (!roles[role].ids.includes(t.id) || used.has(t.id) || !cases[t.id].verb)
      throw Error('An item is unavailable, repeated or already finished. Nothing changed.');
    used.add(t.id);
    if (cases[t.id].timed) {
      const ms = typeof t.when === 'string' && appointment(t.when);
      if (!ms || ms <= now || times.has(t.when))
        throw Error(
          'Use a unique, future Mountain date and time for each appointment. Nothing changed.',
        );
      times.add(t.when);
    } else if (t.when !== undefined) throw Error('Only appointments take a date and time.');
  }
}

function restore(raw, now) {
  try {
    const s = JSON.parse(raw);
    if (
      !s ||
      typeof s.role !== 'string' ||
      !Object.hasOwn(roles, s.role) ||
      !levels.includes(s.level) ||
      typeof s.code !== 'string' ||
      !/^[A-F0-9]{16}$/.test(s.code) ||
      !Number.isSafeInteger(s.expires) ||
      s.expires <= now ||
      s.expires > now + lifetime ||
      !Array.isArray(s.done) ||
      s.done.length > roles[s.role].ids.length
    )
      return null;
    if (s.done.length) validate(s.role, s.level, s.done, [], 0);
    return {
      role: s.role,
      level: s.level,
      code: s.code,
      expires: s.expires,
      done: s.done.map(({ id, when }) => (when ? { id, when } : { id })),
    };
  } catch {
    return null;
  }
}

export function practiceInstructions(s) {
  const lines = [
    'Fictional Stake Practice only. I am trying the ' + roles[s.role].label + ' role.',
    'Summarize what is waiting. Use only this example. Never ask for real data or open a page for me.',
    totals(s),
  ];
  if (s.level !== 'counts') {
    for (const id of remaining(s)) {
      const item = cases[id];
      const canDraft = s.level === 'propose' && item.verb;
      lines.push((canDraft ? id + ' = ' + item.verb : 'Read only') + ' — ' + item.label);
    }
  }
  if (s.level !== 'propose' || !remaining(s).some((id) => cases[id].verb))
    return lines.concat('Read only. No changes or proposals.').join('\n');
  const timed = remaining(s).some((id) => cases[id].timed);
  lines.push(
    'Wait for me to choose exact entries. Never decide for me. Read back the selected actions in full and ask if I want a draft.',
    ...(timed
      ? [
          'Ask me for a future Mountain date and time. Append @YYYY-MM-DDTHH:mm to each scheduling ID. Do not book a calendar or send messages.',
        ]
      : []),
    'Only when I agree, return a clickable review link AND its code on a separate line. Use 1–5 available IDs separated by commas with no spaces.',
    'Code format: ' + s.code + '.<IDs>',
    'Link format: ' + landing + '#draft=' + s.code + '.<IDs>',
    'Replace <IDs> with my selections. Nothing changes until I confirm in the practice page. Never open the link or report success without a result from me.',
  );
  return lines.join('\n');
}

// One active browser exercise. A new exercise, a decision, disconnect or
// expiry invalidates every earlier draft, even one opened in another tab.
export class Exercise {
  constructor(store, now = Date.now, nonce = newCode) {
    this.store = store;
    this.now = now;
    this.nonce = nonce;
    this.raw = store.getItem(storageKey);
    this.session = restore(this.raw, now());
    if (this.raw && !this.session) store.removeItem(storageKey);
  }

  current() {
    return (
      this.session && this.raw === this.store.getItem(storageKey) && this.now() < this.session.expires
    );
  }

  save(next) {
    const value = JSON.stringify(next);
    this.store.setItem(storageKey, value);
    const raw = this.store.getItem(storageKey);
    const saved = restore(raw, this.now());
    if (raw !== value || !saved)
      throw Error('Could not verify this practice session. Reopen the page to check.');
    this.raw = raw;
    this.session = saved;
    this.plan = null;
    return saved;
  }

  start(role, level) {
    if (!Object.hasOwn(roles, role) || !levels.includes(level))
      throw Error('Select a practice role and access level.');
    return this.save({ role, level, code: this.nonce(), expires: this.now() + lifetime, done: [] });
  }

  preview(text) {
    this.plan = null;
    if (!this.current()) throw Error(invalid);
    if (typeof text !== 'string' || text.length > 240) throw Error(badDraft);
    const reply = text.trim();
    const prefix = landing + '#draft=';
    const code = reply.startsWith(prefix) ? reply.slice(prefix.length) : reply;
    const s = this.session;
    if (!code.startsWith(s.code + '.')) throw Error(badDraft);
    const entries = code.slice(s.code.length + 1).split(',');
    if (entries.length > 5) throw Error('Review up to five practice items together.');
    const items = entries.map((value) => {
      const match = /^([A-Z]\d)(?:@(20\d\d-\d\d-\d\dT\d\d:\d\d))?$/.exec(value);
      if (!match) throw Error(badDraft);
      return Object.freeze(match[2] ? { id: match[1], when: match[2] } : { id: match[1] });
    });
    const now = this.now();
    validate(s.role, s.level, items, s.done, now);
    this.plan = Object.freeze({
      items: Object.freeze(items),
      expires: Math.min(now + reviewLimit, s.expires),
    });
    return this.plan;
  }

  decide(plan, confirm) {
    if (!plan || plan !== this.plan || !this.current() || plan.expires <= this.now())
      throw Error(invalid);
    const s = this.session;
    const apply = confirm === true;
    if (apply) validate(s.role, s.level, plan.items, s.done, this.now());
    const saved = this.save({
      ...s,
      code: this.nonce(),
      done: apply ? [...s.done, ...plan.items] : s.done,
    });
    return [
      'Fictional Stake Practice · ' + (apply ? 'Confirmed' : 'Declined. Nothing changed.'),
      ...plan.items.map((t) => cases[t.id].verb + ' · ' + detail(t)),
      'Remaining · ' + totals(saved),
    ].join('\n');
  }

  stop() {
    if (this.store.getItem(storageKey) === this.raw) this.store.removeItem(storageKey);
    this.session = this.plan = this.raw = null;
  }
}
