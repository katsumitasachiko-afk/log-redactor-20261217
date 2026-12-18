const fs = require('fs');
const path = require('path');

const INPUT_DIR = process.env.MAKEFUN_INPUT_DIR || '/input';
const OUTPUT_DIR = process.env.MAKEFUN_OUTPUT_DIR || '/output';

const KEY_RE = /(sk|pk|mfk)_[A-Za-z0-9_-]{12,}/g;
const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const CARD_RE = /\b(?:\d{4}[- ]?){3}\d{4}\b/g;

const KEY_REPLACEMENT = Buffer.from('[KEY]');
const EMAIL_REPLACEMENT = Buffer.from('[EMAIL]');
const CARD_REPLACEMENT = Buffer.from('[CARD]');

function findInputFile(dir) {
  try {
    const files = fs.readdirSync(dir);
    for (const f of files) {
      if (f.endsWith('.in')) return path.join(dir, f);
    }
  } catch {}
  return null;
}

function readInput() {
  const inFile = findInputFile(INPUT_DIR);
  if (inFile) {
    return Promise.resolve({ data: fs.readFileSync(inFile), outFile: path.join(OUTPUT_DIR, path.basename(inFile, '.in') + '.out') });
  }
  const chunks = [];
  return new Promise((resolve) => {
    process.stdin.on('data', c => chunks.push(c));
    process.stdin.on('end', () => {
      resolve({ data: Buffer.concat(chunks), outFile: null });
    });
  });
}

function redact(buf) {
  // Pass 1: KEY - find all matches, build output
  const keyMatches = findKeyMatches(buf);
  let out = buildOutput(buf, keyMatches, KEY_REPLACEMENT);

  // Pass 2: EMAIL
  const emailMatches = findEmailMatches(out);
  out = buildOutput(out, emailMatches, EMAIL_REPLACEMENT);

  // Pass 3: CARD
  const cardMatches = findCardMatches(out);
  out = buildOutput(out, cardMatches, CARD_REPLACEMENT);

  return out;
}

function findKeyMatches(buf) {
  const matches = [];
  let i = 0;
  const len = buf.length;
  while (i < len) {
    if (i + 3 < len) {
      const b0 = buf[i], b1 = buf[i+1], b2 = buf[i+2], b3 = buf[i+3];
      if ((b0 === 115 || b0 === 112) && b1 === 107 && b2 === 95) {
        const end = findKeyEnd(buf, i + 3);
        if (end - i >= 15) {
          matches.push([i, end]);
          i = end;
          continue;
        }
      } else if (b0 === 109 && b1 === 102 && b2 === 107 && b3 === 95) {
        const end = findKeyEnd(buf, i + 4);
        if (end - i >= 16) {
          matches.push([i, end]);
          i = end;
          continue;
        }
      }
    }
    i++;
  }
  return matches;
}

function findKeyEnd(buf, start) {
  let i = start;
  while (i < buf.length) {
    const b = buf[i];
    if ((b >= 65 && b <= 90) || (b >= 97 && b <= 122) || (b >= 48 && b <= 57) || b === 95 || b === 45) {
      i++;
    } else break;
  }
  return i;
}

function findEmailMatches(buf) {
  const matches = [];
  let i = 0;
  while (i < buf.length) {
    if (buf[i] === 64) { // '@'
      const start = findEmailStart(buf, i);
      const end = findEmailEnd(buf, i);
      if (start !== -1 && end > start) {
        const slice = buf.subarray(start, end);
        const str = slice.toString('latin1');
        EMAIL_RE.lastIndex = 0;
        const m = EMAIL_RE.exec(str);
        if (m && m.index === 0 && m[0].length === str.length) {
          matches.push([start, end]);
          i = end;
          continue;
        }
      }
    }
    i++;
  }
  return matches;
}

function findEmailStart(buf, atPos) {
  let i = atPos - 1;
  while (i >= 0) {
    const b = buf[i];
    if ((b >= 65 && b <= 90) || (b >= 97 && b <= 122) || (b >= 48 && b <= 57) || b === 46 || b === 95 || b === 37 || b === 43 || b === 45) {
      i--;
    } else break;
  }
  return i + 1;
}

function findEmailEnd(buf, atPos) {
  let i = atPos + 1;
  let dotSeen = false;
  let tldLen = 0;
  while (i < buf.length) {
    const b = buf[i];
    if ((b >= 65 && b <= 90) || (b >= 97 && b <= 122) || (b >= 48 && b <= 57) || b === 46 || b === 45) {
      if (b === 46) { dotSeen = true; tldLen = 0; }
      else if (dotSeen) tldLen++;
      i++;
    } else break;
  }
  return (dotSeen && tldLen >= 2) ? i : -1;
}

function findCardMatches(buf) {
  const matches = [];
  let i = 0;
  while (i < buf.length) {
    const b = buf[i];
    if (b >= 48 && b <= 57) {
      const end = findCardEnd(buf, i);
      if (end > i) {
        const slice = buf.subarray(i, end);
        const str = slice.toString('latin1');
        CARD_RE.lastIndex = 0;
        const m = CARD_RE.exec(str);
        if (m && m.index === 0 && m[0].length === str.length) {
          matches.push([i, end]);
          i = end;
          continue;
        }
      }
    }
    i++;
  }
  return matches;
}

function isAsciiWordByte(b) {
  return (b >= 65 && b <= 90) || (b >= 97 && b <= 122) || (b >= 48 && b <= 57) || b === 95;
}

function findCardEnd(buf, start) {
  // Check word boundary at start
  if (start > 0) {
    if (isAsciiWordByte(buf[start - 1])) return -1;
  }
  let i = start;
  let digitCount = 0;
  let lastWasSep = false;
  while (i < buf.length && digitCount < 16) {
    const b = buf[i];
    if (b >= 48 && b <= 57) {
      digitCount++;
      lastWasSep = false;
      i++;
    } else if ((b === 45 || b === 32) && !lastWasSep && digitCount > 0 && digitCount % 4 === 0) {
      lastWasSep = true;
      i++;
    } else break;
  }
  if (digitCount === 16) {
    if (i === buf.length) return i;
    if (!isAsciiWordByte(buf[i])) return i;
  }
  return -1;
}

function buildOutput(buf, matches, replacement) {
  if (matches.length === 0) return buf;
  const chunks = [];
  let lastEnd = 0;
  for (const [start, end] of matches) {
    if (start > lastEnd) chunks.push(buf.subarray(lastEnd, start));
    chunks.push(replacement);
    lastEnd = end;
  }
  if (lastEnd < buf.length) chunks.push(buf.subarray(lastEnd));
  return Buffer.concat(chunks);
}

readInput().then(({ data, outFile }) => {
  const result = redact(data);
  if (outFile) {
    fs.writeFileSync(outFile, result);
  } else {
    process.stdout.write(result);
  }
}).catch(err => {
  console.error(err);
  process.exit(1);
});