import type {
  AuthConfig,
  Collection,
  CollectionFolder,
  HttpRequestItem,
  ProjectData,
} from '../shared/types.js';

export function findFolderChain(
  folders: CollectionFolder[],
  requestId: string
): CollectionFolder[] {
  const chain: CollectionFolder[] = [];
  const walk = (list: CollectionFolder[]): boolean => {
    for (const f of list) {
      if (f.requests.some((r) => r.id === requestId)) {
        chain.push(f);
        return true;
      }
      if (walk(f.folders)) {
        chain.unshift(f);
        return true;
      }
    }
    return false;
  };
  walk(folders);
  return chain;
}

export function resolveEffectiveRequest(options: {
  project?: Pick<ProjectData, 'headers' | 'auth' | 'preRequestScript' | 'postResponseScript'>;
  collection?: Pick<Collection, 'headers' | 'auth' | 'preRequestScript' | 'postResponseScript' | 'folders'>;
  folderChain?: CollectionFolder[];
  folderAuth?: AuthConfig;
  request: HttpRequestItem;
}): {
  effectiveRequest: HttpRequestItem;
  inheritedAuth?: AuthConfig;
  preRequestScripts: string[];
  postResponseScripts: string[];
} {
  const chain =
    options.folderChain ??
    (options.collection ? findFolderChain(options.collection.folders, options.request.id) : []);

  const folderHeaders = chain.flatMap((f) => f.headers ?? []);
  const effectiveRequest: HttpRequestItem = {
    ...options.request,
    headers: [
      ...(options.project?.headers ?? []),
      ...(options.collection?.headers ?? []),
      ...folderHeaders,
      ...(options.request.headers ?? []),
    ],
  };

  const folderChainAuth = [...chain]
    .reverse()
    .find((f) => f.auth && f.auth.type !== 'inherit')?.auth;

  const inheritedAuth =
    options.folderAuth && options.folderAuth.type !== 'inherit'
      ? options.folderAuth
      : folderChainAuth
        ? folderChainAuth
        : options.collection?.auth && options.collection.auth.type !== 'inherit'
          ? options.collection.auth
          : options.project?.auth;

  const preRequestScripts = [
    options.project?.preRequestScript,
    options.collection?.preRequestScript,
    options.request.preRequestScript,
  ].filter((s): s is string => Boolean(s?.trim()));

  const postResponseScripts = [
    options.project?.postResponseScript,
    options.collection?.postResponseScript,
    options.request.postResponseScript,
  ].filter((s): s is string => Boolean(s?.trim()));

  return {
    effectiveRequest,
    inheritedAuth,
    preRequestScripts,
    postResponseScripts,
  };
}
