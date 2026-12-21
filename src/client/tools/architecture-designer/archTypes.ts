export type ArchShape =
  | 'card'
  | 'rounded'
  | 'pill'
  | 'diamond'
  | 'cylinder'
  | 'cloud'
  | 'hexagon'
  | 'circle'
  | 'note'
  | 'group';

export type ArchIconId =
  | 'monitor'
  | 'smartphone'
  | 'globe'
  | 'layers'
  | 'server'
  | 'lock'
  | 'cpu'
  | 'database'
  | 'box'
  | 'message'
  | 'harddrive'
  | 'cloud'
  | 'folder'
  | 'zap'
  | 'shield'
  | 'container'
  | 'workflow'
  | 'activity'
  | 'sparkles'
  | 'file'
  | 'key'
  | 'network'
  // Cloud: Azure
  | 'azure-aks'
  | 'azure-functions'
  | 'azure-appservice'
  | 'azure-cosmos'
  | 'azure-sql'
  | 'azure-servicebus'
  | 'azure-storage'
  | 'azure-keyvault'
  | 'azure-apim'
  | 'azure-entra'
  | 'azure-frontdoor'
  // Cloud: AWS
  | 'aws-ec2'
  | 'aws-lambda'
  | 'aws-eks'
  | 'aws-rds'
  | 'aws-dynamo'
  | 'aws-s3'
  | 'aws-sqs'
  | 'aws-apigw'
  | 'aws-cloudfront'
  | 'aws-cognito'
  // Cloud: GCP & DevOps / General
  | 'gcp-gke'
  | 'gcp-pubsub'
  | 'gcp-bigquery'
  | 'gcp-cloudrun'
  | 'k8s'
  | 'docker'
  | 'kafka'
  | 'redis'
  | 'graphql'
  | 'git'
  | 'terraform'
  | 'user'
  | 'users'
  | 'bot'
  | 'terminal'
  | 'mail'
  | 'bell'
  | 'search'
  | 'webhook'
  // SaaS & Data / Platform
  | 'cloudflare'
  | 'datadog'
  | 'grafana'
  | 'snowflake'
  | 'databricks'
  | 'istio'
  | 'helm'
  | 'stripe'
  | 'twilio'
  | 'm365'
  | 'none';

export type ArchCategory =
  | 'General'
  | 'Azure'
  | 'AWS'
  | 'GCP & DevOps'
  | 'Compute & APIs'
  | 'Data & Messaging'
  | 'Security & Infra';

export type ArchNodeStatus = 'none' | 'healthy' | 'spof' | 'bottleneck' | 'planned';
export type ArchLayer = 'core' | 'network' | 'security' | 'data';

export type EdgeRouting = 'orthogonal' | 'curved' | 'straight';
export type LineStyle = 'solid' | 'dashed' | 'dotted';
export type ArrowStyle = 'end' | 'both' | 'none';
export type PortSide = 'top' | 'right' | 'bottom' | 'left';

export interface ArchNode {
  id: string;
  kind: string;
  shape: ArchShape;
  icon: ArchIconId;
  label: string;
  subtitle: string;
  x: number;
  y: number;
  w: number;
  h: number;
  color: string;
  fill?: string;
  borderStyle?: LineStyle;
  notes?: string;
  status?: ArchNodeStatus;
  layer?: ArchLayer;
  linkedCollectionId?: string;
}

export interface ArchEdge {
  id: string;
  from: string;
  to: string;
  fromPort?: PortSide | 'auto';
  toPort?: PortSide | 'auto';
  label: string;
  routing?: EdgeRouting;
  lineStyle?: LineStyle;
  dashed?: boolean;
  arrow?: ArrowStyle;
  color?: string;
  layer?: ArchLayer;
}

export interface ArchPage {
  id: string;
  name: string;
  nodes: ArchNode[];
  edges: ArchEdge[];
}

export interface ArchDesign {
  id: string;
  name: string;
  updatedAt: string;
  nodes: ArchNode[];
  edges: ArchEdge[];
  pages?: ArchPage[];
}

export interface CatalogItem {
  kind: string;
  category: ArchCategory;
  label: string;
  defaultSub: string;
  shape: ArchShape;
  icon: ArchIconId;
  color: string;
  w?: number;
  h?: number;
}

export const COLOR_SWATCHES = [
  '#0078d4',
  '#ff9900',
  '#4285f4',
  '#38bdf8',
  '#22d3ee',
  '#6366f1',
  '#818cf8',
  '#a855f7',
  '#ec4899',
  '#f43f5e',
  '#fb923c',
  '#f59e0b',
  '#10b981',
  '#14b8a6',
  '#94a3b8',
  '#64748b',
];

export const NODE_CATALOG: CatalogItem[] = [
  // General
  { kind: 'rect', category: 'General', label: 'Process / Box', defaultSub: 'Component', shape: 'rounded', icon: 'none', color: '#6366f1' },
  { kind: 'decision', category: 'General', label: 'Decision', defaultSub: 'Condition?', shape: 'diamond', icon: 'none', color: '#f59e0b', w: 140, h: 90 },
  { kind: 'circle', category: 'General', label: 'Start / End', defaultSub: 'Trigger', shape: 'circle', icon: 'zap', color: '#10b981', w: 84, h: 84 },
  { kind: 'note', category: 'General', label: 'Sticky Note', defaultSub: 'Annotation / TODO', shape: 'note', icon: 'file', color: '#eab308', w: 170, h: 84 },
  { kind: 'group', category: 'General', label: 'VPC / Boundary', defaultSub: 'Private Subnet', shape: 'group', icon: 'folder', color: '#475569', w: 360, h: 230 },

  // Compute & APIs
  { kind: 'client', category: 'Compute & APIs', label: 'Web App', defaultSub: 'React / SPA', shape: 'card', icon: 'monitor', color: '#38bdf8' },
  { kind: 'mobile', category: 'Compute & APIs', label: 'Mobile App', defaultSub: 'iOS / Android', shape: 'card', icon: 'smartphone', color: '#38bdf8' },
  { kind: 'gateway', category: 'Compute & APIs', label: 'API Gateway', defaultSub: 'REST / GraphQL', shape: 'hexagon', icon: 'server', color: '#6366f1', w: 170, h: 72 },
  { kind: 'lb', category: 'Compute & APIs', label: 'Load Balancer', defaultSub: 'NGINX / ALB', shape: 'card', icon: 'layers', color: '#818cf8' },
  { kind: 'service', category: 'Compute & APIs', label: 'Microservice', defaultSub: 'Node / .NET / Go', shape: 'card', icon: 'cpu', color: '#a855f7' },
  { kind: 'lambda', category: 'Compute & APIs', label: 'Serverless Fn', defaultSub: 'AWS Lambda / Worker', shape: 'rounded', icon: 'zap', color: '#f59e0b' },
  { kind: 'container', category: 'Compute & APIs', label: 'Container / K8s', defaultSub: 'Docker / Pod', shape: 'card', icon: 'container', color: '#0ea5e9' },
  { kind: 'ai', category: 'Compute & APIs', label: 'AI / LLM Agent', defaultSub: 'Inference / RAG', shape: 'card', icon: 'sparkles', color: '#ec4899' },

  // Data & Messaging
  { kind: 'db', category: 'Data & Messaging', label: 'SQL Database', defaultSub: 'PostgreSQL / SQL', shape: 'cylinder', icon: 'database', color: '#10b981', w: 155, h: 78 },
  { kind: 'cache', category: 'Data & Messaging', label: 'Cache / Redis', defaultSub: 'In-Memory Store', shape: 'card', icon: 'box', color: '#f43f5e' },
  { kind: 'queue', category: 'Data & Messaging', label: 'Event Bus / Queue', defaultSub: 'Kafka / SQS', shape: 'pill', icon: 'message', color: '#fb923c' },
  { kind: 'storage', category: 'Data & Messaging', label: 'Object Storage', defaultSub: 'S3 / Blob', shape: 'cylinder', icon: 'harddrive', color: '#14b8a6', w: 155, h: 78 },

  // Security & Infra
  { kind: 'cdn', category: 'Security & Infra', label: 'CDN / Edge', defaultSub: 'Cloudflare / Edge', shape: 'cloud', icon: 'globe', color: '#22d3ee', w: 170, h: 78 },
  { kind: 'auth', category: 'Security & Infra', label: 'Auth / IdP', defaultSub: 'OAuth2 / OIDC', shape: 'card', icon: 'lock', color: '#f59e0b' },
  { kind: 'waf', category: 'Security & Infra', label: 'Firewall / WAF', defaultSub: 'Zero-Trust Policy', shape: 'card', icon: 'shield', color: '#ef4444' },
  { kind: 'monitor', category: 'Security & Infra', label: 'Observability', defaultSub: 'Logs / Traces / Metrics', shape: 'card', icon: 'activity', color: '#22c55e' },
  { kind: 'external', category: 'Security & Infra', label: 'External SaaS', defaultSub: '3rd Party API', shape: 'cloud', icon: 'cloud', color: '#94a3b8', w: 170, h: 78 },
  { kind: 'user', category: 'General', label: 'User / Actor', defaultSub: 'End User', shape: 'rounded', icon: 'user', color: '#38bdf8' },
  { kind: 'users', category: 'General', label: 'Users / Org', defaultSub: 'Multi-Tenant', shape: 'rounded', icon: 'users', color: '#38bdf8' },
  { kind: 'bot', category: 'General', label: 'Bot / Copilot', defaultSub: 'Automated Agent', shape: 'rounded', icon: 'bot', color: '#ec4899' },
  { kind: 'mail', category: 'General', label: 'Email / SMTP', defaultSub: 'Notifications', shape: 'rounded', icon: 'mail', color: '#f59e0b' },
  { kind: 'bell', category: 'General', label: 'Alert / Push', defaultSub: 'PagerDuty / Webhook', shape: 'rounded', icon: 'bell', color: '#fb923c' },
  { kind: 'search', category: 'Data & Messaging', label: 'Search Engine', defaultSub: 'Elasticsearch / OpenSearch', shape: 'card', icon: 'search', color: '#14b8a6' },

  // Azure
  { kind: 'azure-aks', category: 'Azure', label: 'Azure AKS', defaultSub: 'Kubernetes Cluster', shape: 'card', icon: 'azure-aks', color: '#0078d4' },
  { kind: 'azure-functions', category: 'Azure', label: 'Azure Functions', defaultSub: 'Serverless Compute', shape: 'card', icon: 'azure-functions', color: '#0078d4' },
  { kind: 'azure-appservice', category: 'Azure', label: 'App Service', defaultSub: 'Web / API App', shape: 'card', icon: 'azure-appservice', color: '#0078d4' },
  { kind: 'azure-apim', category: 'Azure', label: 'Azure APIM', defaultSub: 'API Management', shape: 'hexagon', icon: 'azure-apim', color: '#0078d4', w: 170, h: 72 },
  { kind: 'azure-sql', category: 'Azure', label: 'Azure SQL', defaultSub: 'Managed SQL DB', shape: 'cylinder', icon: 'azure-sql', color: '#0078d4', w: 155, h: 78 },
  { kind: 'azure-cosmos', category: 'Azure', label: 'Cosmos DB', defaultSub: 'Global NoSQL', shape: 'cylinder', icon: 'azure-cosmos', color: '#0078d4', w: 155, h: 78 },
  { kind: 'azure-servicebus', category: 'Azure', label: 'Service Bus', defaultSub: 'Topics & Queues', shape: 'pill', icon: 'azure-servicebus', color: '#0078d4' },
  { kind: 'azure-storage', category: 'Azure', label: 'Blob Storage', defaultSub: 'Azure Storage', shape: 'cylinder', icon: 'azure-storage', color: '#0078d4', w: 155, h: 78 },
  { kind: 'azure-keyvault', category: 'Azure', label: 'Key Vault', defaultSub: 'Secrets & Keys', shape: 'card', icon: 'azure-keyvault', color: '#0078d4' },
  { kind: 'azure-entra', category: 'Azure', label: 'Entra ID', defaultSub: 'Identity / RBAC', shape: 'card', icon: 'azure-entra', color: '#0078d4' },
  { kind: 'azure-frontdoor', category: 'Azure', label: 'Front Door', defaultSub: 'Global LB + WAF', shape: 'cloud', icon: 'azure-frontdoor', color: '#0078d4', w: 170, h: 78 },
  { kind: 'azure-vnet', category: 'Azure', label: 'Azure VNet', defaultSub: 'Resource Group / VNet', shape: 'group', icon: 'folder', color: '#0078d4', w: 360, h: 230 },

  // AWS
  { kind: 'aws-ec2', category: 'AWS', label: 'AWS EC2', defaultSub: 'Compute Instance', shape: 'card', icon: 'aws-ec2', color: '#ff9900' },
  { kind: 'aws-lambda', category: 'AWS', label: 'AWS Lambda', defaultSub: 'Serverless Fn', shape: 'card', icon: 'aws-lambda', color: '#ff9900' },
  { kind: 'aws-eks', category: 'AWS', label: 'AWS EKS / ECS', defaultSub: 'Containers', shape: 'card', icon: 'aws-eks', color: '#ff9900' },
  { kind: 'aws-apigw', category: 'AWS', label: 'AWS API GW', defaultSub: 'REST / WebSocket', shape: 'hexagon', icon: 'aws-apigw', color: '#ff9900', w: 170, h: 72 },
  { kind: 'aws-rds', category: 'AWS', label: 'AWS RDS', defaultSub: 'Aurora / Postgres', shape: 'cylinder', icon: 'aws-rds', color: '#ff9900', w: 155, h: 78 },
  { kind: 'aws-dynamo', category: 'AWS', label: 'DynamoDB', defaultSub: 'Key-Value NoSQL', shape: 'cylinder', icon: 'aws-dynamo', color: '#ff9900', w: 155, h: 78 },
  { kind: 'aws-s3', category: 'AWS', label: 'AWS S3', defaultSub: 'Object Bucket', shape: 'cylinder', icon: 'aws-s3', color: '#ff9900', w: 155, h: 78 },
  { kind: 'aws-sqs', category: 'AWS', label: 'AWS SQS / SNS', defaultSub: 'Queue / PubSub', shape: 'pill', icon: 'aws-sqs', color: '#ff9900' },
  { kind: 'aws-cloudfront', category: 'AWS', label: 'CloudFront', defaultSub: 'Edge CDN', shape: 'cloud', icon: 'aws-cloudfront', color: '#ff9900', w: 170, h: 78 },
  { kind: 'aws-cognito', category: 'AWS', label: 'AWS Cognito', defaultSub: 'Auth / IAM', shape: 'card', icon: 'aws-cognito', color: '#ff9900' },

  // GCP & DevOps
  { kind: 'gcp-gke', category: 'GCP & DevOps', label: 'GCP GKE', defaultSub: 'Kubernetes Engine', shape: 'card', icon: 'gcp-gke', color: '#4285f4' },
  { kind: 'gcp-cloudrun', category: 'GCP & DevOps', label: 'Cloud Run', defaultSub: 'Serverless Container', shape: 'card', icon: 'gcp-cloudrun', color: '#4285f4' },
  { kind: 'gcp-bigquery', category: 'GCP & DevOps', label: 'BigQuery', defaultSub: 'Analytics Warehouse', shape: 'cylinder', icon: 'gcp-bigquery', color: '#4285f4', w: 155, h: 78 },
  { kind: 'gcp-pubsub', category: 'GCP & DevOps', label: 'GCP Pub/Sub', defaultSub: 'Streaming Bus', shape: 'pill', icon: 'gcp-pubsub', color: '#4285f4' },
  { kind: 'k8s', category: 'GCP & DevOps', label: 'Kubernetes', defaultSub: 'Pods & Ingress', shape: 'card', icon: 'k8s', color: '#326ce5' },
  { kind: 'docker', category: 'GCP & DevOps', label: 'Docker', defaultSub: 'Container Image', shape: 'card', icon: 'docker', color: '#2496ed' },
  { kind: 'kafka', category: 'GCP & DevOps', label: 'Apache Kafka', defaultSub: 'Event Streaming', shape: 'pill', icon: 'kafka', color: '#e4e4e7' },
  { kind: 'redis', category: 'GCP & DevOps', label: 'Redis', defaultSub: 'In-Memory Cache', shape: 'card', icon: 'redis', color: '#ef4444' },
  { kind: 'graphql', category: 'GCP & DevOps', label: 'GraphQL', defaultSub: 'Federated Schema', shape: 'hexagon', icon: 'graphql', color: '#e535ab', w: 170, h: 72 },
  { kind: 'git', category: 'GCP & DevOps', label: 'Git / CI-CD', defaultSub: 'GitHub Actions', shape: 'card', icon: 'git', color: '#f97316' },
  { kind: 'terraform', category: 'GCP & DevOps', label: 'Terraform', defaultSub: 'IaC Provisioning', shape: 'card', icon: 'terraform', color: '#844fba' },
  { kind: 'webhook', category: 'GCP & DevOps', label: 'Webhook', defaultSub: 'HTTP Callback', shape: 'rounded', icon: 'webhook', color: '#22d3ee' },
  { kind: 'terminal', category: 'GCP & DevOps', label: 'CLI / Runner', defaultSub: 'Batch / Cron', shape: 'card', icon: 'terminal', color: '#94a3b8' },
  // SaaS & Data / Platform
  { kind: 'cloudflare', category: 'Security & Infra', label: 'Cloudflare', defaultSub: 'DNS + Zero Trust + Workers', shape: 'cloud', icon: 'cloudflare', color: '#f38020', w: 170, h: 78 },
  { kind: 'datadog', category: 'Security & Infra', label: 'Datadog', defaultSub: 'APM + Metrics', shape: 'card', icon: 'datadog', color: '#632ca6' },
  { kind: 'grafana', category: 'Security & Infra', label: 'Grafana', defaultSub: 'Dashboards + Alerts', shape: 'card', icon: 'grafana', color: '#f46800' },
  { kind: 'istio', category: 'GCP & DevOps', label: 'Istio Mesh', defaultSub: 'mTLS Service Mesh', shape: 'hexagon', icon: 'istio', color: '#466bb0', w: 170, h: 72 },
  { kind: 'helm', category: 'GCP & DevOps', label: 'Helm Chart', defaultSub: 'K8s Release', shape: 'card', icon: 'helm', color: '#0f1689' },
  { kind: 'snowflake', category: 'Data & Messaging', label: 'Snowflake', defaultSub: 'Cloud Data Warehouse', shape: 'cylinder', icon: 'snowflake', color: '#29b5e8', w: 160, h: 78 },
  { kind: 'databricks', category: 'Data & Messaging', label: 'Databricks', defaultSub: 'Lakehouse / Spark', shape: 'card', icon: 'databricks', color: '#ff3621' },
  { kind: 'stripe', category: 'Compute & APIs', label: 'Stripe API', defaultSub: 'Payments & Billing', shape: 'card', icon: 'stripe', color: '#635bff' },
  { kind: 'twilio', category: 'Compute & APIs', label: 'Twilio', defaultSub: 'SMS / Voice / Verify', shape: 'card', icon: 'twilio', color: '#f22f46' },
  { kind: 'm365', category: 'Compute & APIs', label: 'M365 / Teams', defaultSub: 'Copilot / Graph API', shape: 'card', icon: 'm365', color: '#5059c9' },
];

export const TEMPLATES: Array<{ name: string; nodes: ArchNode[]; edges: ArchEdge[] }> = [
  {
    name: 'Microservices & Event Bus',
    nodes: [
      { id: 'vpc1', kind: 'group', shape: 'group', icon: 'folder', label: 'Production VPC', subtitle: 'Private Subnets (10.0.0.0/16)', x: 465, y: 15, w: 475, h: 405, color: '#475569' },
      { id: 'n1', kind: 'client', shape: 'card', icon: 'monitor', label: 'Web Client', subtitle: 'React SPA', x: 40, y: 160, w: 155, h: 68, color: '#38bdf8' },
      { id: 'n2', kind: 'gateway', shape: 'hexagon', icon: 'server', label: 'API Gateway', subtitle: 'Rate Limit + JWT', x: 250, y: 158, w: 170, h: 72, color: '#6366f1' },
      { id: 'n3', kind: 'auth', shape: 'card', icon: 'lock', label: 'Identity Provider', subtitle: 'OAuth2 / OIDC', x: 255, y: 30, w: 160, h: 66, color: '#f59e0b' },
      { id: 'n4', kind: 'service', shape: 'card', icon: 'cpu', label: 'Orders Service', subtitle: 'Node / Fastify', x: 495, y: 65, w: 170, h: 68, color: '#a855f7' },
      { id: 'n5', kind: 'service', shape: 'card', icon: 'cpu', label: 'Billing Service', subtitle: '.NET / gRPC', x: 495, y: 225, w: 170, h: 68, color: '#a855f7' },
      { id: 'n6', kind: 'queue', shape: 'pill', icon: 'message', label: 'Kafka Event Bus', subtitle: 'orders.created', x: 740, y: 155, w: 175, h: 68, color: '#fb923c' },
      { id: 'n7', kind: 'db', shape: 'cylinder', icon: 'database', label: 'Orders DB', subtitle: 'PostgreSQL 16', x: 745, y: 35, w: 160, h: 78, color: '#10b981' },
      { id: 'n8', kind: 'cache', shape: 'card', icon: 'box', label: 'Redis Cache', subtitle: 'Session + Hot Keys', x: 495, y: 335, w: 170, h: 64, color: '#f43f5e' },
    ],
    edges: [
      { id: 'e1', from: 'n1', to: 'n2', label: 'HTTPS / JSON', routing: 'orthogonal' },
      { id: 'e2', from: 'n2', to: 'n3', label: 'Verify JWKS', lineStyle: 'dashed', routing: 'orthogonal' },
      { id: 'e3', from: 'n2', to: 'n4', label: 'REST', routing: 'orthogonal' },
      { id: 'e4', from: 'n2', to: 'n5', label: 'gRPC', routing: 'orthogonal' },
      { id: 'e5', from: 'n4', to: 'n7', label: 'SQL', routing: 'orthogonal' },
      { id: 'e6', from: 'n4', to: 'n6', label: 'Publish Event', lineStyle: 'dashed', routing: 'orthogonal' },
      { id: 'e7', from: 'n6', to: 'n5', label: 'Consume', lineStyle: 'dashed', routing: 'orthogonal' },
      { id: 'e8', from: 'n5', to: 'n8', label: 'Cache R/W', routing: 'orthogonal' },
    ],
  },
  {
    name: 'High-Availability Web Tier',
    nodes: [
      { id: 'h1', kind: 'client', shape: 'card', icon: 'monitor', label: 'Browser / Mobile', subtitle: 'HTTPS', x: 40, y: 160, w: 155, h: 68, color: '#38bdf8' },
      { id: 'h2', kind: 'cdn', shape: 'cloud', icon: 'globe', label: 'Edge CDN', subtitle: 'Static + WAF', x: 240, y: 155, w: 165, h: 78, color: '#22d3ee' },
      { id: 'h3', kind: 'lb', shape: 'card', icon: 'layers', label: 'Load Balancer', subtitle: 'TLS Termination', x: 455, y: 160, w: 160, h: 68, color: '#818cf8' },
      { id: 'h4', kind: 'container', shape: 'card', icon: 'container', label: 'App Cluster', subtitle: 'Auto-Scale Pods', x: 665, y: 160, w: 165, h: 68, color: '#0ea5e9' },
      { id: 'h5', kind: 'db', shape: 'cylinder', icon: 'database', label: 'Primary DB', subtitle: 'Read/Write', x: 890, y: 80, w: 160, h: 78, color: '#10b981' },
      { id: 'h6', kind: 'storage', shape: 'cylinder', icon: 'harddrive', label: 'Media Bucket', subtitle: 'S3 Storage', x: 890, y: 225, w: 160, h: 78, color: '#14b8a6' },
    ],
    edges: [
      { id: 'he1', from: 'h1', to: 'h2', label: 'TLS 1.3', routing: 'orthogonal' },
      { id: 'he2', from: 'h2', to: 'h3', label: 'Origin Forward', routing: 'orthogonal' },
      { id: 'he3', from: 'h3', to: 'h4', label: 'HTTP/2', routing: 'orthogonal' },
      { id: 'he4', from: 'h4', to: 'h5', label: 'Pool', routing: 'orthogonal' },
      { id: 'he5', from: 'h4', to: 'h6', label: 'PutObject', lineStyle: 'dashed', routing: 'orthogonal' },
    ],
  },
  {
    name: 'AI / RAG Agent Pipeline',
    nodes: [
      { id: 'a1', kind: 'client', shape: 'card', icon: 'monitor', label: 'Chat UI', subtitle: 'Streaming SSE', x: 45, y: 165, w: 155, h: 68, color: '#38bdf8' },
      { id: 'a2', kind: 'gateway', shape: 'hexagon', icon: 'server', label: 'AI Gateway', subtitle: 'Auth + Quota', x: 255, y: 163, w: 165, h: 72, color: '#6366f1' },
      { id: 'a3', kind: 'ai', shape: 'card', icon: 'sparkles', label: 'Agent Orchestrator', subtitle: 'Tool Calling + Memory', x: 475, y: 165, w: 185, h: 68, color: '#ec4899' },
      { id: 'a4', kind: 'db', shape: 'cylinder', icon: 'database', label: 'Vector DB', subtitle: 'pgvector / Qdrant', x: 730, y: 65, w: 165, h: 78, color: '#10b981' },
      { id: 'a5', kind: 'external', shape: 'cloud', icon: 'cloud', label: 'LLM Provider', subtitle: 'Gemini / OpenAI', x: 730, y: 245, w: 165, h: 78, color: '#94a3b8' },
      { id: 'a6', kind: 'monitor', shape: 'card', icon: 'activity', label: 'Eval & Traces', subtitle: 'OpenTelemetry', x: 485, y: 315, w: 165, h: 66, color: '#22c55e' },
    ],
    edges: [
      { id: 'ae1', from: 'a1', to: 'a2', label: 'SSE / WS', routing: 'orthogonal' },
      { id: 'ae2', from: 'a2', to: 'a3', label: 'Invoke', routing: 'orthogonal' },
      { id: 'ae3', from: 'a3', to: 'a4', label: 'Top-K Search', routing: 'orthogonal', arrow: 'both' },
      { id: 'ae4', from: 'a3', to: 'a5', label: 'Completions', routing: 'orthogonal', arrow: 'both' },
      { id: 'ae5', from: 'a3', to: 'a6', label: 'Emit Span', lineStyle: 'dashed', routing: 'orthogonal' },
    ],
  },
  {
    name: 'Azure Cloud Microservices',
    nodes: [
      { id: 'az_vnet', kind: 'azure-vnet', shape: 'group', icon: 'folder', label: 'Azure Production VNet', subtitle: 'East US · RG-Prod', x: 455, y: 15, w: 500, h: 390, color: '#0078d4' },
      { id: 'az1', kind: 'user', shape: 'rounded', icon: 'user', label: 'Enterprise Users', subtitle: 'Browser / Mobile', x: 35, y: 165, w: 155, h: 66, color: '#38bdf8' },
      { id: 'az2', kind: 'azure-frontdoor', shape: 'cloud', icon: 'azure-frontdoor', label: 'Azure Front Door', subtitle: 'Global WAF + CDN', x: 240, y: 158, w: 170, h: 78, color: '#0078d4' },
      { id: 'az3', kind: 'azure-entra', shape: 'card', icon: 'azure-entra', label: 'Microsoft Entra ID', subtitle: 'OIDC / Managed Identity', x: 245, y: 30, w: 165, h: 66, color: '#0078d4' },
      { id: 'az4', kind: 'azure-apim', shape: 'hexagon', icon: 'azure-apim', label: 'Azure APIM', subtitle: 'Gateway + Policies', x: 485, y: 160, w: 170, h: 72, color: '#0078d4' },
      { id: 'az5', kind: 'azure-aks', shape: 'card', icon: 'azure-aks', label: 'Azure AKS Cluster', subtitle: 'Microservices Pods', x: 720, y: 70, w: 185, h: 68, color: '#0078d4' },
      { id: 'az6', kind: 'azure-functions', shape: 'card', icon: 'azure-functions', label: 'Azure Functions', subtitle: 'Async Workers', x: 720, y: 245, w: 185, h: 68, color: '#0078d4' },
      { id: 'az7', kind: 'azure-servicebus', shape: 'pill', icon: 'azure-servicebus', label: 'Service Bus', subtitle: 'Topics & Queues', x: 485, y: 295, w: 170, h: 64, color: '#0078d4' },
      { id: 'az8', kind: 'azure-cosmos', shape: 'cylinder', icon: 'azure-cosmos', label: 'Cosmos DB', subtitle: 'Multi-Region NoSQL', x: 965, y: 65, w: 160, h: 78, color: '#0078d4' },
      { id: 'az9', kind: 'azure-keyvault', shape: 'card', icon: 'azure-keyvault', label: 'Key Vault', subtitle: 'Secrets & Certs', x: 965, y: 245, w: 160, h: 68, color: '#0078d4' },
    ],
    edges: [
      { id: 'aze1', from: 'az1', to: 'az2', label: 'HTTPS', routing: 'orthogonal' },
      { id: 'aze2', from: 'az2', to: 'az4', label: 'Private Link', routing: 'orthogonal' },
      { id: 'aze3', from: 'az4', to: 'az3', label: 'Validate JWT', lineStyle: 'dashed', routing: 'orthogonal' },
      { id: 'aze4', from: 'az4', to: 'az5', label: 'REST / gRPC', routing: 'orthogonal' },
      { id: 'aze5', from: 'az5', to: 'az7', label: 'Publish', lineStyle: 'dashed', routing: 'orthogonal' },
      { id: 'aze6', from: 'az7', to: 'az6', label: 'Trigger', lineStyle: 'dashed', routing: 'orthogonal' },
      { id: 'aze7', from: 'az5', to: 'az8', label: 'Read/Write', routing: 'orthogonal' },
      { id: 'aze8', from: 'az6', to: 'az9', label: 'Fetch Secret', lineStyle: 'dotted', routing: 'orthogonal' },
    ],
  },
  {
    name: 'AWS Serverless Event-Driven',
    nodes: [
      { id: 'aw1', kind: 'client', shape: 'card', icon: 'monitor', label: 'Web Client', subtitle: 'SPA / Mobile', x: 40, y: 165, w: 155, h: 68, color: '#38bdf8' },
      { id: 'aw2', kind: 'aws-cloudfront', shape: 'cloud', icon: 'aws-cloudfront', label: 'CloudFront', subtitle: 'Edge CDN + WAF', x: 245, y: 158, w: 170, h: 78, color: '#ff9900' },
      { id: 'aw3', kind: 'aws-apigw', shape: 'hexagon', icon: 'aws-apigw', label: 'AWS API Gateway', subtitle: 'HTTP API', x: 465, y: 160, w: 175, h: 72, color: '#ff9900' },
      { id: 'aw4', kind: 'aws-cognito', shape: 'card', icon: 'aws-cognito', label: 'AWS Cognito', subtitle: 'User Pools', x: 470, y: 35, w: 165, h: 66, color: '#ff9900' },
      { id: 'aw5', kind: 'aws-lambda', shape: 'card', icon: 'aws-lambda', label: 'Order Lambda', subtitle: 'Node 22 / ARM64', x: 700, y: 162, w: 165, h: 68, color: '#ff9900' },
      { id: 'aw6', kind: 'aws-dynamo', shape: 'cylinder', icon: 'aws-dynamo', label: 'DynamoDB', subtitle: 'Single-Table', x: 930, y: 65, w: 160, h: 78, color: '#ff9900' },
      { id: 'aw7', kind: 'aws-sqs', shape: 'pill', icon: 'aws-sqs', label: 'SQS / EventBridge', subtitle: 'Async Queue', x: 700, y: 295, w: 165, h: 64, color: '#ff9900' },
      { id: 'aw8', kind: 'aws-s3', shape: 'cylinder', icon: 'aws-s3', label: 'AWS S3', subtitle: 'Artifacts & Assets', x: 930, y: 245, w: 160, h: 78, color: '#ff9900' },
    ],
    edges: [
      { id: 'awe1', from: 'aw1', to: 'aw2', label: 'HTTPS', routing: 'orthogonal' },
      { id: 'awe2', from: 'aw2', to: 'aw3', label: 'Origin', routing: 'orthogonal' },
      { id: 'awe3', from: 'aw3', to: 'aw4', label: 'Authorizer', lineStyle: 'dashed', routing: 'orthogonal' },
      { id: 'awe4', from: 'aw3', to: 'aw5', label: 'Invoke', routing: 'orthogonal' },
      { id: 'awe5', from: 'aw5', to: 'aw6', label: 'PutItem', routing: 'orthogonal' },
      { id: 'awe6', from: 'aw5', to: 'aw7', label: 'SendMessage', lineStyle: 'dashed', routing: 'orthogonal' },
      { id: 'awe7', from: 'aw2', to: 'aw8', label: 'Static Assets', lineStyle: 'dotted', routing: 'orthogonal' },
    ],
  },
];

export function getPortPoint(node: ArchNode, side: PortSide): { x: number; y: number } {
  switch (side) {
    case 'top':
      return { x: node.x + node.w / 2, y: node.y };
    case 'bottom':
      return { x: node.x + node.w / 2, y: node.y + node.h };
    case 'left':
      return { x: node.x, y: node.y + node.h / 2 };
    case 'right':
      return { x: node.x + node.w, y: node.y + node.h / 2 };
  }
}

export function getBestPorts(
  src: ArchNode,
  dst: ArchNode,
  preferredFrom?: PortSide | 'auto',
  preferredTo?: PortSide | 'auto'
): { fromSide: PortSide; toSide: PortSide } {
  const sx = src.x + src.w / 2;
  const sy = src.y + src.h / 2;
  const dx = dst.x + dst.w / 2;
  const dy = dst.y + dst.h / 2;
  const vx = dx - sx;
  const vy = dy - sy;

  let fromSide: PortSide;
  let toSide: PortSide;

  if (Math.abs(vx) >= Math.abs(vy)) {
    fromSide = vx >= 0 ? 'right' : 'left';
    toSide = vx >= 0 ? 'left' : 'right';
  } else {
    fromSide = vy >= 0 ? 'bottom' : 'top';
    toSide = vy >= 0 ? 'top' : 'bottom';
  }

  return {
    fromSide: preferredFrom && preferredFrom !== 'auto' ? preferredFrom : fromSide,
    toSide: preferredTo && preferredTo !== 'auto' ? preferredTo : toSide,
  };
}

export function computeEdgePath(
  p1: { x: number; y: number },
  p2: { x: number; y: number },
  fromSide: PortSide,
  toSide: PortSide,
  routing: EdgeRouting
): { d: string; labelX: number; labelY: number } {
  if (routing === 'straight') {
    return {
      d: `M ${p1.x} ${p1.y} L ${p2.x} ${p2.y}`,
      labelX: (p1.x + p2.x) / 2,
      labelY: (p1.y + p2.y) / 2,
    };
  }

  if (routing === 'curved') {
    const dist = Math.max(40, Math.hypot(p2.x - p1.x, p2.y - p1.y) * 0.4);
    const dir = (side: PortSide) =>
      side === 'right'
        ? { x: dist, y: 0 }
        : side === 'left'
          ? { x: -dist, y: 0 }
          : side === 'bottom'
            ? { x: 0, y: dist }
            : { x: 0, y: -dist };
    const c1 = dir(fromSide);
    const c2 = dir(toSide);
    const cp1x = p1.x + c1.x;
    const cp1y = p1.y + c1.y;
    const cp2x = p2.x + c2.x;
    const cp2y = p2.y + c2.y;
    // Midpoint on cubic bezier at t = 0.5
    const labelX = 0.125 * p1.x + 0.375 * cp1x + 0.375 * cp2x + 0.125 * p2.x;
    const labelY = 0.125 * p1.y + 0.375 * cp1y + 0.375 * cp2y + 0.125 * p2.y;
    return {
      d: `M ${p1.x} ${p1.y} C ${cp1x} ${cp1y}, ${cp2x} ${cp2y}, ${p2.x} ${p2.y}`,
      labelX,
      labelY,
    };
  }

  // Orthogonal (elbow) routing
  const isHorizFrom = fromSide === 'left' || fromSide === 'right';
  const isHorizTo = toSide === 'left' || toSide === 'right';

  if (isHorizFrom && isHorizTo) {
    const midX = (p1.x + p2.x) / 2;
    return {
      d: `M ${p1.x} ${p1.y} L ${midX} ${p1.y} L ${midX} ${p2.y} L ${p2.x} ${p2.y}`,
      labelX: midX,
      labelY: (p1.y + p2.y) / 2,
    };
  }
  if (!isHorizFrom && !isHorizTo) {
    const midY = (p1.y + p2.y) / 2;
    return {
      d: `M ${p1.x} ${p1.y} L ${p1.x} ${midY} L ${p2.x} ${midY} L ${p2.x} ${p2.y}`,
      labelX: (p1.x + p2.x) / 2,
      labelY: midY,
    };
  }
  if (isHorizFrom && !isHorizTo) {
    return {
      d: `M ${p1.x} ${p1.y} L ${p2.x} ${p1.y} L ${p2.x} ${p2.y}`,
      labelX: (p1.x + p2.x) / 2,
      labelY: p1.y,
    };
  }
  return {
    d: `M ${p1.x} ${p1.y} L ${p1.x} ${p2.y} L ${p2.x} ${p2.y}`,
    labelX: p1.x,
    labelY: (p1.y + p2.y) / 2,
  };
}
