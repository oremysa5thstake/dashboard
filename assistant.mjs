// Public, dependency-free assistant protocol. It has no dashboard client.
// The only link an assistant receives is to the public landing page.
export const landing = 'https://oremysa5thstake.github.io/dashboard/assistant.html';
export const shortcuts = {
  attention: 'What needs my attention?',
  approvals: 'Calling, release and ordination approvals',
  scheduling: 'Appointment and interview scheduling',
  clerk: 'Clerk reviews and ordination records',
  tasks: 'My tasks and mentions',
  assignments: 'Extending and setting apart',
};

export function shortcut(key) {
  if (!Object.hasOwn(shortcuts, key)) throw Error('Choose a dashboard topic.');
  return { topic: shortcuts[key], url: landing + '#' + key };
}

export function shortcutInstructions() {
  return [
    'When I ask about my stake dashboard, reply with the matching link below for me to open privately. For a general check use the first link.',
    'Do not open or inspect these links, my browser, my files, or my account. Never request sign-in links, names or case details. You cannot see my workload, confirm that something is pending or make a change.',
    ...Object.keys(shortcuts).map((key) => shortcuts[key] + ' — ' + shortcut(key).url),
  ].join('\n');
}

// Mountain local times must exist exactly once. Reject the skipped hour in
// March and the ambiguous hour in November, independent of the phone's zone.
const mountain = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/Denver',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});
export function appointment(when) {
  if (typeof when !== 'string' || !/^20\d\d-\d\d-\d\dT\d\d:\d\d$/.test(when)) return null;
  const matches = [6, 7]
    .map((h) => Date.parse(when + ':00-0' + h + ':00'))
    .filter((ms) => {
      if (!Number.isFinite(ms)) return false;
      const part = Object.fromEntries(mountain.formatToParts(ms).map((p) => [p.type, p.value]));
      return (
        part.year + '-' + part.month + '-' + part.day + 'T' + part.hour + ':' + part.minute === when
      );
    });
  return matches.length === 1 ? matches[0] : null;
}
