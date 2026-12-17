import { marked } from 'marked';
import DOMPurify from 'dompurify';


const MARKED_OPTIONS = {
  gfm: true,
  breaks: true,
  headerIds: false,
  mangle: false
};

const SANITIZE_OPTIONS = {
  ADD_ATTR: ['target', 'rel', 'loading', 'referrerpolicy'],
  FORBID_TAGS: ['style', 'script', 'iframe', 'object', 'embed', 'form', 'input', 'textarea', 'select', 'button', 'link', 'meta'],
  FORBID_ATTR: [ 'style' ]
};

const hookedPurifiers = new WeakSet();


function getPurifier() {
  if (!DOMPurify) {
    return null;
  }
  if (typeof DOMPurify.sanitize === 'function') {
    return DOMPurify;
  }
  if (typeof DOMPurify === 'function' && typeof window !== 'undefined') {
    const createPurifier = DOMPurify;
    return createPurifier(window);
  }
  return null;
}


function ensureLinkHardening(purifier) {
  if (!purifier || hookedPurifiers.has(purifier)) {
    return;
  }
  hookedPurifiers.add(purifier);

  purifier.addHook('afterSanitizeAttributes', node => {
    if (node.tagName === 'A' && node.getAttribute('href')) {
      node.setAttribute('target', '_blank');
      node.setAttribute('rel', 'noopener noreferrer');
    }
    if (node.tagName === 'IMG') {
      node.setAttribute('loading', 'lazy');
      node.setAttribute('referrerpolicy', 'no-referrer');
    }
  });
}


/**
 * Renders markdown into sanitized HTML. Images are allowed so photo/media
 * references can be embedded later.
 * @param {string} text
 * @returns {string}
 */
export function renderMarkdown(text) {
  const source = text === null || text === undefined ? '' : String(text);
  if (!source.trim()) {
    return '';
  }

  const rawHtml = marked.parse(source, MARKED_OPTIONS);
  const purifier = getPurifier();
  if (!purifier) {
    return '';
  }

  ensureLinkHardening(purifier);
  return purifier.sanitize(rawHtml, SANITIZE_OPTIONS);
}


export default renderMarkdown;
