import type { FastifyInstance } from 'fastify';
import type { KeyValuePair } from '../../shared/types.js';
import { pushConsoleLog } from '../consoleLog.js';
import { emitRealtime } from '../realtimeBus.js';
import { toolHistoryService } from '../services/ToolHistoryService.js';

export function registerGrpcController(app: FastifyInstance): void {
  app.post<{ Body: { protoContent?: string; protoPath?: string } }>(
    '/api/grpc/inspect',
    async (req, reply) => {
      try {
        const { inspectProto } = await import('../grpcManager.js');
        const services = await inspectProto(req.body);
        return { services };
      } catch (err) {
        return reply.code(400).send({
          error: err instanceof Error ? err.message : 'Failed to parse .proto',
        });
      }
    }
  );

  app.post<{
    Body: {
      target: string;
      serviceFullName: string;
      methodName: string;
      payloadJson: string;
      metadata?: KeyValuePair[];
      useTls?: boolean;
      protoContent?: string;
      protoPath?: string;
    };
  }>('/api/grpc/invoke', async (req, reply) => {
    emitRealtime({
      channel: 'grpc',
      timestamp: new Date().toISOString(),
      phase: 'start',
      service: req.body.serviceFullName,
      method: req.body.methodName,
    });
    try {
      const { invokeGrpcUnary } = await import('../grpcManager.js');
      const out = await invokeGrpcUnary(req.body);
      void toolHistoryService.record(
        'grpc',
        `${req.body.serviceFullName}/${req.body.methodName} (${out.durationMs}ms)`,
        {
          target: req.body.target,
          serviceFullName: req.body.serviceFullName,
          methodName: req.body.methodName,
          payloadJson: req.body.payloadJson,
        },
        out
      );
      pushConsoleLog(
        'grpc',
        'info',
        `gRPC ${req.body.serviceFullName}/${req.body.methodName} (${out.durationMs}ms)`
      );
      emitRealtime({
        channel: 'grpc',
        timestamp: new Date().toISOString(),
        phase: 'done',
        service: req.body.serviceFullName,
        method: req.body.methodName,
        durationMs: out.durationMs,
      });
      return out;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'gRPC invocation failed';
      pushConsoleLog('grpc', 'error', msg);
      emitRealtime({
        channel: 'grpc',
        timestamp: new Date().toISOString(),
        phase: 'error',
        service: req.body.serviceFullName,
        method: req.body.methodName,
        error: msg,
      });
      return reply.code(400).send({ error: msg });
    }
  });
}
