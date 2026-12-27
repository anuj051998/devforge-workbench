import net from 'node:net';
import { pushConsoleLog } from '../consoleLog.js';
import { smtpEmailRepository } from '../repository/index.js';

function parseRawEmail(raw: string, envelopeFrom: string, envelopeTo: string[]) {
  const normalized = raw.replace(/\r\n/g, '\n');
  const splitIdx = normalized.indexOf('\n\n');
  const headerBlock = splitIdx >= 0 ? normalized.slice(0, splitIdx) : normalized;
  const bodyBlock = splitIdx >= 0 ? normalized.slice(splitIdx + 2) : '';

  const headers: Record<string, string> = {};
  let currentKey = '';
  for (const line of headerBlock.split('\n')) {
    if (/^\s+/.test(line) && currentKey) {
      headers[currentKey] = `${headers[currentKey]} ${line.trim()}`;
    } else {
      const idx = line.indexOf(':');
      if (idx > 0) {
        currentKey = line.slice(0, idx).trim();
        headers[currentKey] = line.slice(idx + 1).trim();
      }
    }
  }

  const contentType =
    Object.entries(headers).find(([k]) => k.toLowerCase() === 'content-type')?.[1] ?? '';
  const subject =
    Object.entries(headers).find(([k]) => k.toLowerCase() === 'subject')?.[1] ?? '(no subject)';
  const fromHdr =
    Object.entries(headers).find(([k]) => k.toLowerCase() === 'from')?.[1] ?? envelopeFrom;

  let textBody = bodyBlock;
  let htmlBody = '';
  const boundaryMatch = contentType.match(/boundary="?([^";]+)"?/i);
  if (boundaryMatch) {
    const boundary = boundaryMatch[1];
    const parts = bodyBlock.split(`--${boundary}`);
    for (const part of parts) {
      const pIdx = part.indexOf('\n\n');
      if (pIdx < 0) continue;
      const pHdr = part.slice(0, pIdx).toLowerCase();
      const pBody = part.slice(pIdx + 2).replace(/--\s*$/, '').trim();
      if (pHdr.includes('text/html')) htmlBody = pBody;
      else if (pHdr.includes('text/plain')) textBody = pBody;
    }
  } else if (contentType.toLowerCase().includes('text/html')) {
    htmlBody = bodyBlock;
    textBody = '';
  }

  return {
    from: fromHdr || envelopeFrom || 'unknown@localhost',
    to: envelopeTo.length > 0 ? envelopeTo : ['inbox@localhost'],
    subject,
    headers,
    textBody,
    htmlBody,
    raw,
    sizeBytes: Buffer.byteLength(raw, 'utf8'),
    receivedAt: new Date().toISOString(),
  };
}

export class SmtpCatcherService {
  private server: net.Server | null = null;
  private port = 1025;
  private startedAt: string | null = null;

  getStatus() {
    return {
      running: Boolean(this.server),
      port: this.port,
      startedAt: this.startedAt,
    };
  }

  async start(port = 1025) {
    if (this.server) return this.getStatus();
    this.port = Number(port) || 1025;

    await new Promise<void>((resolve, reject) => {
      const srv = net.createServer((socket) => {
        let buffer = '';
        let inData = false;
        let dataLines: string[] = [];
        let mailFrom = '';
        let rcptTo: string[] = [];

        socket.write('220 DevForge SMTP Catcher Ready\r\n');

        socket.on('data', (chunk) => {
          buffer += chunk.toString('utf8');
          let nlIdx: number;
          while ((nlIdx = buffer.indexOf('\n')) !== -1) {
            const line = buffer.slice(0, nlIdx).replace(/\r$/, '');
            buffer = buffer.slice(nlIdx + 1);

            if (inData) {
              if (line === '.') {
                inData = false;
                const raw = dataLines.join('\r\n');
                dataLines = [];
                const parsed = parseRawEmail(raw, mailFrom, rcptTo);
                void smtpEmailRepository.save(parsed).then((saved) => {
                  pushConsoleLog('system', 'info', `[SMTP] Captured "${saved.subject}" from ${saved.from}`);
                });
                socket.write('250 2.0.0 Ok: queued\r\n');
              } else {
                dataLines.push(line.startsWith('..') ? line.slice(1) : line);
              }
              continue;
            }

            const upper = line.toUpperCase();
            if (upper.startsWith('EHLO') || upper.startsWith('HELO')) {
              socket.write('250-DevForge SMTP Catcher\r\n250-SIZE 10485760\r\n250 OK\r\n');
            } else if (upper.startsWith('MAIL FROM:')) {
              mailFrom = line.slice(10).trim().replace(/^<|>$/g, '');
              rcptTo = [];
              socket.write('250 2.1.0 Ok\r\n');
            } else if (upper.startsWith('RCPT TO:')) {
              rcptTo.push(line.slice(8).trim().replace(/^<|>$/g, ''));
              socket.write('250 2.1.5 Ok\r\n');
            } else if (upper === 'DATA') {
              inData = true;
              dataLines = [];
              socket.write('354 End data with <CR><LF>.<CR><LF>\r\n');
            } else if (upper === 'RSET') {
              mailFrom = '';
              rcptTo = [];
              socket.write('250 2.0.0 Ok\r\n');
            } else if (upper === 'NOOP') {
              socket.write('250 2.0.0 Ok\r\n');
            } else if (upper === 'QUIT') {
              socket.write('221 2.0.0 Bye\r\n');
              socket.end();
            } else if (upper.startsWith('AUTH')) {
              socket.write('235 2.7.0 Authentication successful\r\n');
            } else {
              socket.write('250 Ok\r\n');
            }
          }
        });
      });

      srv.once('error', reject);
      srv.listen(this.port, '127.0.0.1', () => {
        this.server = srv;
        this.startedAt = new Date().toISOString();
        pushConsoleLog('system', 'info', `[SMTP] Catcher listening on 127.0.0.1:${this.port}`);
        resolve();
      });
    });

    return this.getStatus();
  }

  async stop() {
    if (!this.server) return this.getStatus();
    const srv = this.server;
    this.server = null;
    this.startedAt = null;
    await new Promise<void>((resolve) => srv.close(() => resolve()));
    return this.getStatus();
  }

  listEmails() {
    return smtpEmailRepository.listAll();
  }

  deleteEmail(id: string) {
    return smtpEmailRepository.delete(id);
  }

  clearEmails() {
    return smtpEmailRepository.clearAll();
  }

  async sendTestEmail(payload?: {
    from?: string;
    to?: string;
    subject?: string;
    htmlBody?: string;
  }) {
    const from = payload?.from || 'noreply@devforge.local';
    const to = payload?.to || 'dev@localhost';
    const subject = payload?.subject || 'DevForge SMTP Catcher Test Email';
    const htmlBody =
      payload?.htmlBody ||
      '<h2>Hello from DevForge SMTP Catcher</h2><p>This email was captured locally and persisted in SQLite.</p>';
    const raw = [
      `From: ${from}`,
      `To: ${to}`,
      `Subject: ${subject}`,
      'MIME-Version: 1.0',
      'Content-Type: text/html; charset=utf-8',
      '',
      htmlBody,
    ].join('\r\n');
    return smtpEmailRepository.save(parseRawEmail(raw, from, [to]));
  }
}

export const smtpCatcherService = new SmtpCatcherService();
