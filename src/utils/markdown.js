import { marked } from 'marked';
import DOMPurify from 'dompurify';
import emojiLibrary from 'emojilib/emojis.json';


const MARKED_OPTIONS = {
  gfm: true,
  breaks: true,
  headerIds: false,
  mangle: false
};

const EMOJI_SHORTCODE = /^[-+\w]+$/;

function createEmojiMap() {
  const emojis = {};

  Object.keys(emojiLibrary).forEach(name => {
    const entry = emojiLibrary[name];
    if (!entry || !entry.char) {
      return;
    }
    emojis[name] = entry.char;
    (entry.keywords || []).forEach(keyword => {
      if (EMOJI_SHORTCODE.test(keyword) && !emojis[keyword]) {
        emojis[keyword] = entry.char;
      }
    });
  });

  return emojis;
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function createEmojiExtension() {
  const emojis = createEmojiMap();
  const names = Object.keys(emojis).map(escapeRegExp).join('|');
  const emojiRegex = new RegExp(`:(${names}):`);
  const tokenizerRule = new RegExp(`^${emojiRegex.source}`);

  return {
    name: 'emoji',
    level: 'inline',
    start(src) {
      const match = src.match(emojiRegex);
      return match ? match.index : undefined;
    },
    tokenizer(src) {
      const match = tokenizerRule.exec(src);
      if (!match) {
        return undefined;
      }
      const emoji = emojis[match[1]];
      if (!emoji) {
        return undefined;
      }
      return {
        type: 'emoji',
        raw: match[0],
        name: match[1],
        emoji
      };
    },
    renderer(token) {
      return token.emoji;
    }
  };
}

marked.use({
  extensions: [ createEmojiExtension() ]
});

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
