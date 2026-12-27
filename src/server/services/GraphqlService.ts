import { fetch as undiciFetch } from 'undici';
import type { KeyValuePair } from '../../shared/types.js';
import { BadRequestError } from '../errors/HttpError.js';
import { interpolateString } from '../variables.js';
import { projectService } from './ProjectService.js';

export class GraphqlService {
  async introspect(url: string, headers?: KeyValuePair[], folderPath?: string) {
    const vars = await projectService.resolveProjectVars(folderPath);
    const targetUrl = interpolateString(url.trim(), vars);
    const hdrs: Record<string, string> = { 'Content-Type': 'application/json' };
    for (const h of headers ?? []) {
      if (h.enabled && h.key.trim()) {
        hdrs[interpolateString(h.key.trim(), vars)] = interpolateString(h.value, vars);
      }
    }
    const query = `{ __schema { queryType { name } mutationType { name } types { name kind fields { name args { name } } } } }`;
    const res = await undiciFetch(targetUrl, {
      method: 'POST',
      headers: hdrs,
      body: JSON.stringify({ query }),
    });
    const json = (await res.json()) as {
      data?: {
        __schema?: {
          queryType?: { name: string };
          mutationType?: { name: string };
          types?: Array<{
            name: string;
            kind: string;
            fields?: Array<{ name: string; args?: Array<{ name: string }> }>;
          }>;
        };
      };
      errors?: Array<{ message: string }>;
    };
    if (json.errors?.length) {
      throw new BadRequestError(json.errors[0].message);
    }
    const schema = json.data?.__schema;
    const types = (schema?.types ?? []).filter((t) => !t.name.startsWith('__'));
    const queryType = types.find((t) => t.name === schema?.queryType?.name);
    const mutationType = types.find((t) => t.name === schema?.mutationType?.name);
    return {
      queries: queryType?.fields ?? [],
      mutations: mutationType?.fields ?? [],
      types: types.map((t) => ({
        name: t.name,
        kind: t.kind,
        fieldCount: t.fields?.length ?? 0,
      })),
    };
  }
}

export const graphqlService = new GraphqlService();
