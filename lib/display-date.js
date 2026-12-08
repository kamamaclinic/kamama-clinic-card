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
module.exports = { displayDate, displayDateTime };
