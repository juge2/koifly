function copyWithTextarea(text) {
  if (typeof document === 'undefined' || !document.body) {
    return false;
  }

  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    const copied = document.execCommand && document.execCommand('copy');
    document.body.removeChild(textarea);
    return Boolean(copied);
  } catch (e) {
    return false;
  }
}


/**
 * Copies text to the clipboard, falling back to a temporary textarea on
 * browsers without the async clipboard API.
 * @param {string} text
 * @returns {Promise.<boolean>}
 */
export function copyTextToClipboard(text) {
  if (!text) {
    return Promise.resolve(false);
  }

  if (typeof navigator !== 'undefined' && navigator.clipboard &&
    typeof navigator.clipboard.writeText === 'function'
  ) {
    return navigator.clipboard.writeText(text)
      .then(() => true)
      .catch(() => copyWithTextarea(text));
  }

  return Promise.resolve(copyWithTextarea(text));
}

export default copyTextToClipboard;
