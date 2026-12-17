import "server-only";

/** The server's clock, read once per request (kept out of components so rendering stays pure). */
export const serverNow = () => Date.now();
