export const NOTES_VERSION = 1;
export const MAX_NOTE_SECTIONS = 200;
export const MAX_NOTE_TITLE_LENGTH = 200;
export const MAX_NOTE_TEXT_LENGTH = 100000;
export const MAX_NOTE_ATTACHMENTS = 20;


function parseJson(value) {
  if (typeof value !== 'string') {
    return value;
  }

  const text = value.trim();
  if (!text) {
    return null;
  }

  try {
    return JSON.parse(text);
  } catch (e) {
    return null;
  }
}


function normalizePointIndex(value) {
  let number = NaN;
  if (typeof value === 'number') {
    number = value;
  } else if (typeof value === 'string' && value.trim() !== '') {
    number = Number(value);
  }
  return Number.isInteger(number) && number >= 0 ? number : null;
}


function normalizeTime(value) {
  if (typeof value !== 'string') {
    return null;
  }
  const text = value.trim();
  return text ? text.slice(0, 32) : null;
}


function normalizeText(value) {
  if (value === null || value === undefined) {
    return '';
  }
  return typeof value === 'string' ? value : String(value);
}


function normalizeAttachment(attachment) {
  if (typeof attachment === 'string') {
    const text = attachment.trim();
    return text ? text.slice(0, 2000) : null;
  }

  if (!attachment || typeof attachment !== 'object' || Array.isArray(attachment)) {
    return null;
  }

  const normalized = {};
  Object.keys(attachment).forEach(key => {
    const value = attachment[key];
    if (value === null ||
      typeof value === 'string' ||
      typeof value === 'number' ||
      typeof value === 'boolean'
    ) {
      normalized[key] = typeof value === 'string' ? value.slice(0, 2000) : value;
    }
  });

  return Object.keys(normalized).length ? normalized : null;
}


/**
 * Tolerant parser for the stored notes JSON. Returns a v1 object with sections.
 * Missing/invalid values become an empty notes object.
 * @param {*} value
 * @returns {{version: number, sections: Array<object>}}
 */
export function parseNotes(value) {
  const parsed = parseJson(value);
  if (!parsed || typeof parsed !== 'object') {
    return { version: NOTES_VERSION, sections: [] };
  }

  let rawSections = [];
  if (Array.isArray(parsed)) {
    rawSections = parsed;
  } else if (Array.isArray(parsed.sections)) {
    rawSections = parsed.sections;
  }

  const usedIds = {};
  const sections = [];
  rawSections.slice(0, MAX_NOTE_SECTIONS).forEach((rawSection, index) => {
    if (!rawSection || typeof rawSection !== 'object' || Array.isArray(rawSection)) {
      return;
    }

    let id = `note-${index + 1}`;
    if (typeof rawSection.id === 'string' && rawSection.id.trim()) {
      id = rawSection.id.trim().slice(0, 100);
    }
    if (usedIds[id]) {
      id = `${id}-${index + 1}`;
    }
    usedIds[id] = true;

    const attachments = Array.isArray(rawSection.attachments)
      ? rawSection.attachments
        .map(normalizeAttachment)
        .filter(Boolean)
        .slice(0, MAX_NOTE_ATTACHMENTS)
      : [];

    sections.push({
      id,
      pointIndex: normalizePointIndex(rawSection.pointIndex),
      time: normalizeTime(rawSection.time),
      title: normalizeText(rawSection.title),
      text: normalizeText(rawSection.text),
      attachments
    });
  });

  return { version: NOTES_VERSION, sections };
}


/**
 * Builds the flat text fields shown and filtered in the flight list columns.
 * @param {*} notes
 * @returns {{noteCount: number, noteTitles: string, notesText: string}}
 */
export function getNotesListSummary(notes) {
  const parsed = parseNotes(notes);
  const titles = [];
  const blocks = [];

  parsed.sections.forEach(section => {
    const title = section.title.trim();
    const text = section.text.trim();
    if (title) {
      titles.push(title);
    }
    if (title && text) {
      blocks.push(`${title}\n${text}`);
    } else if (title) {
      blocks.push(title);
    } else if (text) {
      blocks.push(text);
    }
  });

  return {
    noteCount: parsed.sections.length,
    noteTitles: titles.join('\n'),
    notesText: blocks.join('\n\n'),
    noteTitlesList: titles,
    noteTextsList: blocks
  };
}


/**
 * Checks the raw notes value for structural problems and size limits.
 * @param {*} value
 * @returns {string|null} - validation error or null when valid
 */
export function validateNotes(value) {
  if (value === null || value === undefined) {
    return null;
  }

  let parsed = value;
  if (typeof value === 'string') {
    if (!value.trim()) {
      return null;
    }
    try {
      parsed = JSON.parse(value);
    } catch (e) {
      return 'Notes format is invalid.';
    }
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return 'Notes must be an object.';
  }

  if (parsed.sections !== undefined && !Array.isArray(parsed.sections)) {
    return 'Notes sections must be a list.';
  }

  const sections = parsed.sections || [];
  if (sections.length > MAX_NOTE_SECTIONS) {
    return `In-flight notes cannot have more than ${MAX_NOTE_SECTIONS} sections.`;
  }

  for (let i = 0; i < sections.length; i++) {
    const section = sections[i];
    if (!section || typeof section !== 'object' || Array.isArray(section)) {
      return 'Each note section must be an object.';
    }

    if (normalizeText(section.title).length > MAX_NOTE_TITLE_LENGTH) {
      return `Note title exceeds maximum length ${MAX_NOTE_TITLE_LENGTH} characters.`;
    }
    if (normalizeText(section.text).length > MAX_NOTE_TEXT_LENGTH) {
      return `Note text exceeds maximum length ${MAX_NOTE_TEXT_LENGTH} characters.`;
    }
    if (section.attachments !== undefined && !Array.isArray(section.attachments)) {
      return 'Note attachments must be a list.';
    }
    if (Array.isArray(section.attachments) && section.attachments.length > MAX_NOTE_ATTACHMENTS) {
      return `A note cannot have more than ${MAX_NOTE_ATTACHMENTS} attachments.`;
    }
    if (section.pointIndex !== undefined && section.pointIndex !== null) {
      const pointIndex = normalizePointIndex(section.pointIndex);
      if (pointIndex === null || String(section.pointIndex).trim() !== String(pointIndex)) {
        return 'Note point index must be a non-negative integer.';
      }
    }
  }

  return null;
}


/**
 * Normalizes notes for storage, dropping completely empty sections.
 * @param {*} value
 * @returns {{version: number, sections: Array<object>}}
 */
export function serializeNotes(value) {
  const parsed = parseNotes(value);
  return {
    version: NOTES_VERSION,
    sections: parsed.sections.filter(section => (
      section.title.trim() ||
      section.text.trim() ||
      section.attachments.length
    ))
  };
}


/**
 * @returns {string} - unique client-side note section id
 */
export function createNoteId() {
  return `note-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}


/**
 * @param {object} [values]
 * @returns {object} - new normalized note section
 */
export function createNoteSection(values = {}) {
  return {
    id: typeof values.id === 'string' && values.id.trim() ? values.id.trim() : createNoteId(),
    pointIndex: normalizePointIndex(values.pointIndex),
    time: normalizeTime(values.time),
    title: normalizeText(values.title),
    text: normalizeText(values.text),
    attachments: Array.isArray(values.attachments)
      ? values.attachments.map(normalizeAttachment).filter(Boolean).slice(0, MAX_NOTE_ATTACHMENTS)
      : []
  };
}


/**
 * Appends a section to notes and returns a new notes object.
 * @param {*} notes
 * @param {object} section
 * @returns {{version: number, sections: Array<object>}}
 */
export function addNoteSection(notes, section) {
  const parsed = parseNotes(notes);
  return {
    version: NOTES_VERSION,
    sections: parsed.sections.concat(section)
  };
}


/**
 * Orders anchored notes by their track point while keeping custom (unanchored)
 * notes at their current list positions, so they can be moved freely.
 * @param {*} notes
 * @returns {{version: number, sections: Array<object>}}
 */
export function sortNotesByTrackTime(notes) {
  const parsed = parseNotes(notes);
  const customSections = parsed.sections.filter(section => section.pointIndex === null);
  const anchoredSections = parsed.sections
    .map((section, index) => ({ section, index }))
    .filter(item => item.section.pointIndex !== null)
    .sort((a, b) => {
      if (a.section.pointIndex !== b.section.pointIndex) {
        return a.section.pointIndex - b.section.pointIndex;
      }
      const timeOrder = (a.section.time || '').localeCompare(b.section.time || '');
      if (timeOrder !== 0) {
        return timeOrder;
      }
      return a.index - b.index;
    })
    .map(item => item.section);

  let anchoredIndex = 0;
  let customIndex = 0;
  const sections = parsed.sections.map(section => {
    if (section.pointIndex === null) {
      const nextCustom = customSections[customIndex];
      customIndex++;
      return nextCustom;
    }
    const nextAnchored = anchoredSections[anchoredIndex];
    anchoredIndex++;
    return nextAnchored;
  });

  return { version: NOTES_VERSION, sections };
}


/**
 * Moves a note to another list position (drag-and-drop reorder). Anchored
 * notes stay sorted by track time, so moving a custom note across them
 * re-slots it around them.
 * @param {*} notes
 * @param {string} sectionId
 * @param {number} targetIndex
 * @returns {{version: number, sections: Array<object>}}
 */
export function reorderNoteSection(notes, sectionId, targetIndex) {
  const ordered = sortNotesByTrackTime(notes);
  const fromIndex = ordered.sections.findIndex(section => section.id === sectionId);
  if (fromIndex === -1 ||
    !Number.isInteger(targetIndex) ||
    targetIndex < 0 ||
    targetIndex >= ordered.sections.length ||
    targetIndex === fromIndex
  ) {
    return ordered;
  }

  const sections = ordered.sections.slice();
  const moved = sections.splice(fromIndex, 1)[0];
  sections.splice(targetIndex, 0, moved);
  return sortNotesByTrackTime({ version: NOTES_VERSION, sections });
}


/**
 * Removes a note section.
 * @param {*} notes
 * @param {string} sectionId
 * @returns {{version: number, sections: Array<object>}}
 */
export function removeNoteSection(notes, sectionId) {
  const ordered = sortNotesByTrackTime(notes);
  return sortNotesByTrackTime({
    version: NOTES_VERSION,
    sections: ordered.sections.filter(section => section.id !== sectionId)
  });
}


/**
 * Media ids referenced by a note's attachments. Only plain media-id strings
 * represent linked media; legacy attachment objects are ignored here.
 * @param {Array<*>} attachments
 * @returns {Array<string>}
 */
export function getNoteAttachmentMediaIds(attachments) {
  if (!Array.isArray(attachments)) {
    return [];
  }
  return attachments.filter(attachment => typeof attachment === 'string' && attachment.trim());
}


/**
 * Finds ordered notes whose attachments include the media id.
 * @param {*} notes
 * @param {number|string} mediaId
 * @returns {Array<{id: string, number: number, title: string}>}
 */
export function getNotesForMedia(notes, mediaId) {
  const targetId = String(mediaId);
  const ordered = sortNotesByTrackTime(parseNotes(notes));
  const matches = [];
  ordered.sections.forEach((section, index) => {
    if (getNoteAttachmentMediaIds(section.attachments).some(id => id === targetId)) {
      matches.push({
        id: section.id,
        number: index + 1,
        title: section.title
      });
    }
  });
  return matches;
}


/**
 * Removes a media id from all note attachment lists.
 * @param {*} notes
 * @param {number|string} mediaId
 * @returns {{version: number, sections: Array<object>}}
 */
export function removeMediaFromNoteAttachments(notes, mediaId) {
  const parsed = parseNotes(notes);
  const targetId = String(mediaId);
  return {
    version: NOTES_VERSION,
    sections: parsed.sections.map(section => {
      const attachments = section.attachments.filter(attachment => (
        !(typeof attachment === 'string' && attachment === targetId)
      ));
      if (attachments.length === section.attachments.length) {
        return section;
      }
      return Object.assign({}, section, { attachments });
    })
  };
}


/**
 * Updates one note section while keeping its id, anchor and attachments.
 * @param {*} notes
 * @param {string} sectionId
 * @param {object} changes
 * @returns {{version: number, sections: Array<object>}}
 */
export function updateNoteSection(notes, sectionId, changes) {
  const parsed = parseNotes(notes);
  const sections = parsed.sections.map(section => {
    if (section.id !== sectionId) {
      return section;
    }
    return createNoteSection(Object.assign({}, section, changes, { id: section.id }));
  });
  return {
    version: NOTES_VERSION,
    sections
  };
}
