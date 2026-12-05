/**
 * Adds an "Imported from ..." line to remarks without overwriting existing
 * remarks or adding the same attribution twice.
 * @param {string} remarks
 * @param {string} source
 * @returns {string}
 */
export function addProposalAttribution(remarks, source) {
  const line = `Imported from ${source}`;
  const current = (remarks || '').trim();

  if (!current) {
    return line;
  }

  const hasLine = current.split('\n').some(row => row.trim() === line);
  return hasLine ? current : `${current}\n${line}`;
}
