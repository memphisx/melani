// Version 1: a fresh 4 MiB UTF-8 buffer. The host never exposes JS callbacks to the module.
export async function runModule(encoded: string, input: string) {
  const bytes = Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0));
  const module = await WebAssembly.compile(bytes);
  const imports = WebAssembly.Module.imports(module);
  if (
    imports.length !== 1 ||
    imports[0]?.kind !== 'memory' ||
    imports[0].module !== 'melani' ||
    imports[0].name !== 'memory'
  )
    throw Error('Expected only melani.memory.');
  const memory = new WebAssembly.Memory({ initial: 64, maximum: 64 });
  const instance = await WebAssembly.instantiate(module, { melani: { memory } });
  const fn = instance.exports.transform;
  if (typeof fn !== 'function') throw Error('Missing transform export.');
  const data = new TextEncoder().encode(input);
  const buffer = new Uint8Array(memory.buffer);
  if (data.length > buffer.length) throw Error('Plugin input exceeds 4 MiB.');
  buffer.set(data);
  const length = fn(data.length);
  if (!Number.isInteger(length) || length < 0 || length > buffer.length) throw Error('Invalid plugin output length.');
  const result = new TextDecoder('utf-8', { fatal: true }).decode(buffer.subarray(0, length));
  if (result.length > 2000000) throw Error('Generated draft is too large.');
  return result;
}
