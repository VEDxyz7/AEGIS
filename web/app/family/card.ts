const pattern = /^#card=([0-9a-f]{64})$/i;

/** Takes the family's key out of the link and clears the address bar at once. The caller keeps it in memory only. */
export function takeCard(): string | undefined {
  const found = pattern.exec(location.hash);
  if (location.hash.startsWith('#card=')) history.replaceState(null, '', location.pathname);
  return found ? `0x${found[1]}` : undefined;
}
