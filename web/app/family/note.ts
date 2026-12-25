type Note = { what: 'repeat' | 'failed' | 'tunnel' | 'reload' | 'record' | 'gift'; service?: string; seconds?: number; error?: string };

/**
 * Tells scripts/nym-report.mjs why a visit struggled. It is an event inside this page: nothing is printed, saved or sent.
 * Pass only what the Nym library said or an error's name. Never pass an address, key, PIN, receipt code, amount or request body.
 */
export function note(detail: Note) { window.dispatchEvent(new CustomEvent('aegis-note', { detail })); }
/** Only the error's kind. The text of an error can hold a wallet address. */
export const kindOf = (error: unknown) => `${(error as Error)?.name} ${(error as { code?: unknown })?.code ?? ''}`.trim();
export const textOf = (error: unknown) => String((error as Error | undefined)?.message ?? error);
