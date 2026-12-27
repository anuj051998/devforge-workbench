export interface ErrorDiagnosis {
  id: string;
  title: string;
  category: 'tls' | 'network' | 'timeout' | 'auth' | 'url' | 'grpc';
  reason: string;
  fixes: string[];
  actionLabel?: string;
  actionHash?: string;
}

interface ErrorRule {
  id: string;
  match: RegExp;
  diagnosis: Omit<ErrorDiagnosis, 'id'>;
}

const ERROR_RULES: ErrorRule[] = [
  {
    id: 'local-issuer-cert',
    match: /UNABLE_TO_GET_ISSUER_CERT_LOCALLY|UNABLE_TO_VERIFY_LEAF_SIGNATURE|local issuer certificate|unable to verify the first certificate/i,
    diagnosis: {
      title: 'Untrusted Local / Corporate CA Certificate',
      category: 'tls',
      reason:
        'Node.js does not trust the certificate authority (CA) that signed the server certificate—commonly caused by a corporate SSL-inspection proxy (Zscaler, Netskope, Fiddler, Charles) or an internal/dev CA.',
      fixes: [
        'Turn off "Verify SSL" in Project Settings or App Settings for local/internal testing.',
        'Or set NODE_EXTRA_CA_CERTS=<path-to-ca.pem> before starting DevForge Workbench.',
        'If using a corporate proxy, configure Proxy URL in Settings.',
      ],
      actionLabel: 'Open Settings',
      actionHash: '#/settings',
    },
  },
  {
    id: 'self-signed-cert',
    match: /DEPTH_ZERO_SELF_SIGNED_CERT|SELF_SIGNED_CERT_IN_CHAIN|self[- ]signed certificate/i,
    diagnosis: {
      title: 'Self-Signed SSL Certificate',
      category: 'tls',
      reason:
        'The target HTTPS endpoint is using a self-signed certificate (common on https://localhost or staging servers).',
      fixes: [
        'Disable "Verify SSL" in Project Settings (or App Settings -> Default Verify SSL).',
        'Or trust the certificate by passing its CA file via NODE_EXTRA_CA_CERTS.',
      ],
      actionLabel: 'Open Settings',
      actionHash: '#/settings',
    },
  },
  {
    id: 'cert-altname',
    match: /ERR_TLS_CERT_ALTNAME_INVALID|does not match certificate|altnames/i,
    diagnosis: {
      title: 'Certificate Hostname Mismatch (SAN/CN)',
      category: 'tls',
      reason:
        'The hostname or IP in your URL does not match the Subject Alternative Name (SAN) on the server certificate (e.g., cert is issued for "localhost" but you called "127.0.0.1").',
      fixes: [
        'Use the exact hostname listed on the certificate (e.g., localhost instead of 127.0.0.1).',
        'Or disable "Verify SSL" in Project Settings for local testing.',
      ],
      actionLabel: 'Open Settings',
      actionHash: '#/settings',
    },
  },
  {
    id: 'cert-expired',
    match: /CERT_HAS_EXPIRED|CERT_NOT_YET_VALID|certificate has expired|not yet valid/i,
    diagnosis: {
      title: 'Expired or Not-Yet-Valid Certificate',
      category: 'tls',
      reason:
        'The server SSL/TLS certificate is outside its valid date range or your system clock is skewed.',
      fixes: [
        'Check your system date/time.',
        'Renew the server certificate, or disable "Verify SSL" temporarily for non-production endpoints.',
      ],
      actionLabel: 'Open Settings',
      actionHash: '#/settings',
    },
  },
  {
    id: 'tls-wrong-version',
    match: /ERR_SSL_WRONG_VERSION_NUMBER|wrong version number|EPROTO.*ssl/i,
    diagnosis: {
      title: 'TLS/HTTP Protocol Mismatch',
      category: 'tls',
      reason:
        'You sent an HTTPS request to a plain HTTP port (or the proxy/server rejected the TLS handshake).',
      fixes: [
        'Change the URL scheme from https:// to http:// if the server does not serve TLS on that port.',
        'Verify the port number and any configured Proxy URL in Settings.',
      ],
    },
  },
  {
    id: 'mtls-client-cert',
    match: /mac verify failure|bad decrypt|PEM routines|unable to load.*(cert|key|pfx)|passphrase/i,
    diagnosis: {
      title: 'Client Certificate (mTLS) Error',
      category: 'tls',
      reason:
        'The configured client certificate (.pem/.pfx) or passphrase in Project Settings could not be read or decrypted.',
      fixes: [
        'Verify certPemPath, keyPemPath, or pfxPath exists on disk.',
        'Double-check the passphrase in Project Settings.',
      ],
      actionLabel: 'Open Settings',
      actionHash: '#/settings',
    },
  },
  {
    id: 'conn-refused',
    match: /ECONNREFUSED|connection refused/i,
    diagnosis: {
      title: 'Connection Refused',
      category: 'network',
      reason:
        'Nothing is listening on the target host and port, or a firewall blocked the connection.',
      fixes: [
        'Verify the target server or local emulator is running.',
        'Confirm the host, port, and protocol (http vs https) in the URL.',
      ],
    },
  },
  {
    id: 'dns-not-found',
    match: /ENOTFOUND|EAI_AGAIN|getaddrinfo/i,
    diagnosis: {
      title: 'Host Not Found (DNS Lookup Failed)',
      category: 'network',
      reason:
        'The hostname could not be resolved to an IP address.',
      fixes: [
        'Check for typos in the hostname or unresolved {{variables}}.',
        'Verify your internet connection, VPN, or local /etc/hosts entry.',
      ],
    },
  },
  {
    id: 'timeout',
    match: /ETIMEDOUT|UND_ERR_CONNECT_TIMEOUT|AbortError|TimeoutError|timed out|DEADLINE_EXCEEDED/i,
    diagnosis: {
      title: 'Request Timed Out',
      category: 'timeout',
      reason:
        'The server did not respond within the configured timeout window.',
      fixes: [
        'Increase Timeout (ms) in Project Settings or App Settings.',
        'Check if the target service is overloaded, hung, or blocked by a firewall/proxy.',
      ],
      actionLabel: 'Open Settings',
      actionHash: '#/settings',
    },
  },
  {
    id: 'socket-reset',
    match: /ECONNRESET|UND_ERR_SOCKET|socket hang up|other side closed/i,
    diagnosis: {
      title: 'Connection Reset / Closed Unexpectedly',
      category: 'network',
      reason:
        'The remote server or proxy closed the TCP connection before sending a complete response.',
      fixes: [
        'Check server logs for crashes or request size limits.',
        'If calling an HTTPS server that requires mTLS, configure a client certificate in Project Settings.',
      ],
    },
  },
  {
    id: 'invalid-url',
    match: /ERR_INVALID_URL|Invalid URL/i,
    diagnosis: {
      title: 'Invalid Request URL',
      category: 'url',
      reason:
        'The URL is malformed or contains an unresolved {{variable}}.',
      fixes: [
        'Ensure the URL starts with http://, https://, ws://, or wss://.',
        'Check that any {{variable}} placeholders are defined in your active Environment or Global Variables.',
      ],
    },
  },
  {
    id: 'grpc-unavailable',
    match: /14 UNAVAILABLE|No connection established/i,
    diagnosis: {
      title: 'gRPC Server Unavailable',
      category: 'grpc',
      reason:
        'Could not establish a gRPC HTTP/2 connection to the target host:port.',
      fixes: [
        'Verify the gRPC server is running on the specified host:port.',
        'Toggle the TLS checkbox to match whether the gRPC server uses plaintext or TLS.',
      ],
    },
  },
];

export function diagnoseError(errorMessage?: string | null): ErrorDiagnosis | null {
  if (!errorMessage?.trim()) return null;
  for (const rule of ERROR_RULES) {
    if (rule.match.test(errorMessage)) {
      return { id: rule.id, ...rule.diagnosis };
    }
  }
  return null;
}

export const ALL_KNOWN_ERRORS: ErrorDiagnosis[] = ERROR_RULES.map((r) => ({
  id: r.id,
  ...r.diagnosis,
}));
