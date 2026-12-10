const removeControlCharacters = (name: string): string =>
  [...name]
    .filter((character) => {
      const code = character.codePointAt(0) ?? 0;
      return code >= 0x20 && code !== 0x7f;
    })
    .join('')
    .trim();

// Browsers read the RFC 6266 filename* first; the ASCII filename is for clients that do not.
export const contentDisposition = (kind: 'inline' | 'attachment', name: string | null): string => {
  const printableName = name === null ? '' : removeControlCharacters(name);
  if (printableName === '') return kind;

  const asciiName = printableName.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_');
  const encoded = encodeURIComponent(printableName).replace(
    /['()*]/g,
    (character) => `%${(character.codePointAt(0) ?? 0).toString(16).toUpperCase()}`,
  );
  return `${kind}; filename="${asciiName}"; filename*=UTF-8''${encoded}`;
};
