import { PublicClientApplication } from '@azure/msal-browser';

const graph = 'https://graph.microsoft.com/v1.0/';
const scopes = ['Files.Read'];
const limit = 32 * 1024 * 1024;
export interface DriveItem {
  id: string;
  name: string;
  folder?: object;
  size: number;
}
export function graphUrl(url: string) {
  if (!url.startsWith(graph + 'me/drive/') || new URL(url).origin !== 'https://graph.microsoft.com')
    throw Error('Unexpected folder address.');
  return url;
}
export const supported = (name: string) => /\.(md|markdown|mdx|txt|odt|docx|pptx)$/i.test(name);
export function prepare(clientId: string, redirectUri: string) {
  const app = new PublicClientApplication({
    auth: { clientId, redirectUri, authority: 'https://login.microsoftonline.com/common' },
    cache: { cacheLocation: 'memoryStorage' },
  });
  return app.initialize().then(() => async () => {
    const { account } = await app.loginPopup({ scopes, prompt: 'select_account' });
    if (!account) throw Error('Select a Microsoft account.');
    async function request(url: string, signal: AbortSignal) {
      const target = graphUrl(url);
      const { accessToken } = await app.acquireTokenSilent({ account: account!, scopes });
      const res = await fetch(target, {
        signal,
        redirect: 'error',
        credentials: 'omit',
        cache: 'no-store',
        headers: { Authorization: 'Bearer ' + accessToken },
      });
      if (!res.ok) throw Error('OneDrive request failed (' + res.status + '). Reconnect or try again.');
      return res.json();
    }
    return {
      async list(id: string, signal: AbortSignal, next?: string) {
        const body = await request(
          next ||
            graph +
              'me/drive/' +
              (id ? 'items/' + encodeURIComponent(id) : 'root') +
              '/children?$select=id,name,folder,size&$top=100',
          signal,
        );
        return {
          items: (body.value as DriveItem[]).filter((i) => i.folder || supported(i.name)),
          next: body['@odata.nextLink'] as string | undefined,
        };
      },
      async file(item: DriveItem, signal: AbortSignal) {
        const metadata = await request(graph + 'me/drive/items/' + encodeURIComponent(item.id), signal);
        if (!supported(metadata.name) || metadata.size > limit) throw Error('Choose a supported file under 32 MiB.');
        const url = new URL(metadata['@microsoft.graph.downloadUrl']);
        if (url.protocol !== 'https:') throw Error('Unexpected download address.');
        const res = await fetch(url, { signal, credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer' });
        if (!res.ok || !res.body) throw Error('Could not download the selected file.');
        const stream = res.body.getReader(),
          chunks: BlobPart[] = [];
        let size = 0;
        for (;;) {
          const part = await stream.read();
          if (part.done) break;
          size += part.value.byteLength;
          if (size > limit) {
            await stream.cancel();
            throw Error('File exceeds 32 MiB.');
          }
          chunks.push(part.value.slice());
        }
        return new File(chunks, metadata.name);
      },
    };
  });
}
