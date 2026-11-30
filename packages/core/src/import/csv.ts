export const CSV_MAX_ROWS = 16;
const CSV_MAX_COLUMNS = 24;
const CSV_MAX_FIELD = 512;
const CSV_MAX_LENGTH = 16384;

export function parseBoundedCsv(input: string): string[][] {
  if (input.length > CSV_MAX_LENGTH) throw new RangeError('CSV is too large');
  const csv = input.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let state: 'start' | 'plain' | 'quoted' | 'closed' = 'start';

  function finishField() {
    if (row.length === CSV_MAX_COLUMNS) throw new RangeError('Too many CSV columns');
    row.push(field);
    field = '';
    state = 'start';
  }

  function finishRow() {
    finishField();
    if (rows.length === CSV_MAX_ROWS + 1) throw new RangeError('Too many CSV records');
    rows.push(row);
    row = [];
  }

  for (let index = 0; index < csv.length; index += 1) {
    const character = csv[index];
    if (character === undefined || character === '\0') throw new RangeError('Invalid CSV text');
    if (state === 'quoted') {
      if (character !== '"') field += character;
      else if (csv[index + 1] === '"') {
        field += '"';
        index += 1;
      } else state = 'closed';
    } else if (character === ',') {
      finishField();
    } else if (character === '\n' || character === '\r') {
      if (character === '\r' && csv[index + 1] === '\n') index += 1;
      finishRow();
    } else if (character === '"' && state === 'start') {
      state = 'quoted';
    } else {
      if (state === 'closed' || character === '"') throw new RangeError('Invalid CSV quotation');
      state = 'plain';
      field += character;
    }
    if (field.length > CSV_MAX_FIELD) throw new RangeError('CSV field is too long');
  }
  if (state === 'quoted') throw new RangeError('Unclosed CSV field');
  if (row.length || field || state === 'closed') finishRow();
  if (rows.length < 2) throw new RangeError('CSV requires a header and at least one data row');
  return rows;
}

// Formula-like text remains literal in the journal. CSV exporters must protect
// it before serialization so spreadsheet readers cannot interpret it.
export function spreadsheetSensitiveText(value: string): boolean {
  return /^[\t\r\n]|^\s*[=+\-@]/u.test(value);
}
