import { createHmac } from 'node:crypto';
import { linkOf, messageOf, signatureOf, type WebhookNews } from './webhook-message';

const PLACE = {
  occurredAt: '2026-12-03T10:00:00.000Z',
  workspace: { id: 'ws-1', name: 'Studio' },
  board: { id: 'b-1', title: 'Spring *launch*' },
};

const comment: WebhookNews = {
  ...PLACE,
  event: 'comment.created',
  cardId: 'card-1',
  comment: { id: 'c-1', author: { id: 'u-1', name: 'Ada' }, text: 'Too dark?\n@everyone look' },
};

const mention: WebhookNews = {
  ...PLACE,
  event: 'mention.created',
  cardId: 'card-2',
  source: 'note',
  commentId: null,
  mentioned: { id: 'u-2', name: 'Bo <Ops>' },
  by: { id: 'u-1', name: 'Ada' },
  excerpt: 'Ask Bo',
};

const options = { publicUrl: 'https://notes.example/', deliveryId: 'd-1' };

describe('where a webhook message leads', () => {
  it('opens the board, or the card with its comments when a comment is the news', () => {
    expect(linkOf(options.publicUrl, { ...PLACE, event: 'board.updated', changedCards: 3 })).toBe(
      'https://notes.example/w/ws-1/b/b-1',
    );
    expect(linkOf(options.publicUrl, comment)).toBe(
      'https://notes.example/w/ws-1/b/b-1?focus=card-1&comments=1',
    );
    expect(linkOf(options.publicUrl, mention)).toBe(
      'https://notes.example/w/ws-1/b/b-1?focus=card-2',
    );
  });
});

describe('a webhook message', () => {
  it('is a JSON event with every name it needs, for an automation', () => {
    expect(messageOf('json', comment, options)).toEqual({
      id: 'd-1',
      event: 'comment.created',
      occurredAt: PLACE.occurredAt,
      url: 'https://notes.example/w/ws-1/b/b-1?focus=card-1&comments=1',
      workspace: PLACE.workspace,
      board: PLACE.board,
      cardId: 'card-1',
      comment: comment.comment,
    });
  });

  it('is Discord text whose names are not formatting, and that pings nobody', () => {
    const message = messageOf('discord', comment, options);
    expect(message).toEqual({
      content: [
        '**Ada** commented on **Spring \\*launch\\***',
        '> Too dark?',
        '> @everyone look',
        'https://notes.example/w/ws-1/b/b-1?focus=card-1&comments=1',
      ].join('\n'),
      allowed_mentions: { parse: [] },
    });
  });

  it('is Slack text with its markup escaped and a link to open', () => {
    expect(messageOf('slack', mention, options)).toEqual({
      text: [
        '*Ada* mentioned *Bo &lt;Ops&gt;* in a note on *Spring *launch**',
        '> Ask Bo',
        '<https://notes.example/w/ws-1/b/b-1?focus=card-2|Open>',
      ].join('\n'),
    });
  });

  it('counts the cards a board changed', () => {
    const news: WebhookNews = { ...PLACE, event: 'board.updated', changedCards: 1 };
    expect(messageOf('slack', news, options)).toEqual({
      text: '1 card changed on *Spring *launch**\n<https://notes.example/w/ws-1/b/b-1|Open>',
    });
  });
});

describe('the signature of a webhook message', () => {
  it('is the HMAC-SHA256 of the body under the secret, in hex', () => {
    const body = Buffer.from('{"event":"comment.created"}');
    expect(signatureOf('secret', body)).toBe(
      `sha256=${createHmac('sha256', 'secret').update(body).digest('hex')}`,
    );
  });
});
