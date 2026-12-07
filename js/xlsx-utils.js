(function (global) {
  'use strict';

  const MES = (global.MES = global.MES || {});

  // =========================================================
  // CSV PARSER & EXPORTER (PT-BR ";" e "," com suporte a BOM)
  // =========================================================
  function decodeTextSmart(arrayBuffer) {
    const bytes = new Uint8Array(arrayBuffer);
    // Strip UTF-8 BOM if present
    if (bytes.length >= 3 && bytes[0] === 0xEF && bytes[1] === 0xBB && bytes[2] === 0xBF) {
      return new TextDecoder('utf-8').decode(bytes.subarray(3));
    }
    try {
      return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    } catch (_) {
      return new TextDecoder('windows-1252').decode(bytes);
    }
  }

  function detectCsvDelimiter(firstLine) {
    const semicolons = (firstLine.match(/;/g) || []).length;
    const commas = (firstLine.match(/,/g) || []).length;
    return semicolons >= commas ? ';' : ',';
  }

  function parseCsvText(text) {
    const clean = text.replace(/^\uFEFF/, '');
    const firstBreak = clean.search(/\r?\n/);
    const headerSample = firstBreak === -1 ? clean : clean.slice(0, firstBreak);
    const sep = detectCsvDelimiter(headerSample);

    const rows = [];
    let row = [];
    let field = '';
    let inQuotes = false;

    for (let i = 0; i < clean.length; i++) {
      const ch = clean[i];
      const next = clean[i + 1];

      if (inQuotes) {
        if (ch === '"' && next === '"') {
          field += '"';
          i++;
        } else if (ch === '"') {
          inQuotes = false;
        } else {
          field += ch;
        }
      } else {
        if (ch === '"') {
          inQuotes = true;
        } else if (ch === sep) {
          row.push(field.trim());
          field = '';
        } else if (ch === '\r' && next === '\n') {
          row.push(field.trim());
          rows.push(row);
          row = [];
          field = '';
          i++;
        } else if (ch === '\n' || ch === '\r') {
          row.push(field.trim());
          rows.push(row);
          row = [];
          field = '';
        } else {
          field += ch;
        }
      }
    }

    if (field.length > 0 || row.length > 0) {
      row.push(field.trim());
      rows.push(row);
    }

    return rows.filter((r) => r.some((cell) => cell !== ''));
  }

  function toCsvCell(val) {
    const s = val === null || val === undefined ? '' : String(val);
    if (/[;"\r\n,]/.test(s)) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  }

  function buildCsvBlob(headers, rows) {
    const lines = [
      headers.map(toCsvCell).join(';'),
      ...rows.map((r) => r.map(toCsvCell).join(';'))
    ];
    const bom = '\uFEFF';
    return new Blob([bom + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
  }

  // =========================================================
  // PURE-JS ZIP & XLSX READER / WRITER (Zero Dependencies)
  // =========================================================
  const CRC_TABLE = (() => {
    const table = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) {
        c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
      }
      table[n] = c >>> 0;
    }
    return table;
  })();

  function crc32(bytes) {
    let crc = 0xFFFFFFFF;
    for (let i = 0; i < bytes.length; i++) {
      crc = CRC_TABLE[(crc ^ bytes[i]) & 0xFF] ^ (crc >>> 8);
    }
    return (crc ^ 0xFFFFFFFF) >>> 0;
  }

  async function decompressDeflateRaw(compressedBytes) {
    if (typeof DecompressionStream === 'undefined') {
      throw new Error('Este navegador não suporta descompressão nativa de arquivos .xlsx. Utilize um navegador moderno (Chrome/Edge) ou importe como .csv.');
    }
    const ds = new DecompressionStream('deflate-raw');
    const writer = ds.writable.getWriter();
    writer.write(compressedBytes);
    writer.close();
    const res = new Response(ds.readable);
    const buf = await res.arrayBuffer();
    return new Uint8Array(buf);
  }

  async function unzipEntries(arrayBuffer) {
    const bytes = new Uint8Array(arrayBuffer);
    const view = new DataView(arrayBuffer);

    // Locate End of Central Directory (0x06054b50)
    let eocdOffset = -1;
    const minSearch = Math.max(0, bytes.length - 65557);
    for (let i = bytes.length - 22; i >= minSearch; i--) {
      if (view.getUint32(i, true) === 0x06054b50) {
        eocdOffset = i;
        break;
      }
    }
    if (eocdOffset === -1) {
      throw new Error('Arquivo .xlsx inválido (cabeçalho ZIP não encontrado).');
    }

    const totalEntries = view.getUint16(eocdOffset + 10, true);
    const cdOffset = view.getUint32(eocdOffset + 16, true);

    const files = {};
    let ptr = cdOffset;
    const decoder = new TextDecoder('utf-8');

    for (let idx = 0; idx < totalEntries; idx++) {
      if (view.getUint32(ptr, true) !== 0x02014b50) break;
      const method = view.getUint16(ptr + 10, true);
      const compSize = view.getUint32(ptr + 20, true);
      const nameLen = view.getUint16(ptr + 28, true);
      const extraLen = view.getUint16(ptr + 30, true);
      const commentLen = view.getUint16(ptr + 32, true);
      const localHeaderOffset = view.getUint32(ptr + 42, true);

      const name = decoder.decode(bytes.subarray(ptr + 46, ptr + 46 + nameLen));
      ptr += 46 + nameLen + extraLen + commentLen;

      if (name.endsWith('/')) continue;

      const lhNameLen = view.getUint16(localHeaderOffset + 26, true);
      const lhExtraLen = view.getUint16(localHeaderOffset + 28, true);
      const dataStart = localHeaderOffset + 30 + lhNameLen + lhExtraLen;
      const compressed = bytes.subarray(dataStart, dataStart + compSize);

      if (method === 0) {
        files[name] = compressed;
      } else if (method === 8) {
        files[name] = await decompressDeflateRaw(compressed);
      } else {
        throw new Error(`Método de compressão ZIP não suportado (${method}).`);
      }
    }

    return files;
  }

  function colLettersToIndex(letters) {
    let idx = 0;
    for (let i = 0; i < letters.length; i++) {
      idx = idx * 26 + (letters.charCodeAt(i) - 64);
    }
    return idx - 1;
  }

  function indexToColLetters(index) {
    let n = index + 1;
    let s = '';
    while (n > 0) {
      const mod = (n - 1) % 26;
      s = String.fromCharCode(65 + mod) + s;
      n = Math.floor((n - mod) / 26);
    }
    return s;
  }

  async function parseXlsxBuffer(arrayBuffer) {
    const entries = await unzipEntries(arrayBuffer);
    const decoder = new TextDecoder('utf-8');
    const domParser = new DOMParser();

    // Shared strings
    const sharedStrings = [];
    if (entries['xl/sharedStrings.xml']) {
      const ssXml = domParser.parseFromString(decoder.decode(entries['xl/sharedStrings.xml']), 'application/xml');
      const siNodes = ssXml.getElementsByTagName('si');
      for (let i = 0; i < siNodes.length; i++) {
        const tNodes = siNodes[i].getElementsByTagName('t');
        let text = '';
        for (let j = 0; j < tNodes.length; j++) {
          text += tNodes[j].textContent || '';
        }
        sharedStrings.push(text);
      }
    }

    // Locate first worksheet path
    let sheetPath = 'xl/worksheets/sheet1.xml';
    if (entries['xl/workbook.xml'] && entries['xl/_rels/workbook.xml.rels']) {
      const wbDoc = domParser.parseFromString(decoder.decode(entries['xl/workbook.xml']), 'application/xml');
      const relsDoc = domParser.parseFromString(decoder.decode(entries['xl/_rels/workbook.xml.rels']), 'application/xml');
      const firstSheet = wbDoc.getElementsByTagName('sheet')[0];
      if (firstSheet) {
        const rId = firstSheet.getAttribute('r:id') || firstSheet.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id');
        const rels = relsDoc.getElementsByTagName('Relationship');
        for (let i = 0; i < rels.length; i++) {
          if (rels[i].getAttribute('Id') === rId) {
            const target = rels[i].getAttribute('Target').replace(/^\/+/, '');
            sheetPath = target.startsWith('xl/') ? target : `xl/${target}`;
            break;
          }
        }
      }
    }

    if (!entries[sheetPath]) {
      const fallbackKey = Object.keys(entries).find((k) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(k));
      if (!fallbackKey) throw new Error('Planilha não encontrada dentro do arquivo .xlsx.');
      sheetPath = fallbackKey;
    }

    const sheetDoc = domParser.parseFromString(decoder.decode(entries[sheetPath]), 'application/xml');
    const rowNodes = sheetDoc.getElementsByTagName('row');
    const matrix = [];

    for (let r = 0; r < rowNodes.length; r++) {
      const cells = rowNodes[r].getElementsByTagName('c');
      const rowArr = [];
      let fallbackCol = 0;

      for (let c = 0; c < cells.length; c++) {
        const cell = cells[c];
        const ref = cell.getAttribute('r') || '';
        const match = ref.match(/^([A-Z]+)/i);
        const colIdx = match ? colLettersToIndex(match[1].toUpperCase()) : fallbackCol;
        fallbackCol = colIdx + 1;

        while (rowArr.length <= colIdx) rowArr.push('');

        const cellType = cell.getAttribute('t');
        let value = '';

        if (cellType === 'inlineStr') {
          const tNodes = cell.getElementsByTagName('t');
          for (let t = 0; t < tNodes.length; t++) value += tNodes[t].textContent || '';
        } else {
          const vNode = cell.getElementsByTagName('v')[0];
          const raw = vNode ? (vNode.textContent || '') : '';
          if (cellType === 's') {
            value = sharedStrings[Number(raw)] || '';
          } else if (cellType === 'b') {
            value = raw === '1' ? 'Sim' : 'Não';
          } else {
            value = raw;
          }
        }

        rowArr[colIdx] = String(value).trim();
      }

      if (rowArr.some((v) => v !== '')) {
        matrix.push(rowArr);
      }
    }

    return matrix;
  }

  function escapeXml(str) {
    return String(str === null || str === undefined ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;');
  }

  function buildZipStored(fileMap) {
    const encoder = new TextEncoder();
    const localParts = [];
    const centralParts = [];
    let offset = 0;

    Object.entries(fileMap).forEach(([filename, content]) => {
      const nameBytes = encoder.encode(filename);
      const dataBytes = typeof content === 'string' ? encoder.encode(content) : content;
      const crc = crc32(dataBytes);
      const size = dataBytes.length;

      // Local File Header (30 bytes + name)
      const lh = new Uint8Array(30 + nameBytes.length);
      const lv = new DataView(lh.buffer);
      lv.setUint32(0, 0x04034b50, true);
      lv.setUint16(4, 20, true); // version needed
      lv.setUint16(6, 0x0800, true); // UTF-8 filename flag
      lv.setUint16(8, 0, true); // compression method: 0 (store)
      lv.setUint16(10, 0, true);
      lv.setUint16(12, 0, true);
      lv.setUint32(14, crc, true);
      lv.setUint32(18, size, true);
      lv.setUint32(22, size, true);
      lv.setUint16(26, nameBytes.length, true);
      lv.setUint16(28, 0, true);
      lh.set(nameBytes, 30);

      localParts.push(lh, dataBytes);

      // Central Directory Header (46 bytes + name)
      const cd = new Uint8Array(46 + nameBytes.length);
      const cv = new DataView(cd.buffer);
      cv.setUint32(0, 0x02014b50, true);
      cv.setUint16(4, 20, true);
      cv.setUint16(6, 20, true);
      cv.setUint16(8, 0x0800, true);
      cv.setUint16(10, 0, true);
      cv.setUint16(12, 0, true);
      cv.setUint16(14, 0, true);
      cv.setUint32(16, crc, true);
      cv.setUint32(20, size, true);
      cv.setUint32(24, size, true);
      cv.setUint16(28, nameBytes.length, true);
      cv.setUint16(30, 0, true);
      cv.setUint16(32, 0, true);
      cv.setUint16(34, 0, true);
      cv.setUint16(36, 0, true);
      cv.setUint32(38, 0, true);
      cv.setUint32(42, offset, true);
      cd.set(nameBytes, 46);

      centralParts.push(cd);
      offset += lh.length + dataBytes.length;
    });

    const cdSize = centralParts.reduce((acc, p) => acc + p.length, 0);
    const eocd = new Uint8Array(22);
    const ev = new DataView(eocd.buffer);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(4, 0, true);
    ev.setUint16(6, 0, true);
    ev.setUint16(8, centralParts.length, true);
    ev.setUint16(10, centralParts.length, true);
    ev.setUint32(12, cdSize, true);
    ev.setUint32(16, offset, true);
    ev.setUint16(20, 0, true);

    return new Blob([...localParts, ...centralParts, eocd], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    });
  }

  function sanitizeSheetName(name, fallbackIdx) {
    const cleaned = String(name || `Planilha_${fallbackIdx + 1}`)
      .replace(/[:\\/?*\[\]]/g, '_')
      .trim();
    return (cleaned || `Planilha_${fallbackIdx + 1}`).slice(0, 31);
  }

  function buildSheetXml(headers, rows) {
    const allRows = [headers, ...rows];
    const rowsXml = allRows
      .map((row, rIdx) => {
        const rowNum = rIdx + 1;
        const cellsXml = row
          .map((val, cIdx) => {
            const ref = `${indexToColLetters(cIdx)}${rowNum}`;
            const styleAttr = rIdx === 0 ? ' s="1"' : '';
            if (typeof val === 'number' && Number.isFinite(val)) {
              return `<c r="${ref}"${styleAttr}><v>${val}</v></c>`;
            }
            const text = val === null || val === undefined ? '' : String(val);
            return `<c r="${ref}" t="inlineStr"${styleAttr}><is><t xml:space="preserve">${escapeXml(text)}</t></is></c>`;
          })
          .join('');
        return `<row r="${rowNum}">${cellsXml}</row>`;
      })
      .join('');

    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetData>${rowsXml}</sheetData>
</worksheet>`;
  }

  function buildMultiSheetXlsxBlob(sheets) {
    const safeSheets = (sheets && sheets.length ? sheets : [{ name: 'Dados', headers: [], rows: [] }]).map((s, idx) => ({
      name: sanitizeSheetName(s.name, idx),
      headers: s.headers || [],
      rows: s.rows || []
    }));

    const sheetOverrides = safeSheets
      .map((_, idx) => `  <Override PartName="/xl/worksheets/sheet${idx + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`)
      .join('\n');

    const contentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
${sheetOverrides}
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
</Types>`;

    const rootRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`;

    const sheetNodes = safeSheets
      .map((s, idx) => `    <sheet name="${escapeXml(s.name)}" sheetId="${idx + 1}" r:id="rId${idx + 1}"/>`)
      .join('\n');

    const workbookXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
${sheetNodes}
  </sheets>
</workbook>`;

    const relNodes = safeSheets
      .map((_, idx) => `  <Relationship Id="rId${idx + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${idx + 1}.xml"/>`)
      .join('\n');

    const workbookRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
${relNodes}
  <Relationship Id="rId${safeSheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`;

    const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <fonts count="2">
    <font><sz val="11"/><name val="Calibri"/></font>
    <font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>
  </fonts>
  <fills count="3">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFD32F2F"/></patternFill></fill>
  </fills>
  <borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>
  <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
  <cellXfs count="2">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
    <xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>
  </cellXfs>
</styleSheet>`;

    const zipMap = {
      '[Content_Types].xml': contentTypes,
      '_rels/.rels': rootRels,
      'xl/workbook.xml': workbookXml,
      'xl/_rels/workbook.xml.rels': workbookRels,
      'xl/styles.xml': stylesXml
    };

    safeSheets.forEach((s, idx) => {
      zipMap[`xl/worksheets/sheet${idx + 1}.xml`] = buildSheetXml(s.headers, s.rows);
    });

    return buildZipStored(zipMap);
  }

  function buildXlsxBlob(sheetName, headers, rows) {
    return buildMultiSheetXlsxBlob([{ name: sheetName, headers, rows }]);
  }

  function triggerDownload(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function parseSpreadsheetFile(file) {
    const name = (file.name || '').toLowerCase();
    const buf = await file.arrayBuffer();

    if (name.endsWith('.xlsx')) {
      return parseXlsxBuffer(buf);
    }
    if (name.endsWith('.csv') || name.endsWith('.txt')) {
      const text = decodeTextSmart(buf);
      return parseCsvText(text);
    }

    // Fallback by ZIP signature PK\x03\x04
    const bytes = new Uint8Array(buf);
    if (bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4B) {
      return parseXlsxBuffer(buf);
    }
    return parseCsvText(decodeTextSmart(buf));
  }

  MES.ExcelUtils = {
    parseSpreadsheetFile,
    exportCsv(filename, headers, rows) {
      const blob = buildCsvBlob(headers, rows);
      triggerDownload(blob, filename);
    },
    exportXlsx(filename, sheetName, headers, rows) {
      const blob = buildXlsxBlob(sheetName, headers, rows);
      triggerDownload(blob, filename);
    },
    exportMultiSheetXlsx(filename, sheets) {
      const blob = buildMultiSheetXlsxBlob(sheets);
      triggerDownload(blob, filename);
    }
  };
})(window);
