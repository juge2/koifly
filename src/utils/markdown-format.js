function clampSelection(text, start, end) {
  const length = text.length;
  let safeStart = Number.isInteger(start) ? start : length;
  let safeEnd = Number.isInteger(end) ? end : safeStart;
  safeStart = Math.max(0, Math.min(length, safeStart));
  safeEnd = Math.max(0, Math.min(length, safeEnd));
  if (safeEnd < safeStart) {
    const swap = safeStart;
    safeStart = safeEnd;
    safeEnd = swap;
  }
  return { start: safeStart, end: safeEnd };
}


function wrapSelection(text, start, end, marker, placeholder) {
  const before = text.slice(0, start);
  const after = text.slice(end);
  const selection = text.slice(start, end);

  if (selection) {
    return {
      text: before + marker + selection + marker + after,
      selectionStart: start + marker.length,
      selectionEnd: end + marker.length
    };
  }

  const inserted = marker + placeholder + marker;
  return {
    text: before + inserted + after,
    selectionStart: start + marker.length,
    selectionEnd: start + marker.length + placeholder.length
  };
}


function applyLink(text, start, end) {
  const before = text.slice(0, start);
  const after = text.slice(end);
  const selection = text.slice(start, end);

  if (selection) {
    const inserted = `[${selection}](https://)`;
    const urlStart = start + selection.length + 3;
    return {
      text: before + inserted + after,
      selectionStart: urlStart,
      selectionEnd: urlStart + 'https://'.length
    };
  }

  const label = 'link text';
  const inserted = `[${label}](https://)`;
  return {
    text: before + inserted + after,
    selectionStart: start + 1,
    selectionEnd: start + 1 + label.length
  };
}


function applyCode(text, start, end) {
  const selection = text.slice(start, end);
  if (selection.indexOf('\n') !== -1) {
    const before = text.slice(0, start);
    const after = text.slice(end);
    const inserted = '```\n' + selection + '\n```';
    return {
      text: before + inserted + after,
      selectionStart: start + 4,
      selectionEnd: start + 4 + selection.length
    };
  }
  return wrapSelection(text, start, end, '`', 'code');
}


function getLineBlock(text, start, end) {
  const firstLineStart = text.lastIndexOf('\n', Math.max(start - 1, 0)) + 1;
  let blockEnd;

  if (end > start && text.charAt(end - 1) === '\n') {
    blockEnd = end - 1;
  } else {
    blockEnd = text.indexOf('\n', Math.max(end, start));
    if (blockEnd === -1) {
      blockEnd = text.length;
    }
  }

  // When the cursor is on the empty line right after a newline, blockEnd can
  // be before firstLineStart. Treat it as an empty block at the cursor.
  if (blockEnd < firstLineStart) {
    blockEnd = firstLineStart;
  }

  return {
    start: firstLineStart,
    end: blockEnd,
    block: text.slice(firstLineStart, blockEnd)
  };
}


function applyLineFormat(text, start, end, format) {
  const lineBlock = getLineBlock(text, start, end);
  const lines = lineBlock.block.split('\n');
  let nonEmptyCount = 0;
  lines.forEach(line => {
    if (line.trim()) {
      nonEmptyCount++;
    }
  });

  const isTargetLine = (line, index) => (
    line.trim() ? true : (nonEmptyCount === 0 && index === 0)
  );

  const removePatterns = {
    heading: /^(\s*)#{1,6}\s+/,
    bulletList: /^(\s*)-\s+/,
    numberedList: /^(\s*)\d+\.\s+/,
    quote: /^(\s*)>\s+/
  };

  const targetLines = lines.filter((line, index) => isTargetLine(line, index));
  const allFormatted = targetLines.length > 0 &&
    targetLines.every(line => removePatterns[format].test(line));

  let numberedIndex = 0;
  const nextLines = lines.map((line, index) => {
    if (!isTargetLine(line, index)) {
      return line;
    }

    if (allFormatted) {
      return line.replace(removePatterns[format], '$1');
    }

    if (format === 'numberedList') {
      numberedIndex++;
      return line.replace(/^(\s*)/, `$1${numberedIndex}. `);
    }

    const prefixes = {
      heading: '## ',
      bulletList: '- ',
      quote: '> '
    };
    return line.replace(/^(\s*)/, `$1${prefixes[format]}`);
  });

  const nextBlock = nextLines.join('\n');
  const nextText = text.slice(0, lineBlock.start) + nextBlock + text.slice(lineBlock.end);
  const delta = nextBlock.length - lineBlock.block.length;

  if (start === end) {
    const cursor = Math.max(lineBlock.start, start + delta);
    return {
      text: nextText,
      selectionStart: cursor,
      selectionEnd: cursor
    };
  }

  return {
    text: nextText,
    selectionStart: lineBlock.start,
    selectionEnd: lineBlock.start + nextBlock.length
  };
}


/**
 * Applies one of the basic markdown formatting actions to a textarea value.
 * @param {string} text
 * @param {number} selectionStart
 * @param {number} selectionEnd
 * @param {string} format - bold|italic|heading|link|bulletList|numberedList|quote|code
 * @returns {{text: string, selectionStart: number, selectionEnd: number}}
 */
export function applyMarkdownFormat(text, selectionStart, selectionEnd, format) {
  const source = text === null || text === undefined ? '' : String(text);
  const selection = clampSelection(source, selectionStart, selectionEnd);
  const start = selection.start;
  const end = selection.end;

  switch (format) {
    case 'bold':
      return wrapSelection(source, start, end, '**', 'bold text');
    case 'italic':
      return wrapSelection(source, start, end, '*', 'italic text');
    case 'code':
      return applyCode(source, start, end);
    case 'link':
      return applyLink(source, start, end);
    case 'heading':
    case 'bulletList':
    case 'numberedList':
    case 'quote':
      return applyLineFormat(source, start, end, format);
    default:
      return { text: source, selectionStart: start, selectionEnd: end };
  }
}


export default applyMarkdownFormat;
