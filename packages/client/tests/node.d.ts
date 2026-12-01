/** The few parts of Node the tests read files with: the game's own code has none of it. */
declare module 'node:fs' {
  export function readFileSync(path: string): Uint8Array<ArrayBuffer>;
  export function readdirSync(path: string): string[];
}
declare module 'node:url' {
  export function fileURLToPath(url: URL): string;
}
declare module 'node:zlib' {
  export function inflateRawSync(data: Uint8Array): Uint8Array<ArrayBuffer>;
}
