const { PDFParse } = require('pdf-parse');
const { v4: uuidv4 } = require('uuid');
const { pool } = require('./db');
const { embedText } = require('./embeddings');

function chunkText(text, chunkSize = 500, overlap = 50) {
  const chunks = [];
  let start = 0;

  while (start < text.length) {
    const end = Math.min(start + chunkSize, text.length);
    chunks.push(text.slice(start, end).trim());
    start += chunkSize - overlap;
  }

  return chunks.filter(chunk => chunk.length > 50);
}

async function extractPdfText(buffer) {
  const parser = new PDFParse({
    data: buffer,
    // Recover from damaged cross-reference tables when possible
    stopAtErrors: false,
  });

  try {
    const result = await parser.getText();
    const text = (result.text || '')
      .replace(/\n\n-- \d+ of \d+ --\n\n/g, '\n')
      .trim();

    if (!text) {
      throw new Error('No extractable text found in PDF');
    }

    return text;
  } finally {
    await parser.destroy();
  }
}

async function ingestDocument(buffer, filename) {
  const text = await extractPdfText(buffer);
  const chunks = chunkText(text);

  console.log(`Processing ${chunks.length} chunks from "${filename}"`);

  for (const chunk of chunks) {
    const embedding = await embedText(chunk);

    await pool.query(
      `INSERT INTO documents (id, content, source, embedding)
       VALUES ($1, $2, $3, $4::vector)`,
      [uuidv4(), chunk, filename, JSON.stringify(embedding)]
    );
  }

  return chunks.length;
}

module.exports = { ingestDocument };
