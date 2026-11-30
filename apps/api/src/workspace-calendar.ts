export function calendar(timezone: string) {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    calendar: 'gregory',
    numberingSystem: 'latn',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return (time: number) => {
    const parts = Object.fromEntries(
      formatter.formatToParts(time).map(({ type, value }) => [type, value]),
    );
    return `${parts.year?.padStart(4, '0')}-${parts.month}-${parts.day}`;
  };
}

export function effectiveInstant(
  date: string,
  localDate: ReturnType<typeof calendar>,
  allowSkippedDate = false,
) {
  const midpoint = Date.parse(`${date}T00:00:00.000Z`);
  const day = 86400000;
  let low = midpoint - day;
  let high = midpoint + day;
  while (low < high) {
    const cursor = Math.floor((low + high) / 2);
    if (localDate(cursor) < date) low = cursor + 1;
    else high = cursor;
  }
  if (!allowSkippedDate && localDate(low) !== date)
    throw new RangeError('Effective day does not occur in the workspace timezone');
  return new Date(low).toISOString();
}
