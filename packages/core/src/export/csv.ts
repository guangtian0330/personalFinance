import { spreadsheetSensitiveText } from '../import/csv.js';

export function serializeSafeCsv(rows: Iterable<readonly string[]>): string {
  const lines = Array.from(rows, (row) =>
    row
      .map((value) => {
        const literal = spreadsheetSensitiveText(value) ? `'${value}` : value;
        return `"${literal.replaceAll('"', '""')}"`;
      })
      .join(','),
  );
  return `${lines.join('\r\n')}\r\n`;
}
