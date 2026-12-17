import { expect } from 'chai';
import { applyMarkdownFormat } from '../../src/utils/markdown-format';


describe('applyMarkdownFormat', () => {
  it('wraps selected text and inserts placeholders for bold, italic and inline code', () => {
    const selected = applyMarkdownFormat('hello world', 6, 11, 'bold');
    expect(selected.text).to.equal('hello **world**');
    expect(selected.selectionStart).to.equal(8);
    expect(selected.selectionEnd).to.equal(13);

    const placeholder = applyMarkdownFormat('', 0, 0, 'italic');
    expect(placeholder.text).to.equal('*italic text*');
    expect(placeholder.selectionStart).to.equal(1);
    expect(placeholder.selectionEnd).to.equal(12);

    const inlineCode = applyMarkdownFormat('use x here', 4, 5, 'code');
    expect(inlineCode.text).to.equal('use `x` here');
  });

  it('uses a fenced block for multi-line code', () => {
    const result = applyMarkdownFormat('a\nb', 0, 3, 'code');
    expect(result.text).to.equal('```\na\nb\n```');
    expect(result.selectionStart).to.equal(4);
    expect(result.selectionEnd).to.equal(7);
  });

  it('creates markdown links with an editable URL or label', () => {
    const withSelection = applyMarkdownFormat('visit site', 6, 10, 'link');
    expect(withSelection.text).to.equal('visit [site](https://)');
    expect(withSelection.text.slice(withSelection.selectionStart, withSelection.selectionEnd))
      .to.equal('https://');

    const empty = applyMarkdownFormat('', 0, 0, 'link');
    expect(empty.text).to.equal('[link text](https://)');
    expect(empty.text.slice(empty.selectionStart, empty.selectionEnd)).to.equal('link text');
  });

  it('prefixes and toggles headings', () => {
    const added = applyMarkdownFormat('Title', 2, 2, 'heading');
    expect(added.text).to.equal('## Title');
    expect(added.selectionStart).to.equal(5);

    const removed = applyMarkdownFormat('## Title', 5, 5, 'heading');
    expect(removed.text).to.equal('Title');
    expect(removed.selectionStart).to.equal(2);
  });

  it('prefixes and toggles bullet, numbered and quote lines', () => {
    expect(applyMarkdownFormat('one\ntwo', 0, 7, 'bulletList').text)
      .to.equal('- one\n- two');
    expect(applyMarkdownFormat('- one\n- two', 0, 10, 'bulletList').text)
      .to.equal('one\ntwo');

    expect(applyMarkdownFormat('one\ntwo', 0, 7, 'numberedList').text)
      .to.equal('1. one\n2. two');
    expect(applyMarkdownFormat('1. one\n2. two', 0, 12, 'numberedList').text)
      .to.equal('one\ntwo');

    expect(applyMarkdownFormat('one\ntwo', 0, 7, 'quote').text)
      .to.equal('> one\n> two');
    expect(applyMarkdownFormat('> one\n> two', 0, 10, 'quote').text)
      .to.equal('one\ntwo');
  });
});
