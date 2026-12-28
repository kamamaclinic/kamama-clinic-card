// Presentation only. ISO values used for storage, sorting and calendar APIs stay unchanged.
function displayDate(value, options = {}) {
  if (!value) return '';
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value));
  if (iso) return `${iso[3]}.${iso[2]}.${iso[1]}`;
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return '';
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: options.timeZone, day: '2-digit', month: '2-digit', year: 'numeric' })
    .formatToParts(date).reduce((result, part) => (result[part.type] = part.value, result), {});
  return `${parts.day}.${parts.month}.${parts.year}`;
}
function displayDateTime(value, options = {}) {
  if (!value) return '';
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return '';
  const time = new Intl.DateTimeFormat('en-GB', { timeZone: options.timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(date);
  return `${displayDate(date, options)} ${time}`;
}
function parseDisplayDate(value) {
  const match = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(String(value || '').trim());
  if (!match) return null;
  const iso = `${match[3]}-${match[2]}-${match[1]}`;
  const date = new Date(`${iso}T12:00:00Z`);
  return Number(match[3]) >= 1 && Number.isFinite(date.getTime()) &&
    date.getUTCFullYear() === Number(match[3]) && date.getUTCMonth() + 1 === Number(match[2]) &&
    date.getUTCDate() === Number(match[1]) ? iso : null;
}

export { displayDate, displayDateTime, parseDisplayDate };

