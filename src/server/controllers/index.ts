import type { FastifyInstance } from 'fastify';
import { registerChecklistController } from './ChecklistController.js';
import { registerCookieController } from './CookieController.js';
import { registerDriveSyncController } from './DriveSyncController.js';
import { registerFakeDataController } from './FakeDataController.js';
import { registerFlowController } from './FlowController.js';
import { registerGrpcController } from './GrpcController.js';
import { registerHarCurlController } from './HarCurlController.js';
import { registerHttpStudioController } from './HttpStudioController.js';
import { registerImportExportController } from './ImportExportController.js';
import { registerMcpController } from './McpController.js';
import { registerMockController } from './MockController.js';
import { registerMonitorController } from './MonitorController.js';
import { registerPortInspectorController } from './PortInspectorController.js';
import { registerProjectController } from './ProjectController.js';
import { registerProxyController } from './ProxyController.js';
import { registerRunnerController } from './RunnerController.js';
import { registerServiceBusController } from './ServiceBusController.js';
import { registerSmartNotesController } from './SmartNotesController.js';
import { registerSmtpController } from './SmtpController.js';
import { registerTableDesignerController } from './TableDesignerController.js';
import { registerToolHistoryController } from './ToolHistoryController.js';
import { registerWebhookCatcherController } from './WebhookCatcherController.js';
import { workbenchController } from './workbenchController.js';
import { registerWsSseController } from './WsSseController.js';

import { registerJsonToSqlController } from './JsonToSqlController.js';

import { registerStackTraceAnalyzerController } from './StackTraceAnalyzerController.js';

import { registerImageColorPickerController } from './ImageColorPickerController.js';

import { registerTimezoneConverterController } from './TimezoneConverterController.js';

export function registerControllers(app: FastifyInstance): void {
  registerProjectController(app);
  registerHttpStudioController(app);
  registerImportExportController(app);
  registerCookieController(app);
  registerRunnerController(app);
  registerFlowController(app);
  registerMcpController(app);
  registerWsSseController(app);
  registerGrpcController(app);
  registerProxyController(app);
  registerMockController(app);
  registerServiceBusController(app);
  registerMonitorController(app);
  registerToolHistoryController(app);
  registerSmtpController(app);
  registerFakeDataController(app);
  registerHarCurlController(app);
  registerSmartNotesController(app);
  registerChecklistController(app);
  registerTableDesignerController(app);
  registerPortInspectorController(app);
  registerDriveSyncController(app);
  registerWebhookCatcherController(app);
  registerJsonToSqlController(app);
  registerStackTraceAnalyzerController(app);
  registerImageColorPickerController(app);
  registerTimezoneConverterController(app);
  app.register(workbenchController, { prefix: '/api/workbench' });
}
