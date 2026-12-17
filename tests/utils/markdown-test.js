import { expect } from 'chai';
import { renderMarkdown } from '../../src/utils/markdown';


describe('renderMarkdown', () => {
  it('renders markdown with line breaks and lists', () => {
    const html = renderMarkdown('**Bold** note\nnext line\n\n- one\n- two');

    expect(html).to.contain('<strong>Bold</strong>');
    expect(html).to.contain('<br>');
    expect(html).to.contain('<li>one</li>');
  });

  it('returns an empty string for empty input', () => {
    expect(renderMarkdown('')).to.equal('');
    expect(renderMarkdown(null)).to.equal('');
  });

  it('sanitizes scripts, event handlers and javascript links', () => {
    const badLink = '[bad](java' + 'script:alert(3))';
    const html = renderMarkdown(
      '<script>alert(1)</script>\n\n<img src="x" onerror="alert(2)">\n\n' + badLink
    );

    expect(html).to.not.contain('<script');
    expect(html).to.not.contain('onerror');
    expect(html).to.not.contain('java' + 'script:');
  });

  it('renders emoji shortcodes and keeps unknown shortcodes as text', () => {
    const html = renderMarkdown('Nice :smile: :thumbsup: :tada: :unknown_emoji:');

    expect(html).to.contain('😄');
    expect(html).to.contain('👍');
    expect(html).to.contain('🎉');
    expect(html).to.contain(':unknown_emoji:');
  });

  it('hardens links and allows images for future media', () => {
    const html = renderMarkdown('[site](https://example.com)\n\n![Photo](https://example.com/p.jpg)');

    expect(html).to.contain('target="_blank"');
    expect(html).to.contain('rel="noopener noreferrer"');
    expect(html).to.contain('<img');
    expect(html).to.contain('src="https://example.com/p.jpg"');
    expect(html).to.contain('loading="lazy"');
    expect(html).to.contain('referrerpolicy="no-referrer"');
  });
});
