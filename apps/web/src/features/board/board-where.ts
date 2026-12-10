// The path holds the titles of the boards above, root first and nearest last.
export const formatBoardLocation = (workspaceName: string, path: readonly string[]): string =>
  [workspaceName, ...(path.length > 2 ? ['…', ...path.slice(-1)] : path)].join(' / ');
