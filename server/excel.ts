import ExcelJS from 'exceljs';

export interface ParsedSpreadsheetRow {
  rowNumber: number;
  categoryName: string;
  name: string;
  subtitle: string;
  description: string;
  price: number;
  compareAtPrice: number;
  variations: { id: string; name: string; price: number }[];
  addons: { id: string; name: string; price: number }[];
  labels: string[];
  dietary: string[];
  allergens: string[];
  isBestseller: boolean;
  isPopular: boolean;
  isRecommended: boolean;
  isSpecialOffer: boolean;
  isAvailable: boolean;
  isVisible: boolean;
  isDuplicateInFile: boolean;
  isDuplicateExisting: boolean;
  error: string | null;
}

export interface ExportCategory {
  id: string;
  name: string;
  description: string;
  isActive: boolean;
  isVisible: boolean;
  isSample: boolean;
}

export interface ExportItem {
  id: string;
  categoryId: string;
  name: string;
  subtitle: string;
  description: string;
  price: number;
  compareAtPrice: number;
  variations: { id: string; name: string; price: number }[];
  addons: { id: string; name: string; price: number }[];
  labels: string[];
  dietary: string[];
  allergens: string[];
  isBestseller: boolean;
  isPopular: boolean;
  isRecommended: boolean;
  isSpecialOffer: boolean;
  isAvailable: boolean;
  isVisible: boolean;
  isSample: boolean;
}

const EXCEL_COLUMNS = [
  { header: 'Category', key: 'category', width: 22 },
  { header: 'Item Name', key: 'name', width: 30 },
  { header: 'Subtitle', key: 'subtitle', width: 28 },
  { header: 'Description', key: 'description', width: 42 },
  { header: 'Price (PKR)', key: 'price', width: 14 },
  { header: 'Compare At Price', key: 'compareAtPrice', width: 16 },
  { header: 'Portion / Size Variations (Name:Price | ...)', key: 'variations', width: 34 },
  { header: 'Add-ons (Name:Price | ...)', key: 'addons', width: 28 },
  { header: 'Labels (| separated)', key: 'labels', width: 22 },
  { header: 'Dietary (| separated)', key: 'dietary', width: 20 },
  { header: 'Allergens (| separated)', key: 'allergens', width: 20 },
  { header: 'Bestseller', key: 'isBestseller', width: 12 },
  { header: 'Popular', key: 'isPopular', width: 12 },
  { header: 'Recommended', key: 'isRecommended', width: 14 },
  { header: 'Special Offer', key: 'isSpecialOffer', width: 14 },
  { header: 'Available', key: 'isAvailable', width: 12 },
  { header: 'Visible', key: 'isVisible', width: 12 },
];

export async function generateExcelTemplateBuffer(): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Restaurant Menu Studio';

  const sheet = wb.addWorksheet('Menu Items');
  sheet.columns = EXCEL_COLUMNS;

  const headerRow = sheet.getRow(1);
  headerRow.font = { bold: true, color: { argb: 'FFF2ECE1' } };
  headerRow.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FF1E1C19' },
  };
  headerRow.height = 24;

  sheet.addRow({
    category: 'Charcoal BBQ',
    name: 'Seekh Kabab Platter',
    subtitle: 'Hand-minced spiced beef skewers',
    description: 'Charcoal-grilled spiced beef seekh kabab served with mint chutney and charred onions.',
    price: 1450,
    compareAtPrice: '',
    variations: 'Half (4 pcs):1450 | Full (8 pcs):2750',
    addons: 'Garlic Naan:190 | Extra Chutney:120',
    labels: 'Bestseller | Spicy',
    dietary: 'Halal | Gluten-Free',
    allergens: '',
    isBestseller: 'yes',
    isPopular: 'yes',
    isRecommended: 'yes',
    isSpecialOffer: 'no',
    isAvailable: 'yes',
    isVisible: 'yes',
  });

  sheet.addRow({
    category: 'Karahi & Handi',
    name: 'Chicken Shinwari Karahi',
    subtitle: 'Fresh tomatoes, green chillies & rock salt',
    description: 'Prepared fresh to order in a traditional iron wok.',
    price: 2200,
    compareAtPrice: '',
    variations: 'Half (500g):2200 | Full (1kg):4100',
    addons: 'Tandoori Roti:60',
    labels: 'Popular',
    dietary: 'Halal',
    allergens: '',
    isBestseller: 'no',
    isPopular: 'yes',
    isRecommended: 'no',
    isSpecialOffer: 'no',
    isAvailable: 'yes',
    isVisible: 'yes',
  });

  const help = wb.addWorksheet('Instructions');
  help.columns = [
    { header: 'Column', width: 28 },
    { header: 'Guide', width: 70 },
  ];
  help.getRow(1).font = { bold: true };
  help.addRow(['Category', 'Required or defaults to "General". New categories are created automatically.']);
  help.addRow(['Item Name', 'Required dish name (up to 120 characters).']);
  help.addRow(['Price (PKR)', 'Required numeric price in PKR (e.g. 1450).']);
  help.addRow([
    'Portion / Size Variations',
    'Optional multiple sizes separated by | using Name:Price format (e.g. Half:1450 | Full:2750).',
  ]);
  help.addRow(['Available / Visible', 'Use "yes" or "no". Defaults to "yes" if left blank.']);

  const buf = await wb.xlsx.writeBuffer();
  return Buffer.from(buf);
}

export async function exportMenuToExcelBuffer(
  categories: ExportCategory[],
  items: ExportItem[]
): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Restaurant Menu Studio';

  const catMap = new Map(categories.map((c) => [c.id, c.name]));
  const sheet = wb.addWorksheet('Menu Items');
  sheet.columns = EXCEL_COLUMNS;

  const headerRow = sheet.getRow(1);
  headerRow.font = { bold: true, color: { argb: 'FFF2ECE1' } };
  headerRow.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FF1E1C19' },
  };
  headerRow.height = 24;

  for (const item of items) {
    sheet.addRow({
      category: catMap.get(item.categoryId) || 'Uncategorized',
      name: item.name,
      subtitle: item.subtitle,
      description: item.description,
      price: item.price,
      compareAtPrice: item.compareAtPrice || '',
      variations: item.variations.map((v) => `${v.name}:${v.price}`).join(' | '),
      addons: item.addons.map((a) => `${a.name}:${a.price}`).join(' | '),
      labels: item.labels.join(' | '),
      dietary: item.dietary.join(' | '),
      allergens: item.allergens.join(' | '),
      isBestseller: item.isBestseller ? 'yes' : 'no',
      isPopular: item.isPopular ? 'yes' : 'no',
      isRecommended: item.isRecommended ? 'yes' : 'no',
      isSpecialOffer: item.isSpecialOffer ? 'yes' : 'no',
      isAvailable: item.isAvailable ? 'yes' : 'no',
      isVisible: item.isVisible ? 'yes' : 'no',
    });
  }

  const catSheet = wb.addWorksheet('Categories');
  catSheet.columns = [
    { header: 'Category Name', key: 'name', width: 28 },
    { header: 'Description', key: 'description', width: 45 },
    { header: 'Active', key: 'active', width: 12 },
    { header: 'Visible', key: 'visible', width: 12 },
    { header: 'Item Count', key: 'count', width: 14 },
  ];
  catSheet.getRow(1).font = { bold: true };
  for (const c of categories) {
    catSheet.addRow({
      name: c.name,
      description: c.description,
      active: c.isActive ? 'yes' : 'no',
      visible: c.isVisible ? 'yes' : 'no',
      count: items.filter((i) => i.categoryId === c.id).length,
    });
  }

  const buf = await wb.xlsx.writeBuffer();
  return Buffer.from(buf);
}

function parseCsvLines(raw: string): string[][] {
  const text = raw.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];
    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',' || ch === '\t') {
      row.push(cell.trim());
      cell = '';
    } else if (ch === '\r' && next === '\n') {
      row.push(cell.trim());
      rows.push(row);
      row = [];
      cell = '';
      i++;
    } else if (ch === '\n' || ch === '\r') {
      row.push(cell.trim());
      rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell.trim());
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.length > 0));
}

function parseBool(val: string | undefined, fallback: boolean): boolean {
  if (!val) return fallback;
  const v = val.toLowerCase().trim();
  if (['yes', 'true', '1', 'y', 'available', 'active'].includes(v)) return true;
  if (['no', 'false', '0', 'n', 'unavailable', 'out of stock'].includes(v)) return false;
  return fallback;
}

function parsePipePairs(val: string | undefined, prefix: string): { id: string; name: string; price: number }[] {
  if (!val) return [];
  return val
    .split('|')
    .map((part, idx) => {
      const colonIdx = part.lastIndexOf(':');
      if (colonIdx === -1) return null;
      const name = part.slice(0, colonIdx).trim();
      const price = Number(part.slice(colonIdx + 1).replace(/[^0-9.]/g, ''));
      if (!name || Number.isNaN(price) || price < 0) return null;
      return { id: `${prefix}_${Date.now()}_${idx}`, name, price };
    })
    .filter((x): x is { id: string; name: string; price: number } => x !== null);
}

function cellToString(val: ExcelJS.CellValue): string {
  if (val === null || val === undefined) return '';
  if (typeof val === 'object') {
    if ('result' in val && val.result !== undefined) return String(val.result);
    if ('richText' in val && Array.isArray(val.richText)) {
      return val.richText.map((r) => r.text).join('');
    }
    if ('text' in val && typeof val.text === 'string') return val.text;
  }
  return String(val).trim();
}

export async function parseSpreadsheetBuffer(
  buffer: Buffer,
  fileName: string,
  existingKeys: Set<string>
): Promise<{
  rows: ParsedSpreadsheetRow[];
  headerError: string | null;
}> {
  let matrix: string[][] = [];

  if (fileName.toLowerCase().endsWith('.xlsx')) {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer as unknown as ArrayBuffer);
    const sheet = wb.worksheets[0];
    if (!sheet) {
      return { rows: [], headerError: 'The uploaded Excel workbook has no worksheets.' };
    }
    sheet.eachRow({ includeEmpty: false }, (row) => {
      const cells: string[] = [];
      const colCount = Math.max(row.cellCount, 17);
      for (let c = 1; c <= colCount; c++) {
        cells.push(cellToString(row.getCell(c).value));
      }
      if (cells.some((s) => s.length > 0)) {
        matrix.push(cells);
      }
    });
  } else {
    matrix = parseCsvLines(buffer.toString('utf8'));
  }

  if (matrix.length < 2) {
    return {
      rows: [],
      headerError: 'Spreadsheet must contain a header row and at least one menu item row.',
    };
  }

  const headers = matrix[0].map((h) => h.toLowerCase().trim());
  const idxOf = (matchers: string[]) => headers.findIndex((h) => matchers.some((m) => h.includes(m)));

  const colCat = idxOf(['category', 'section']);
  const colName = idxOf(['item name', 'dish name', 'name', 'title', 'item']);
  const colSubtitle = idxOf(['subtitle', 'sub-title']);
  const colDesc = idxOf(['description', 'desc', 'details']);
  const colPrice = idxOf(['price (pkr)', 'price', 'rate', 'amount']);
  const colCompare = idxOf(['compare', 'original price', 'mrp']);
  const colVars = idxOf(['variation', 'portion', 'size']);
  const colAddons = idxOf(['addon', 'add-on', 'extra']);
  const colLabels = idxOf(['label', 'tag']);
  const colDietary = idxOf(['dietary']);
  const colAllergens = idxOf(['allergen']);
  const colBest = idxOf(['bestseller']);
  const colPop = idxOf(['popular']);
  const colRec = idxOf(['recommended']);
  const colOffer = idxOf(['special offer', 'special', 'offer']);
  const colAvail = idxOf(['availability', 'available', 'stock']);
  const colVis = idxOf(['visible', 'show']);

  if (colName === -1 || colPrice === -1) {
    return {
      rows: [],
      headerError:
        'Missing required columns: please include at least "Item Name" and "Price" columns (download the Excel template for exact formatting).',
    };
  }

  const seenInFile = new Set<string>();
  const parsed: ParsedSpreadsheetRow[] = [];

  for (let r = 1; r < matrix.length; r++) {
    const cells = matrix[r];
    const categoryName = (colCat >= 0 ? cells[colCat] : '')?.trim() || 'General';
    const name = (cells[colName] || '').trim();
    const rawPrice = (cells[colPrice] || '').replace(/[^0-9.]/g, '');
    const price = rawPrice === '' ? NaN : Number(rawPrice);

    let rowError: string | null = null;
    if (!name) {
      rowError = 'Missing item name';
    } else if (Number.isNaN(price) || price < 0) {
      rowError = 'Invalid or missing numeric price';
    }

    const dedupKey = `${categoryName.toLowerCase()}::${name.toLowerCase()}`;
    const isDuplicateInFile = name.length > 0 && seenInFile.has(dedupKey);
    if (name.length > 0) seenInFile.add(dedupKey);
    const isDuplicateExisting = name.length > 0 && existingKeys.has(dedupKey);

    const splitList = (idx: number) =>
      idx >= 0 && cells[idx]
        ? cells[idx]
            .split('|')
            .map((s) => s.trim())
            .filter(Boolean)
        : [];

    const compareAtPrice =
      colCompare >= 0 && cells[colCompare]
        ? Number(cells[colCompare].replace(/[^0-9.]/g, '')) || 0
        : 0;

    parsed.push({
      rowNumber: r + 1,
      categoryName,
      name,
      subtitle: colSubtitle >= 0 ? cells[colSubtitle] || '' : '',
      description: colDesc >= 0 ? cells[colDesc] || '' : '',
      price: Number.isNaN(price) ? 0 : price,
      compareAtPrice,
      variations: colVars >= 0 ? parsePipePairs(cells[colVars], `var_${r}`).slice(0, 12) : [],
      addons: colAddons >= 0 ? parsePipePairs(cells[colAddons], `add_${r}`).slice(0, 15) : [],
      labels: splitList(colLabels).slice(0, 8),
      dietary: splitList(colDietary).slice(0, 6),
      allergens: splitList(colAllergens).slice(0, 10),
      isBestseller: colBest >= 0 ? parseBool(cells[colBest], false) : false,
      isPopular: colPop >= 0 ? parseBool(cells[colPop], false) : false,
      isRecommended: colRec >= 0 ? parseBool(cells[colRec], false) : false,
      isSpecialOffer: colOffer >= 0 ? parseBool(cells[colOffer], false) : false,
      isAvailable: colAvail >= 0 ? parseBool(cells[colAvail], true) : true,
      isVisible: colVis >= 0 ? parseBool(cells[colVis], true) : true,
      isDuplicateInFile,
      isDuplicateExisting,
      error: rowError,
    });
  }

  return { rows: parsed, headerError: null };
}
