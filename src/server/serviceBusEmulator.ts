import crypto from 'node:crypto';
import net from 'node:net';
import rhea from 'rhea';
import { pushConsoleLog } from './consoleLog.js';
import { emitRealtime } from './realtimeBus.js';
import { serviceBusRepository } from './repository/index.js';

function sbLog(level: 'info' | 'warn' | 'error', summary: string, detail?: string): void {
  const line = detail ? `[ServiceBus] ${summary} — ${detail}` : `[ServiceBus] ${summary}`;
  if (level === 'error') console.error(line);
  else console.log(line);
  pushConsoleLog('system', level, `[ServiceBus] ${summary}`, detail);
}

export interface ServiceBusMessageRecord {
  id: string;
  entity: string;
  body: string;
  contentType: string;
  messageId: string;
  correlationId?: string;
  sessionId?: string;
  subject?: string;
  applicationProperties: Record<string, unknown>;
  state: 'active' | 'deadletter';
  deadLetterReason?: string;
  enqueuedAt: string;
  deliveryCount: number;
  source: 'amqp' | 'http' | 'ui';
}

export interface ServiceBusEntity {
  name: string;
  kind: 'queue' | 'topic';
  createdAt: string;
  messages: ServiceBusMessageRecord[];
}

export interface ServiceBusEmulatorStatus {
  running: boolean;
  port: number;
  connectionString: string;
  entities: Array<{
    name: string;
    kind: 'queue' | 'topic';
    createdAt: string;
    activeCount: number;
    deadLetterCount: number;
  }>;
  totalReceived: number;
  startedAt: string | null;
}

type SaslMechanism = {
  outcome: boolean | undefined;
  username: string;
  start: () => void;
};

type SaslServerMechanisms = {
  enable_anonymous: () => void;
  enable_plain: (cb: (username: string, password: string) => boolean) => void;
  [name: string]: unknown;
};

const AZURE_SB_BATCH_FORMAT = 0x80013700;

function extractAmqpBodyText(rawBody: unknown): string {
  if (rawBody === null || rawBody === undefined) return '';
  if (typeof rawBody === 'string') return rawBody;
  if (Buffer.isBuffer(rawBody)) return rawBody.toString('utf8');
  if (rawBody instanceof Uint8Array) return Buffer.from(rawBody).toString('utf8');
  if (Array.isArray(rawBody)) {
    const allBinaryOrSection = rawBody.every(
      (item) =>
        Buffer.isBuffer(item) ||
        item instanceof Uint8Array ||
        (item && typeof item === 'object' && 'content' in item)
    );
    if (allBinaryOrSection) {
      return rawBody.map((item) => extractAmqpBodyText(item)).join('');
    }
    return JSON.stringify(rawBody);
  }
  if (typeof rawBody === 'object' && 'content' in rawBody) {
    return extractAmqpBodyText((rawBody as { content: unknown }).content);
  }
  return JSON.stringify(rawBody);
}

function extractBatchMessageBuffers(rawBody: unknown): Buffer[] {
  const out: Buffer[] = [];
  const collect = (val: unknown) => {
    if (!val) return;
    if (Buffer.isBuffer(val)) {
      out.push(val);
    } else if (val instanceof Uint8Array) {
      out.push(Buffer.from(val));
    } else if (Array.isArray(val)) {
      for (const item of val) collect(item);
    } else if (typeof val === 'object' && 'content' in val) {
      collect((val as { content: unknown }).content);
    }
  };
  collect(rawBody);
  return out;
}

class ServiceBusEmulatorService {
  private server: net.Server | null = null;
  private running = false;
  private port = 5672;
  private startedAt: string | null = null;
  private totalReceived = 0;
  private entities = new Map<string, ServiceBusEntity>();
  private receiverLinks = new Map<string, Set<rhea.Sender>>();
  private activeConnections = new Set<rhea.Connection>();

  constructor() {
    this.hydrateFromDb();
    this.ensureEntity('orders-queue', 'queue');
  }

  private hydrateFromDb(): void {
    try {
      void serviceBusRepository.listEntities().then((entities) => {
        for (const e of entities) {
          if (!this.entities.has(e.name)) {
            this.entities.set(e.name, {
              name: e.name,
              kind: e.kind,
              createdAt: e.entityCreatedAt,
              messages: [],
            });
          }
        }
        return serviceBusRepository.listMessages();
      }).then((messages) => {
        for (const msg of messages) {
          const ent = this.ensureEntity(msg.entity);
          if (!ent.messages.some((m) => m.id === msg.id)) {
            ent.messages.push(msg);
          }
        }
        this.totalReceived = Math.max(this.totalReceived, messages.length);
      }).catch(() => {
        // ignore hydration errors
      });
    } catch {
      // ignore hydration errors
    }
  }

  ensureEntity(name: string, kind: 'queue' | 'topic' = 'queue'): ServiceBusEntity {
    const clean = name.replace(/^\/+/, '').trim() || 'default-queue';
    let ent = this.entities.get(clean);
    if (!ent) {
      ent = {
        name: clean,
        kind,
        createdAt: new Date().toISOString(),
        messages: [],
      };
      this.entities.set(clean, ent);
      void serviceBusRepository.saveEntity(ent.name, ent.kind, ent.createdAt);
    }
    return ent;
  }

  createEntity(name: string, kind: 'queue' | 'topic' = 'queue'): ServiceBusEntity {
    const ent = this.ensureEntity(name, kind);
    sbLog('info', `Created ${kind} "${ent.name}"`);
    this.broadcastUpdate('entity:created', { entity: ent.name });
    return ent;
  }

  deleteEntity(name: string): boolean {
    const deleted = this.entities.delete(name);
    if (deleted) {
      void serviceBusRepository.deleteEntity(name);
      sbLog('info', `Deleted entity "${name}"`);
      this.broadcastUpdate('entity:deleted', { entity: name });
    }
    return deleted;
  }

  getMessages(entityName: string): ServiceBusMessageRecord[] {
    return this.entities.get(entityName)?.messages ?? [];
  }

  pushMessage(
    entityName: string,
    payload: {
      body: unknown;
      contentType?: string;
      messageId?: string;
      correlationId?: string;
      sessionId?: string;
      subject?: string;
      applicationProperties?: Record<string, unknown>;
      source?: 'amqp' | 'http' | 'ui';
    }
  ): ServiceBusMessageRecord {
    const ent = this.ensureEntity(entityName);
    const bodyStr =
      typeof payload.body === 'string'
        ? payload.body
        : Buffer.isBuffer(payload.body)
          ? payload.body.toString('utf8')
          : JSON.stringify(payload.body ?? '');

    const record: ServiceBusMessageRecord = {
      id: crypto.randomUUID(),
      entity: ent.name,
      body: bodyStr,
      contentType: payload.contentType || 'application/json',
      messageId: payload.messageId || crypto.randomUUID(),
      correlationId: payload.correlationId,
      sessionId: payload.sessionId,
      subject: payload.subject,
      applicationProperties: payload.applicationProperties ?? {},
      state: 'active',
      enqueuedAt: new Date().toISOString(),
      deliveryCount: 0,
      source: payload.source ?? 'ui',
    };

    ent.messages.unshift(record);
    if (ent.messages.length > 500) ent.messages.length = 500;
    this.totalReceived += 1;
    void serviceBusRepository.saveMessage(record);
    sbLog('info', `Enqueued message to "${ent.name}" (${record.source})`, `id=${record.messageId}, size=${record.body.length}B`);

    this.dispatchToReceivers(ent.name, record);
    this.broadcastUpdate('message:received', { entity: ent.name, message: record });
    return record;
  }

  deadLetterMessage(entityName: string, id: string, reason = 'ManualDeadLetter'): boolean {
    const ent = this.entities.get(entityName);
    const msg = ent?.messages.find((m) => m.id === id);
    if (!msg) return false;
    msg.state = 'deadletter';
    msg.deadLetterReason = reason;
    void serviceBusRepository.saveMessage(msg);
    this.broadcastUpdate('message:updated', { entity: entityName });
    return true;
  }

  requeueMessage(entityName: string, id: string): boolean {
    const ent = this.entities.get(entityName);
    const msg = ent?.messages.find((m) => m.id === id);
    if (!msg) return false;
    msg.state = 'active';
    msg.deadLetterReason = undefined;
    void serviceBusRepository.saveMessage(msg);
    this.dispatchToReceivers(entityName, msg);
    this.broadcastUpdate('message:updated', { entity: entityName });
    return true;
  }

  deleteMessage(entityName: string, id: string): boolean {
    const ent = this.entities.get(entityName);
    if (!ent) return false;
    const before = ent.messages.length;
    ent.messages = ent.messages.filter((m) => m.id !== id);
    if (ent.messages.length !== before) {
      void serviceBusRepository.deleteMessage(id);
      this.broadcastUpdate('message:updated', { entity: entityName });
      return true;
    }
    return false;
  }

  purgeEntity(entityName: string): number {
    const ent = this.entities.get(entityName);
    if (!ent) return 0;
    const count = ent.messages.length;
    ent.messages = [];
    void serviceBusRepository.purgeEntityMessages(entityName);
    this.broadcastUpdate('entity:purged', { entity: entityName });
    return count;
  }

  getConnectionString(port = this.port): string {
    return `Endpoint=sb://127.0.0.1:${port};SharedAccessKeyName=RootManageSharedAccessKey;SharedAccessKey=SAS_KEY_VALUE;UseDevelopmentEmulator=true;`;
  }

  getStatus(): ServiceBusEmulatorStatus {
    return {
      running: this.running,
      port: this.port,
      connectionString: this.getConnectionString(this.port),
      entities: [...this.entities.values()].map((e) => ({
        name: e.name,
        kind: e.kind,
        createdAt: e.createdAt,
        activeCount: e.messages.filter((m) => m.state === 'active').length,
        deadLetterCount: e.messages.filter((m) => m.state === 'deadletter').length,
      })),
      totalReceived: this.totalReceived,
      startedAt: this.startedAt,
    };
  }

  private dispatchToReceivers(entityName: string, record: ServiceBusMessageRecord) {
    const links = this.receiverLinks.get(entityName);
    if (!links || links.size === 0 || record.state !== 'active') return;
    for (const sender of links) {
      if (sender.sendable()) {
        record.deliveryCount += 1;
        sender.send({
          body: record.body,
          content_type: record.contentType,
          message_id: record.messageId,
          correlation_id: record.correlationId,
          group_id: record.sessionId,
          subject: record.subject,
          application_properties: record.applicationProperties as Record<string, string | number | boolean>,
        });
        break;
      }
    }
  }

  private broadcastUpdate(event: string, data: Record<string, unknown>) {
    emitRealtime({
      type: 'servicebus:event',
      timestamp: new Date().toISOString(),
      payload: { event, ...data, status: this.getStatus() },
    } as unknown as Parameters<typeof emitRealtime>[0]);
  }

  async start(port = 5672): Promise<ServiceBusEmulatorStatus> {
    if (this.running) {
      if (this.port === port) return this.getStatus();
      await this.stop();
    }

    const container = rhea.create_container({
      id: `devforge-sb-${crypto.randomUUID().slice(0, 6)}`,
      enable_sasl_external: true,
    });

    // Enable ANONYMOUS, PLAIN, and Azure Service Bus MSSBCBS SASL mechanisms
    const mechs = container.sasl_server_mechanisms as unknown as SaslServerMechanisms;
    mechs.enable_anonymous?.();
    mechs.enable_plain?.(() => true);
    mechs['MSSBCBS'] = (): SaslMechanism => ({
      outcome: undefined as boolean | undefined,
      username: 'mssbcbs',
      start() {
        this.outcome = true;
      },
    });

    const cbsSenders = new WeakMap<rhea.Connection, rhea.Sender>();

    container.on('connection_open', (ctx) => {
      this.activeConnections.add(ctx.connection);
      sbLog('info', `AMQP connection opened`, `container=${ctx.connection.container_id || 'unknown'}`);
      ctx.connection.open();
    });

    container.on('connection_close', (ctx) => {
      this.activeConnections.delete(ctx.connection);
    });

    container.on('disconnected', (ctx) => {
      if (ctx.connection) this.activeConnections.delete(ctx.connection);
    });

    container.on('connection_error', (ctx) => {
      const err = ctx.connection.error;
      sbLog('error', 'AMQP connection error', err ? `${err.condition}: ${err.description}` : 'unknown');
    });

    container.on('sender_open', (ctx) => {
      const srcAddr = ctx.sender.source?.address || '';
      const tgtAddr = ctx.sender.target?.address || '';
      if (srcAddr) ctx.sender.set_source({ address: srcAddr });
      if (tgtAddr) ctx.sender.set_target({ address: tgtAddr });
      const addr = srcAddr || tgtAddr;
      if (addr === '$cbs') {
        cbsSenders.set(ctx.connection, ctx.sender);
        return;
      }
      if (addr) {
        const clean = addr.replace(/^\/+/, '');
        this.ensureEntity(clean);
        if (!this.receiverLinks.has(clean)) this.receiverLinks.set(clean, new Set());
        this.receiverLinks.get(clean)!.add(ctx.sender);
      }
    });

    container.on('sender_close', (ctx) => {
      for (const set of this.receiverLinks.values()) {
        set.delete(ctx.sender);
      }
    });

    container.on('receiver_open', (ctx) => {
      const srcAddr = ctx.receiver.source?.address || '';
      const tgtAddr = ctx.receiver.target?.address || '';
      if (srcAddr) ctx.receiver.set_source({ address: srcAddr });
      if (tgtAddr) ctx.receiver.set_target({ address: tgtAddr });
      (ctx.receiver as unknown as { local: { attach: { max_message_size?: number } } }).local.attach.max_message_size = 1024 * 1024;
      const addr = tgtAddr || srcAddr;
      if (addr && addr !== '$cbs') {
        this.ensureEntity(addr.replace(/^\/+/, ''));
      }
      ctx.receiver.set_credit_window(100);
      ctx.receiver.add_credit(100);
    });

    container.on('message', (ctx) => {
      const msg = ctx.message;
      const targetAddr = ctx.receiver.target?.address || ctx.receiver.source?.address || '';

      // Handle Azure Service Bus $cbs (Claims-Based Security) token handshake
      if (targetAddr === '$cbs') {
        sbLog('info', 'Processed $cbs put-token handshake');
        ctx.delivery.accept();
        const cbsReplySender = cbsSenders.get(ctx.connection);
        if (cbsReplySender) {
          const wrapInt = (rhea.types as unknown as { wrap_int: (n: number) => unknown }).wrap_int;
          cbsReplySender.send({
            body: msg,
            to: msg.reply_to,
            correlation_id: msg.message_id ?? msg.correlation_id,
            application_properties: {
              'status-code': wrapInt(200) as number,
              'status-description': 'Accepted',
            },
          });
        }
        return;
      }

      const entityName = targetAddr.replace(/^\/+/, '') || 'default-queue';
      const deliveryFormat = (ctx.delivery as unknown as { format?: number })?.format;

      const recordSingleMessage = (amqpMsg: rhea.Message) => {
        const bodyText = extractAmqpBodyText(amqpMsg.body);
        const appProps =
          amqpMsg.application_properties && typeof amqpMsg.application_properties === 'object'
            ? { ...(amqpMsg.application_properties as Record<string, unknown>) }
            : {};

        this.pushMessage(entityName, {
          body: bodyText,
          contentType: amqpMsg.content_type || 'application/json',
          messageId: amqpMsg.message_id !== undefined ? String(amqpMsg.message_id) : undefined,
          correlationId:
            amqpMsg.correlation_id !== undefined ? String(amqpMsg.correlation_id) : undefined,
          sessionId: amqpMsg.group_id !== undefined ? String(amqpMsg.group_id) : undefined,
          subject: amqpMsg.subject !== undefined ? String(amqpMsg.subject) : undefined,
          applicationProperties: appProps,
          source: 'amqp',
        });
      };

      if (deliveryFormat === AZURE_SB_BATCH_FORMAT || Buffer.isBuffer(msg)) {
        let batchMsg: rhea.Message = msg;
        if (Buffer.isBuffer(msg)) {
          try {
            batchMsg = rhea.message.decode(msg) as any;
          } catch {
            // fall through
          }
        }
        const buffers = extractBatchMessageBuffers(batchMsg?.body ?? msg);
        if (buffers.length > 0) {
          for (const buf of buffers) {
            try {
              const decoded = rhea.message.decode(buf);
              recordSingleMessage(decoded as any);
            } catch {
              this.pushMessage(entityName, {
                body: buf.toString('utf8'),
                contentType: batchMsg?.content_type || 'application/octet-stream',
                messageId: batchMsg?.message_id !== undefined ? String(batchMsg.message_id) : undefined,
                source: 'amqp',
              });
            }
          }
          ctx.delivery.accept();
          return;
        }
      }

      recordSingleMessage(msg);
      ctx.delivery.accept();
    });

    await new Promise<void>((resolve, reject) => {
      const srv = container.listen({ port, host: '127.0.0.1', max_message_size: 1024 * 1024 } as Parameters<typeof container.listen>[0]);
      this.server = srv;
      const onError = (err: Error) => {
        sbLog('error', `Failed to start AMQP 1.0 emulator on port ${port}`, err.message);
        this.server = null;
        this.running = false;
        reject(err);
      };
      srv.once('error', onError);
      srv.once('listening', () => {
        srv.removeListener('error', onError);
        const addr = srv.address();
        this.port = typeof addr === 'object' && addr ? addr.port : port;
        this.running = true;
        this.startedAt = new Date().toISOString();
        sbLog('info', `AMQP 1.0 Emulator listening on 127.0.0.1:${this.port}`);
        this.broadcastUpdate('emulator:started', { port: this.port });
        resolve();
      });
    });

    return this.getStatus();
  }

  async stop(): Promise<ServiceBusEmulatorStatus> {
    for (const conn of this.activeConnections) {
      try {
        conn.close();
      } catch {
        // ignore
      }
    }
    this.activeConnections.clear();
    if (this.server) {
      const srv = this.server as unknown as {
        close: (cb: () => void) => void;
        closeAllConnections?: () => void;
      };
      await new Promise<void>((resolve) => {
        const timer = setTimeout(() => {
          srv.closeAllConnections?.();
          resolve();
        }, 250);
        srv.close(() => {
          clearTimeout(timer);
          resolve();
        });
        srv.closeAllConnections?.();
      });
      this.server = null;
    }
    this.receiverLinks.clear();
    this.running = false;
    this.startedAt = null;
    sbLog('info', 'AMQP 1.0 Emulator stopped');
    this.broadcastUpdate('emulator:stopped', {});
    return this.getStatus();
  }
}

export const serviceBusEmulator = new ServiceBusEmulatorService();
