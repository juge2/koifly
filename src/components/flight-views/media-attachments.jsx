import React from 'react';
import { arrayOf, bool, func, object, oneOfType, string } from 'prop-types';
import { isDirectMediaUrl } from '../../utils/media';


function findMedia(mediaList, id) {
  if (!Array.isArray(mediaList)) {
    return null;
  }
  const target = String(id);
  return mediaList.find(item => String(item.id) === target) || null;
}


function renderMediaIcon(type) {
  if (type === 'video') {
    return '▶';
  }
  if (type === 'photo') {
    return '▣';
  }
  return '▤';
}


export default function MediaAttachments({
  attachments,
  media,
  onOpenMedia,
  onRemove,
  canRemove
}) {
  if (!Array.isArray(attachments) || !attachments.length) {
    return null;
  }

  return (
    <div className='media-attachments'>
      {attachments.map((attachment, index) => {
        if (typeof attachment === 'string') {
          const item = findMedia(media, attachment);
          const title = item && item.title ? item.title : `Media #${attachment}`;
          const canPreview = Boolean(item && item.source === 'upload' && item.type === 'photo') ||
            Boolean(item && item.type === 'photo' && isDirectMediaUrl(item.externalUrl, 'photo'));
          const content = (
            <React.Fragment>
              {canPreview ? (
                <img
                  className='media-attachment-thumb'
                  src={item.url}
                  alt=''
                  loading='lazy'
                  referrerPolicy='no-referrer'
                />
              ) : (
                <span className='media-attachment-icon' aria-hidden='true'>
                  {renderMediaIcon(item ? item.type : 'file')}
                </span>
              )}
              <span className='media-attachment-title'>{title}</span>
            </React.Fragment>
          );

          return (
            <span className='media-attachment' key={`media-${attachment}-${index}`}>
              {item && onOpenMedia ? (
                <button
                  type='button'
                  className='media-attachment-open'
                  title={title}
                  onClick={() => onOpenMedia(item.id)}
                >
                  {content}
                </button>
              ) : (
                <span className='media-attachment-open x-static'>{content}</span>
              )}
              {canRemove && onRemove && (
                <button
                  type='button'
                  className='media-attachment-remove'
                  title='Remove attachment from note'
                  aria-label={`Remove attachment ${index + 1}`}
                  onClick={() => onRemove(index)}
                >
                  ×
                </button>
              )}
            </span>
          );
        }

        if (attachment && typeof attachment === 'object') {
          const url = typeof attachment.url === 'string' &&
            /^https?:\/\//i.test(attachment.url)
            ? attachment.url
            : null;
          const label = attachment.title || attachment.name || url || 'Attachment';
          const content = (
            <React.Fragment>
              <span className='media-attachment-icon' aria-hidden='true'>↗</span>
              <span className='media-attachment-title'>{String(label)}</span>
            </React.Fragment>
          );
          return (
            <span className='media-attachment' key={`legacy-${index}`}>
              {url ? (
                <a
                  className='media-attachment-open'
                  href={url}
                  target='_blank'
                  rel='noopener noreferrer'
                  title={url}
                >
                  {content}
                </a>
              ) : (
                <span className='media-attachment-open x-static'>{content}</span>
              )}
              {canRemove && onRemove && (
                <button
                  type='button'
                  className='media-attachment-remove'
                  title='Remove attachment from note'
                  aria-label={`Remove attachment ${index + 1}`}
                  onClick={() => onRemove(index)}
                >
                  ×
                </button>
              )}
            </span>
          );
        }

        return null;
      })}
    </div>
  );
}


MediaAttachments.defaultProps = {
  canRemove: false,
  media: null,
  onOpenMedia: null,
  onRemove: null
};

MediaAttachments.propTypes = {
  attachments: arrayOf(oneOfType([string, object])).isRequired,
  canRemove: bool,
  media: arrayOf(object),
  onOpenMedia: func,
  onRemove: func
};
