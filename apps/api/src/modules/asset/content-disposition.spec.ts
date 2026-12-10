import { contentDisposition } from './content-disposition';

describe('contentDisposition', () => {
  it('gives a plain name in both forms', () => {
    expect(contentDisposition('attachment', 'brief.pdf')).toBe(
      `attachment; filename="brief.pdf"; filename*=UTF-8''brief.pdf`,
    );
  });

  it('keeps a name outside ASCII whole in its encoded form', () => {
    expect(contentDisposition('inline', 'città 2.pdf')).toBe(
      `inline; filename="citt_ 2.pdf"; filename*=UTF-8''citt%C3%A0%202.pdf`,
    );
  });

  it('cannot be made to end the quoted string or the header', () => {
    const header = contentDisposition('attachment', 'a"b\\c\r\nSet-Cookie: x=1.zip');
    expect(header).not.toMatch(/[\r\n]/);
    expect(header).toContain(`filename="a_b_cSet-Cookie: x=1.zip"`);
    expect(header).toContain(`filename*=UTF-8''a%22b%5CcSet-Cookie%3A%20x%3D1.zip`);
  });

  it('is the bare kind for no name at all', () => {
    expect(contentDisposition('attachment', null)).toBe('attachment');
    expect(contentDisposition('attachment', ' \u0007 ')).toBe('attachment');
  });
});
