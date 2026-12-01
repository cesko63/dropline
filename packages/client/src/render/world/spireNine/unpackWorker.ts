import { READ, type Files } from './unpack';

/** Reads one baked file beside the game and hands it over, or says what went wrong. */
self.onmessage = async (e: MessageEvent<[keyof Files, string]>) => {
  try {
    const [got, handed] = await READ[e.data[0]](e.data[1]);
    (self as unknown as Worker).postMessage({ got }, handed);
  } catch (error) {
    self.postMessage({ error: String(error) });
  }
};
