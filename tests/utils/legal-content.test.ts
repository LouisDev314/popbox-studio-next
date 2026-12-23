import { describe, expect, it } from 'vitest';
import { parseLegalContent } from '@/utils/legal-content';

describe('parseLegalContent', () => {
  it('turns the admin text convention into headings, paragraphs, lists and separators', () => {
    const content = [
      '1. Overview',
      '',
      'Welcome to PopBox Studio. By using the site you agree to these Terms.',
      '',
      '---',
      '',
      '2. Use of Our Services',
      '',
      'You must not:',
      '- violate any applicable laws',
      '- use the website for fraud',
      '',
      'Information You Provide',
      '',
      'We may collect:',
      '- name',
    ].join('\n');

    expect(parseLegalContent(content)).toEqual([
      { type: 'heading', level: 2, text: '1. Overview' },
      { type: 'paragraph', lines: ['Welcome to PopBox Studio. By using the site you agree to these Terms.'] },
      { type: 'separator' },
      { type: 'heading', level: 2, text: '2. Use of Our Services' },
      { type: 'paragraph', lines: ['You must not:'] },
      { type: 'list', items: ['violate any applicable laws', 'use the website for fraud'] },
      { type: 'heading', level: 3, text: 'Information You Provide' },
      { type: 'paragraph', lines: ['We may collect:'] },
      { type: 'list', items: ['name'] },
    ]);
  });

  it('keeps short sentences, emails and links as paragraphs', () => {
    expect(parseLegalContent('Kuji items are random draw and final sale.\n\nca.support@popboxstudio.com\n\nwww.popboxstudio.com'))
      .toEqual([
        { type: 'paragraph', lines: ['Kuji items are random draw and final sale.'] },
        { type: 'paragraph', lines: ['ca.support@popboxstudio.com'] },
        { type: 'paragraph', lines: ['www.popboxstudio.com'] },
      ]);
  });

  it('understands markdown headings and Windows line endings', () => {
    expect(parseLegalContent('## Refunds\r\n\r\n- one\r\n- two')).toEqual([
      { type: 'heading', level: 2, text: 'Refunds' },
      { type: 'list', items: ['one', 'two'] },
    ]);
  });
});
