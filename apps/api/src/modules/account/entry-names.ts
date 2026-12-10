// eslint-disable-next-line no-control-regex
const UNSAFE_FILE_NAME_CHARACTERS = /[\u0000-\u001f\u007f<>:"/\\|?*]/g;

const MAX_NAME_CHARACTERS = 80;

export const safeName = (name: string | null | undefined, fallback: string): string => {
  const cleaned = (name ?? '')
    .replace(UNSAFE_FILE_NAME_CHARACTERS, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[. ]+$/, '');
  const truncated = [...cleaned].slice(0, MAX_NAME_CHARACTERS).join('').trim();
  if (truncated === '' || /^\.+$/.test(truncated)) return fallback;
  // Windows reserves these device names, whatever follows the dot.
  return /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(truncated) ? `${truncated}-` : truncated;
};

// Case-insensitive, as names are on Windows and macOS.
export class UniqueNames {
  private readonly taken = new Set<string>();

  take(name: string): string {
    const dotIndex = name.lastIndexOf('.');
    const [stem, extension] =
      dotIndex > 0 ? [name.slice(0, dotIndex), name.slice(dotIndex)] : [name, ''];
    let candidate = name;
    for (let count = 2; this.taken.has(candidate.toLowerCase()); count += 1) {
      candidate = `${stem} (${String(count)})${extension}`;
    }
    this.taken.add(candidate.toLowerCase());
    return candidate;
  }
}
