import type {
  Collection,
  Environment,
  GlobalConfig,
  ProjectData,
} from '../../shared/types.js';
import { projectService } from '../services/ProjectService.js';
import { buildVariableMap } from '../variables.js';

export interface ProjectExecutionContext {
  folderPath?: string;
  collectionId?: string;
  config?: GlobalConfig;
  project?: ProjectData;
  collection?: Collection;
  activeEnv?: Environment;
  vars?: Record<string, string>;
}

/**
 * Resolves GlobalConfig, ProjectData, optional Collection, active Environment,
 * and builds the merged variable map (Global -> Project -> Env -> Collection -> CollectionEnv).
 */
export type ResolvedProjectContext<T extends ProjectExecutionContext = ProjectExecutionContext> = T & {
  config: GlobalConfig;
  project: ProjectData;
  collection?: Collection;
  activeEnv?: Environment;
  vars: Record<string, string>;
};

export async function resolveProjectContext<T extends ProjectExecutionContext>(
  ctx: T,
  options?: { requireCollection?: boolean }
): Promise<ResolvedProjectContext<T>> {
  const config = await projectService.getGlobalConfig();
  const project = ctx.folderPath
    ? await projectService.ensureProjectFolder(ctx.folderPath)
    : await projectService.getActiveOrDefaultProject();

  const activeEnv = project.environments.find(
    (e) => e.id === project.activeEnvironmentId
  );
  const collection = ctx.collectionId
    ? project.collections.find((c) => c.id === ctx.collectionId)
    : undefined;

  if (options?.requireCollection && !collection) {
    throw new Error('Collection not found');
  }

  const collectionEnv = collection?.environments?.find(
    (e) => e.id === collection.activeEnvironmentId
  );

  const vars = buildVariableMap(
    config.globalVariables,
    [...(project.variables ?? []), ...(activeEnv?.variables ?? [])],
    [...(collection?.variables ?? []), ...(collectionEnv?.variables ?? [])]
  );

  ctx.config = config;
  ctx.project = project;
  ctx.activeEnv = activeEnv;
  ctx.collection = collection;
  ctx.vars = vars;
  return ctx as ResolvedProjectContext<T>;
}
