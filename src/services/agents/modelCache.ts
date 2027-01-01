// Some browsers reject single Cache API responses of several hundred MiB.
// Store large weights in the origin's private file system, keeping existing
// browser-cache installations readable. A failed write must fail installation.
export async function modelCache() {
  const cache = await caches.open('transformers-cache');
  let directory: FileSystemDirectoryHandle | undefined;
  try {
    const root = await navigator.storage.getDirectory();
    directory = await root.getDirectoryHandle('melani-models', { create: true });
  } catch {
    /* Cache API remains available where private files are disabled. */
  }
  const large = (key: string) => /\.onnx(?:_data)?(?:$|\?)/.test(key);
  const name = (key: string) => encodeURIComponent(key);
  let failed = false;
  return {
    async match(key: string) {
      if (directory && large(key)) {
        try {
          const file = await (await directory.getFileHandle(name(key))).getFile();
          if (file.size) return new Response(file, { headers: { 'content-length': String(file.size) } });
        } catch (error) {
          if (!(error instanceof DOMException && error.name === 'NotFoundError')) throw error;
        }
      }
      return cache.match(key);
    },
    async put(key: string, response: Response) {
      try {
        if (directory && large(key) && response.body) {
          const handle = await directory.getFileHandle(name(key), { create: true });
          if (handle.createWritable) {
            const writer = await handle.createWritable();
            await response.body.pipeTo(writer);
            const file = await handle.getFile();
            const expected = Number(response.headers.get('content-length'));
            if (file.size && (!expected || file.size === expected)) return;
            await directory.removeEntry(name(key));
            throw Error('Incomplete model file.');
          }
        }
        await cache.put(key, response);
        if (!(await cache.match(key))) throw Error('Missing cached model file.');
      } catch (error) {
        failed = true;
        throw error;
      }
    },
    verify() {
      if (failed) throw Error('Model installation incomplete. Check available device storage and download again.');
    },
  };
}
