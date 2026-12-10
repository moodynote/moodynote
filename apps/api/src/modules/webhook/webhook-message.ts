import type { WebhookFormat } from '@moodynote/shared-types';
import { createHmac } from 'node:crypto';

type Named = { id: string; name: string };

type Place = { workspace: Named; board: { id: string; title: string } };

export type WebhookNews = Place & { occurredAt: string } & (
    | { event: 'board.updated'; changedCards: number }
    | {
        event: 'comment.created';
        cardId: string;
        comment: { id: string; author: Named; text: string };
      }
    | {
        event: 'mention.created';
        cardId: string;
        source: 'note' | 'comment';
        commentId: string | null;
        mentioned: Named;
        by: Named | null;
        excerpt: string;
      }
    | { event: 'webhook.test' }
  );

export const linkOf = (publicUrl: string, news: WebhookNews): string => {
  const boardUrl = `${publicUrl.replace(/\/+$/, '')}/w/${news.workspace.id}/b/${news.board.id}`;
  if (news.event === 'comment.created') return `${boardUrl}?focus=${news.cardId}&comments=1`;
  if (news.event === 'mention.created') {
    return `${boardUrl}?focus=${news.cardId}${news.source === 'comment' ? '&comments=1' : ''}`;
  }
  return boardUrl;
};

const formatCardCount = (count: number): string =>
  `${String(count)} ${count === 1 ? 'card' : 'cards'}`;

const sentenceOf = (news: WebhookNews, formatName: (text: string) => string): string => {
  const boardTitle = formatName(news.board.title);
  switch (news.event) {
    case 'board.updated':
      return `${formatCardCount(news.changedCards)} changed on ${boardTitle}`;
    case 'comment.created':
      return `${formatName(news.comment.author.name)} commented on ${boardTitle}`;
    case 'mention.created': {
      const who = news.by === null ? 'Someone' : formatName(news.by.name);
      return `${who} mentioned ${formatName(news.mentioned.name)} in a ${news.source} on ${boardTitle}`;
    }
    case 'webhook.test':
      return `This webhook is connected to ${formatName(news.workspace.name)}`;
  }
};

const excerptOf = (news: WebhookNews): string | null => {
  if (news.event === 'comment.created') return news.comment.text;
  if (news.event === 'mention.created') return news.excerpt;
  return null;
};

const escapeDiscordMarkdown = (text: string): string => text.replace(/[\\*_~`|>#[\]()-]/g, '\\$&');

const escapeSlackMarkup = (text: string): string =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export const messageOf = (
  format: WebhookFormat,
  news: WebhookNews,
  { publicUrl, deliveryId }: { publicUrl: string; deliveryId: string },
): Record<string, unknown> => {
  const link = linkOf(publicUrl, news);
  const excerpt = excerptOf(news);
  const quoteExcerpt = (escape: (text: string) => string) =>
    excerpt === null || excerpt === ''
      ? []
      : excerpt.split('\n').map((line) => `> ${escape(line)}`);

  if (format === 'discord') {
    const sentence = sentenceOf(news, (text) => `**${escapeDiscordMarkdown(text)}**`);
    return {
      content: [sentence, ...quoteExcerpt(escapeDiscordMarkdown), link].join('\n'),
      // An empty parse list keeps the text from pinging anyone, @everyone included.
      allowed_mentions: { parse: [] },
    };
  }

  if (format === 'slack') {
    const sentence = sentenceOf(news, (text) => `*${escapeSlackMarkup(text)}*`);
    return { text: [sentence, ...quoteExcerpt(escapeSlackMarkup), `<${link}|Open>`].join('\n') };
  }

  const { event, occurredAt, workspace, board, ...details } = news;
  return {
    id: deliveryId,
    event,
    occurredAt,
    url: link,
    workspace,
    board,
    ...details,
  };
};

export const signatureOf = (secret: string, body: Buffer): string =>
  `sha256=${createHmac('sha256', secret).update(body).digest('hex')}`;
