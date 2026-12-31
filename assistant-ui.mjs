import { roles, cases } from './assistant-cases.mjs';
import { shortcuts, shortcutInstructions } from './assistant.mjs';
import {
  storageKey,
  Exercise,
  remaining,
  totals,
  detail,
  practiceInstructions,
} from './assistant-practice.mjs';

const el = (id) => document.getElementById(id);
const put = (id, value) => {
  el(id).textContent = value;
};
const show = (id, visible = true) => {
  el(id).hidden = !visible;
};
const time = (ms) => new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
const storageError =
  'This browser could not save practice data. Allow website storage here or try another browser.';
const privateUrl = (key) => './?review=' + key;
let exercise,
  result = '',
  reviewing = null;

function status(message = '', error = false) {
  put('status', message);
  el('status').className = 'notice' + (error ? ' caution' : '');
  show('status', !!message);
  if (error) el('status').focus();
}

async function copy(text, fallback, label) {
  try {
    await navigator.clipboard.writeText(text);
    status(label + ' copied. Paste it into your assistant chat.');
  } catch {
    const field = el(fallback);
    const details = field.closest('details');
    if (details) details.open = true;
    if (field.select) field.select();
    else {
      const range = document.createRange();
      range.selectNodeContents(field);
      getSelection().removeAllRanges();
      getSelection().addRange(range);
    }
    status('Copy the selected text and paste it into your assistant chat.');
  }
}

for (const [key, title] of Object.entries(shortcuts)) {
  const a = document.createElement('a');
  a.href = privateUrl(key);
  a.textContent = title;
  el('topics').append(a);
}
el('linkText').value = shortcutInstructions();
el('copyLinks').onclick = () => copy(el('linkText').value, 'linkText', 'Instructions');
for (const [key, role] of Object.entries(roles)) el('role').add(new Option(role.label, key));

function renderList(id, entries) {
  const rows = entries.map((t) => {
    const li = document.createElement('li');
    const heading = document.createElement('b');
    heading.textContent = id === 'proposed' ? cases[t.id].verb : cases[t.id].category;
    const label = id === 'proposed' ? detail(t) : cases[t.id].label;
    li.append(heading, document.createTextNode(label));
    return li;
  });
  el(id).replaceChildren(...rows);
}

function resetView() {
  for (const section of document.querySelectorAll('main section')) section.hidden = true;
  status();
  reviewing = null;
  result = '';
  el('draft').value = '';
  el('requestText').value = '';
  put('receiptText', '');
  el('proposed').replaceChildren();
  el('tasks').replaceChildren();
  el('showTasks').open = false;
}

function practice() {
  const s = exercise.session;
  show('newPractice', !s);
  show('exercise', !!s);
  show('receipt', !!result);
  show('review', !!reviewing);
  show('chat', !!s && !reviewing);
  el('draft').value = '';
  if (!s) return;
  const ids = remaining(s);
  const available = ids.filter((id) => cases[id].verb);
  const propose = s.level === 'propose' && available.length > 0;
  put('who', roles[s.role].label);
  put(
    'scope',
    {
      counts: 'Counts only',
      details: 'Read fictional details',
      propose: 'Prepare changes for my review',
    }[s.level],
  );
  put('counts', totals(s));
  put('expiry', 'Ends at ' + time(s.expires));
  show('showTasks', s.level !== 'counts' && !!ids.length);
  renderList('tasks', s.level === 'counts' ? [] : ids.map((id) => ({ id })));
  put('chatTitle', result ? 'Continue with the remaining items' : 'Share your practice request');
  const example =
    s.role === 'sec'
      ? '“Prepare the appointment for next Tuesday at 6 pm Mountain.”'
      : s.role === 'clerk'
        ? '“Prepare the comment review.”'
        : '“Prepare the first two calling approvals.”';
  put(
    'chatHelp',
    'Paste the request into Dot, ChatGPT or Claude.' +
      (propose
        ? ' After the summary, try ' + (result ? 'choosing one of the remaining items.' : example)
        : ' Your assistant can summarize this example. Changes are disabled.'),
  );
  el('requestText').value = practiceInstructions(s);
  show('reply', propose);
  if (reviewing) {
    renderList('proposed', reviewing.items);
    put(
      'reviewExpiry',
      'Check by ' + time(reviewing.expires) + '. No calendar event or message will be sent.',
    );
    put('confirm', 'Confirm ' + reviewing.items.length + ' in practice');
    el('reviewTitle').focus();
  }
  if (result) {
    put('receiptText', result);
    el('receiptTitle').focus();
  }
}

function preview(value) {
  status();
  reviewing = null;
  result = '';
  try {
    reviewing = exercise.preview(value);
    practice();
  } catch (err) {
    practice();
    status(err.message, true);
  }
}

function route() {
  resetView();
  const fragment = location.hash.slice(1);
  const draft = fragment.startsWith('draft=');
  const training =
    fragment === 'practice' || draft || /^practice-(sp|spc1|spc2|hc|sec|clerk)$/.test(fragment);
  const topic = Object.hasOwn(shortcuts, fragment);
  // Never retain an incoming query or arbitrary fragments as part of a shared link.
  const clean = training ? 'practice' : topic ? fragment : 'links';
  if (location.search || fragment !== clean)
    history.replaceState(null, '', location.pathname + '#' + clean);
  for (const tab of ['linksTab', 'practiceTab']) el(tab).removeAttribute('aria-current');
  el(training ? 'practiceTab' : 'linksTab').setAttribute('aria-current', 'page');
  if (!training) {
    exercise = null;
    show('setup', !topic);
    show('openLink', topic);
    show('directory');
    if (topic) {
      put('topic', shortcuts[fragment]);
      el('openDashboard').href = privateUrl(fragment);
    } else if (fragment && fragment !== 'links')
      status('Choose a topic below. This link was not recognized.', true);
    return;
  }
  try {
    exercise = new Exercise(localStorage);
  } catch {
    status(storageError, true);
    return;
  }
  if (!exercise.session) {
    el('role').value = fragment.startsWith('practice-') ? fragment.slice(9) : 'sp';
    document.querySelector('input[value="counts"]').checked = true;
  }
  practice();
  if (draft) {
    if (exercise.session) preview(fragment.slice(6));
    else
      status(
        'Open the review link in the browser where you started practice, or paste the code there. Nothing changed.',
        true,
      );
  }
}

el('start').onclick = () => {
  try {
    exercise.start(el('role').value, document.querySelector('input[name="level"]:checked').value);
    status();
    practice();
    el('who').focus();
  } catch {
    status(storageError, true);
  }
};
el('stop').onclick = () => {
  try {
    exercise.stop();
    route();
    status(
      'Practice ended. Previous codes no longer work. Anything already pasted in a chat stays there.',
    );
    el('role').focus();
  } catch {
    status(storageError, true);
  }
};
el('copyPractice').onclick = () => {
  if (!exercise.current()) return route();
  return copy(el('requestText').value, 'requestText', 'Practice request');
};
el('preview').onclick = () => preview(el('draft').value);
el('draft').onkeydown = (e) => {
  if (e.key === 'Enter') preview(el('draft').value);
};
el('example').onclick = () => {
  const s = exercise.session;
  const id = remaining(s).find((key) => cases[key].verb);
  if (!id) return;
  const exampleDate = new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10);
  const slot = s.done.some((t) => t.when === exampleDate + 'T18:00') ? 'T18:30' : 'T18:00';
  el('draft').value = s.code + '.' + id + (cases[id].timed ? '@' + exampleDate + slot : '');
  el('draft').focus();
};
el('copyResult').onclick = () => copy(result, 'receiptText', 'Practice result');

async function decide(confirm) {
  const plan = reviewing;
  const desk = exercise;
  if (!plan) return;
  const finish = () => {
    if (desk !== exercise || plan !== reviewing) return;
    result = desk.decide(plan, confirm);
    reviewing = null;
    status();
    put('receiptTitle', confirm ? 'Verified in practice' : 'Declined in practice');
    practice();
  };
  try {
    if (navigator.locks) await navigator.locks.request(storageKey, finish);
    else finish();
  } catch (error) {
    route();
    status(error.name === 'Error' ? error.message : storageError, true);
  }
}
el('confirm').onclick = () => decide(true);
el('decline').onclick = () => decide(false);
window.addEventListener('hashchange', route);
window.addEventListener('storage', (e) => {
  if (exercise && (e.key === storageKey || e.key === null)) {
    route();
    status('Practice changed in another tab. Check the latest counts here.');
  }
});
function checkTime() {
  if (!exercise?.session) return;
  if (!exercise.current()) {
    route();
    status('This practice session ended or changed. Previous codes no longer work.');
  } else if (reviewing && reviewing.expires <= Date.now()) {
    reviewing = exercise.plan = null;
    practice();
    status('The review expired. Nothing changed. Preview the code again to check the details.');
  }
}
window.addEventListener('pageshow', checkTime);
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) checkTime();
});
setInterval(checkTime, 5000);
route();
