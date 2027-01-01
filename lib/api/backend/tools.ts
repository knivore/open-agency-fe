import { agencyApiClient } from '@/lib/api/clientInstances';
import { backendRoutes } from '@/lib/api/backend/routes';
import type { CrudListResponse, DeleteResponse } from '@/types/api';
import type {
  GeneratedToolPackageDetail,
  GeneratedToolPackageListResponse,
  GeneratedToolPublishPayload,
  GeneratedToolPublishResponse,
  GeneratedToolScaffoldPayload,
  GeneratedToolScaffoldResponse,
  ToolDefinition,
  ToolTestPayload,
  ToolValidationPayload,
} from '@/types/tools';

export type WorkflowToolCatalog = CrudListResponse<ToolDefinition> & {
  workflow_capabilities?: Array<{
    id: string;
    group: string | null;
    skills: string[];
    code_mode: boolean;
  }>;
};

export const toolsApi = {
  listTools(view?: 'workflow') {
    const suffix = view === 'workflow' ? '?view=workflow' : '';
    return agencyApiClient.get<WorkflowToolCatalog>(backendRoutes.tools.list() + suffix);
  },
  getTool(toolId: string) {
    return agencyApiClient.get<ToolDefinition>(backendRoutes.tools.byId(toolId));
  },
  listGeneratedToolPackages(packageId?: string) {
    const suffix = packageId ? `?package_id=${encodeURIComponent(packageId)}` : '';
    return agencyApiClient.get<GeneratedToolPackageListResponse>(
      `${backendRoutes.tools.generatedPackages()}${suffix}`
    );
  },
  getGeneratedToolPackage(packageId: string) {
    return agencyApiClient.get<GeneratedToolPackageDetail>(
      backendRoutes.tools.generatedPackageById(packageId)
    );
  },
  scaffoldGeneratedToolPackage(payload: GeneratedToolScaffoldPayload) {
    return agencyApiClient.post<GeneratedToolScaffoldResponse>(
      backendRoutes.tools.generatedPackageScaffold(),
      payload
    );
  },
  publishGeneratedTool(payload: GeneratedToolPublishPayload) {
    return agencyApiClient.post<GeneratedToolPublishResponse>(
      backendRoutes.tools.generatedPackagePublish(),
      payload
    );
  },
  createTool(payload: Record<string, unknown>) {
    return agencyApiClient.post<ToolDefinition>(backendRoutes.tools.create(), payload);
  },
  updateTool(toolId: string, patch: Record<string, unknown>) {
    return agencyApiClient.put<ToolDefinition>(backendRoutes.tools.byId(toolId), patch);
  },
  deleteTool(toolId: string) {
    return agencyApiClient.delete<DeleteResponse>(backendRoutes.tools.byId(toolId));
  },
  validateTool(payload: ToolValidationPayload) {
    return agencyApiClient.post<Record<string, unknown>>(backendRoutes.tools.validate(), payload);
  },
  testTool(toolId: string, payload: ToolTestPayload) {
    return agencyApiClient.post<Record<string, unknown>>(backendRoutes.tools.test(toolId), payload);
  },
};
