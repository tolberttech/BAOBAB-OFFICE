/** Asks a ClamAV program next to the server whether a file holds a known virus. Files never leave our own machines for this. */
import { once } from 'node:events';
import { connect } from 'node:net';

export async function scan(address: string, bytes: AsyncIterable<Uint8Array>): Promise<string | null> {
  const [host, port] = [address.slice(0, address.lastIndexOf(':')), Number(address.slice(address.lastIndexOf(':') + 1))], socket = connect(port, host); socket.setTimeout(120_000, () => socket.destroy(new Error('The virus scanner did not answer.')));
  let answer = ''; socket.on('data', (d) => { answer += d.toString(); }); const ended = once(socket, 'close'); ended.catch(() => {}); let broken: Error | null = null; socket.on('error', (e) => { broken = e; });
  try {
    await once(socket, 'connect'); socket.write('zINSTREAM\0');
    for await (const b of bytes) { if (answer || socket.destroyed) break; for (let i = 0; i < b.length; i += 1 << 20) { const piece = b.subarray(i, i + (1 << 20)), length = Buffer.alloc(4); length.writeUInt32BE(piece.length); socket.write(length); if (!socket.write(piece)) await Promise.race([once(socket, 'drain'), ended]); } }
    if (!socket.destroyed) socket.write(Buffer.alloc(4)); await ended;
  } finally { socket.destroy(); }
  if (broken) throw broken; const found = /: (.+) FOUND/.exec(answer)?.[1]; if (found) return found;
  // Larger than the scanner accepts, or a broken scanner: that is not the same as a clean file.
  if (!/: OK/.test(answer)) throw new Error(`The virus scanner answered: ${answer.replace(/\0/g, '').slice(0, 200) || 'nothing'}`); return null;
}
