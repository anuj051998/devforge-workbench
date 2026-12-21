import type { ArchIconId, ArchNode, LineStyle } from './archTypes';

export const ICON_OPTIONS: Array<{ id: ArchIconId; label: string }> = [
  { id: 'monitor', label: 'Web / Monitor' },
  { id: 'smartphone', label: 'Mobile' },
  { id: 'globe', label: 'Globe / CDN' },
  { id: 'layers', label: 'Load Balancer' },
  { id: 'server', label: 'Server / Gateway' },
  { id: 'cpu', label: 'Microservice / CPU' },
  { id: 'container', label: 'Container / K8s' },
  { id: 'zap', label: 'Serverless / Trigger' },
  { id: 'sparkles', label: 'AI / LLM' },
  { id: 'database', label: 'SQL Database' },
  { id: 'box', label: 'Cache / Box' },
  { id: 'message', label: 'Queue / Bus' },
  { id: 'harddrive', label: 'Storage / Disk' },
  { id: 'lock', label: 'Auth / Lock' },
  { id: 'shield', label: 'Firewall / WAF' },
  { id: 'activity', label: 'Observability' },
  { id: 'cloud', label: 'Cloud / SaaS' },
  { id: 'folder', label: 'VPC / Group' },
  { id: 'file', label: 'Note / Doc' },
  { id: 'network', label: 'Network' },
  // Azure
  { id: 'azure-aks', label: 'Azure AKS' },
  { id: 'azure-functions', label: 'Azure Functions' },
  { id: 'azure-appservice', label: 'Azure App Service' },
  { id: 'azure-apim', label: 'Azure APIM' },
  { id: 'azure-sql', label: 'Azure SQL' },
  { id: 'azure-cosmos', label: 'Azure Cosmos DB' },
  { id: 'azure-servicebus', label: 'Azure Service Bus' },
  { id: 'azure-storage', label: 'Azure Blob Storage' },
  { id: 'azure-keyvault', label: 'Azure Key Vault' },
  { id: 'azure-entra', label: 'Microsoft Entra ID' },
  { id: 'azure-frontdoor', label: 'Azure Front Door' },
  // AWS
  { id: 'aws-ec2', label: 'AWS EC2' },
  { id: 'aws-lambda', label: 'AWS Lambda' },
  { id: 'aws-eks', label: 'AWS EKS / ECS' },
  { id: 'aws-apigw', label: 'AWS API Gateway' },
  { id: 'aws-rds', label: 'AWS RDS' },
  { id: 'aws-dynamo', label: 'AWS DynamoDB' },
  { id: 'aws-s3', label: 'AWS S3' },
  { id: 'aws-sqs', label: 'AWS SQS / SNS' },
  { id: 'aws-cloudfront', label: 'AWS CloudFront' },
  { id: 'aws-cognito', label: 'AWS Cognito' },
  // GCP & DevOps / General
  { id: 'gcp-gke', label: 'GCP GKE' },
  { id: 'gcp-cloudrun', label: 'GCP Cloud Run' },
  { id: 'gcp-bigquery', label: 'GCP BigQuery' },
  { id: 'gcp-pubsub', label: 'GCP Pub/Sub' },
  { id: 'k8s', label: 'Kubernetes' },
  { id: 'docker', label: 'Docker' },
  { id: 'kafka', label: 'Apache Kafka' },
  { id: 'redis', label: 'Redis' },
  { id: 'graphql', label: 'GraphQL' },
  { id: 'git', label: 'Git / CI-CD' },
  { id: 'terraform', label: 'Terraform' },
  { id: 'user', label: 'User / Actor' },
  { id: 'users', label: 'Users / Team' },
  { id: 'bot', label: 'Bot / Copilot' },
  { id: 'terminal', label: 'CLI / Terminal' },
  { id: 'mail', label: 'Email / SMTP' },
  { id: 'bell', label: 'Alert / Bell' },
  { id: 'search', label: 'Search' },
  { id: 'webhook', label: 'Webhook' },
  // SaaS & Data / Platform
  { id: 'cloudflare', label: 'Cloudflare' },
  { id: 'datadog', label: 'Datadog' },
  { id: 'grafana', label: 'Grafana' },
  { id: 'snowflake', label: 'Snowflake' },
  { id: 'databricks', label: 'Databricks' },
  { id: 'istio', label: 'Istio Mesh' },
  { id: 'helm', label: 'Helm Chart' },
  { id: 'stripe', label: 'Stripe' },
  { id: 'twilio', label: 'Twilio' },
  { id: 'm365', label: 'M365 / Teams' },
  { id: 'none', label: 'No Icon' },
];

export function SvgIconPaths({
  icon,
  color,
  size = 16,
}: {
  icon: ArchIconId;
  color: string;
  size?: number;
}) {
  if (icon === 'none') return null;
  const s = size / 24;
  return (
    <g
      transform={`scale(${s})`}
      fill="none"
      stroke={color}
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {icon === 'monitor' && (
        <>
          <rect x="2" y="3" width="20" height="14" rx="2" />
          <line x1="8" y1="21" x2="16" y2="21" />
          <line x1="12" y1="17" x2="12" y2="21" />
        </>
      )}
      {icon === 'smartphone' && (
        <>
          <rect x="5" y="2" width="14" height="20" rx="2" />
          <line x1="12" y1="18" x2="12.01" y2="18" />
        </>
      )}
      {icon === 'globe' && (
        <>
          <circle cx="12" cy="12" r="10" />
          <line x1="2" y1="12" x2="22" y2="12" />
          <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" />
        </>
      )}
      {icon === 'layers' && (
        <>
          <polygon points="12 2 2 7 12 12 22 7 12 2" />
          <polyline points="2 17 12 22 22 17" />
          <polyline points="2 12 12 17 22 12" />
        </>
      )}
      {icon === 'server' && (
        <>
          <rect x="2" y="2" width="20" height="8" rx="2" />
          <rect x="2" y="14" width="20" height="8" rx="2" />
          <line x1="6" y1="6" x2="6.01" y2="6" />
          <line x1="6" y1="18" x2="6.01" y2="18" />
        </>
      )}
      {icon === 'cpu' && (
        <>
          <rect x="4" y="4" width="16" height="16" rx="2" />
          <rect x="9" y="9" width="6" height="6" />
          <line x1="9" y1="1" x2="9" y2="4" />
          <line x1="15" y1="1" x2="15" y2="4" />
          <line x1="9" y1="20" x2="9" y2="23" />
          <line x1="15" y1="20" x2="15" y2="23" />
          <line x1="20" y1="9" x2="23" y2="9" />
          <line x1="20" y1="14" x2="23" y2="14" />
          <line x1="1" y1="9" x2="4" y2="9" />
          <line x1="1" y1="14" x2="4" y2="14" />
        </>
      )}
      {icon === 'container' && (
        <>
          <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z" />
          <polyline points="3.27 6.96 12 12.01 20.73 6.96" />
          <line x1="12" y1="22.08" x2="12" y2="12" />
        </>
      )}
      {icon === 'zap' && <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" />}
      {icon === 'sparkles' && (
        <>
          <path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z" />
          <path d="M19 3v4" />
          <path d="M21 5h-4" />
        </>
      )}
      {icon === 'database' && (
        <>
          <ellipse cx="12" cy="5" rx="9" ry="3" />
          <path d="M21 12c0 1.66-4 3-9 3s-9-1.34-9-3" />
          <path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5" />
        </>
      )}
      {icon === 'box' && (
        <>
          <path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z" />
          <path d="m3.3 7 8.7 5 8.7-5" />
          <path d="M12 22V12" />
        </>
      )}
      {icon === 'message' && (
        <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
      )}
      {icon === 'harddrive' && (
        <>
          <line x1="22" y1="12" x2="2" y2="12" />
          <path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z" />
          <line x1="6" y1="16" x2="6.01" y2="16" />
          <line x1="10" y1="16" x2="10.01" y2="16" />
        </>
      )}
      {icon === 'lock' && (
        <>
          <rect x="3" y="11" width="18" height="11" rx="2" />
          <path d="M7 11V7a5 5 0 0 1 10 0v4" />
        </>
      )}
      {icon === 'shield' && (
        <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
      )}
      {icon === 'activity' && <polyline points="22 12 18 12 15 21 9 3 6 12 2 12" />}
      {icon === 'cloud' && (
        <path d="M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z" />
      )}
      {icon === 'folder' && (
        <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" />
      )}
      {icon === 'file' && (
        <>
          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
          <polyline points="14 2 14 8 20 8" />
        </>
      )}
      {icon === 'network' && (
        <>
          <rect x="16" y="16" width="6" height="6" rx="1" />
          <rect x="2" y="16" width="6" height="6" rx="1" />
          <rect x="9" y="2" width="6" height="6" rx="1" />
          <path d="M5 16v-3a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v3" />
          <path d="M12 12V8" />
        </>
      )}
      {icon === 'workflow' && (
        <>
          <rect x="3" y="3" width="8" height="8" rx="2" />
          <path d="M7 11v4a2 2 0 0 0 2 2h4" />
          <rect x="13" y="13" width="8" height="8" rx="2" />
        </>
      )}
      {icon === 'key' && (
        <>
          <circle cx="7.5" cy="15.5" r="5.5" />
          <path d="m21 2-9.6 9.6" />
          <path d="m15.5 7.5 3 3L22 7l-3-3" />
        </>
      )}
      {/* Azure Icons */}
      {icon === 'azure-aks' && (
        <>
          <polygon points="12 2 20 6.5 20 17.5 12 22 4 17.5 4 6.5" />
          <circle cx="12" cy="12" r="3" />
          <line x1="12" y1="2" x2="12" y2="9" />
          <line x1="20" y1="17.5" x2="14.6" y2="13.5" />
          <line x1="4" y1="17.5" x2="9.4" y2="13.5" />
        </>
      )}
      {icon === 'azure-functions' && (
        <>
          <polyline points="7 8 3 12 7 16" />
          <polyline points="17 8 21 12 17 16" />
          <polygon points="13 4 9 13 13 13 11 20 16 11 12 11 13 4" fill={color} fillOpacity={0.25} />
        </>
      )}
      {icon === 'azure-appservice' && (
        <>
          <circle cx="12" cy="12" r="9" />
          <path d="M8 15c1.5 1.5 6.5 1.5 8 0" />
          <path d="M7 9.5c2-2 8-2 10 0" />
          <line x1="12" y1="3" x2="12" y2="21" />
        </>
      )}
      {icon === 'azure-apim' && (
        <>
          <path d="M4 17v-5a8 8 0 0 1 16 0v5" />
          <rect x="2" y="16" width="4" height="5" rx="1" />
          <rect x="18" y="16" width="4" height="5" rx="1" />
          <circle cx="12" cy="13" r="2.5" />
        </>
      )}
      {icon === 'azure-sql' && (
        <>
          <ellipse cx="12" cy="5" rx="8" ry="3" />
          <path d="M4 5v14c0 1.66 3.58 3 8 3s8-1.34 8-3V5" />
          <path d="M9 12h6" />
          <path d="M12 9v6" />
        </>
      )}
      {icon === 'azure-cosmos' && (
        <>
          <circle cx="12" cy="12" r="4" />
          <ellipse cx="12" cy="12" rx="10" ry="4" transform="rotate(-30 12 12)" />
          <ellipse cx="12" cy="12" rx="10" ry="4" transform="rotate(30 12 12)" />
        </>
      )}
      {icon === 'azure-servicebus' && (
        <>
          <rect x="2" y="5" width="20" height="4" rx="1" />
          <rect x="2" y="15" width="20" height="4" rx="1" />
          <path d="M6 9v6" />
          <path d="M12 9v6" />
          <path d="M18 9v6" />
        </>
      )}
      {icon === 'azure-storage' && (
        <>
          <rect x="3" y="4" width="18" height="16" rx="2" />
          <rect x="6" y="8" width="5" height="4" rx="0.5" />
          <rect x="13" y="8" width="5" height="4" rx="0.5" />
          <rect x="6" y="14" width="12" height="3" rx="0.5" />
        </>
      )}
      {icon === 'azure-keyvault' && (
        <>
          <circle cx="12" cy="10" r="7" />
          <circle cx="12" cy="10" r="2.5" />
          <path d="M12 12.5V21" />
          <path d="M12 18h3" />
        </>
      )}
      {icon === 'azure-entra' && (
        <>
          <polygon points="12 2 21 18 12 22 3 18" />
          <line x1="12" y1="2" x2="12" y2="22" />
          <line x1="3" y1="18" x2="21" y2="18" />
        </>
      )}
      {icon === 'azure-frontdoor' && (
        <>
          <path d="M5 20V5l9-2v19z" />
          <circle cx="11" cy="12" r="1" />
          <path d="M14 7h5v13h-5" />
        </>
      )}
      {/* AWS Icons */}
      {icon === 'aws-ec2' && (
        <>
          <rect x="6" y="6" width="12" height="12" rx="1.5" />
          <path d="M9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4" />
        </>
      )}
      {icon === 'aws-lambda' && (
        <>
          <rect x="3" y="3" width="18" height="18" rx="3" />
          <path d="M8 17l4-10 4 10" />
          <path d="M9.5 13h5" />
        </>
      )}
      {icon === 'aws-eks' && (
        <>
          <polygon points="12 2 21 7 21 17 12 22 3 17 3 7" />
          <rect x="8.5" y="8.5" width="7" height="7" rx="1" />
        </>
      )}
      {icon === 'aws-apigw' && (
        <>
          <polyline points="8 7 3 12 8 17" />
          <polyline points="16 7 21 12 16 17" />
          <line x1="14" y1="5" x2="10" y2="19" />
        </>
      )}
      {icon === 'aws-rds' && (
        <>
          <ellipse cx="12" cy="5" rx="8" ry="3" />
          <path d="M4 5v14c0 1.66 3.58 3 8 3s8-1.34 8-3V5" />
          <path d="M4 12c0 1.66 3.58 3 8 3s8-1.34 8-3" />
        </>
      )}
      {icon === 'aws-dynamo' && (
        <>
          <ellipse cx="12" cy="5" rx="8" ry="2.5" />
          <path d="M4 5v14c0 1.4 3.58 2.5 8 2.5s8-1.1 8-2.5V5" />
          <polygon points="13 9 9 14 12 14 11 19 15 14 12 14" />
        </>
      )}
      {icon === 'aws-s3' && (
        <>
          <path d="M4 6l2 14a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2l2-14" />
          <ellipse cx="12" cy="6" rx="8" ry="2.5" />
        </>
      )}
      {icon === 'aws-sqs' && (
        <>
          <rect x="2" y="6" width="5" height="12" rx="1" />
          <rect x="9.5" y="6" width="5" height="12" rx="1" />
          <rect x="17" y="6" width="5" height="12" rx="1" />
        </>
      )}
      {icon === 'aws-cloudfront' && (
        <>
          <circle cx="12" cy="12" r="9" />
          <circle cx="12" cy="12" r="4" />
          <line x1="12" y1="3" x2="12" y2="8" />
          <line x1="12" y1="16" x2="12" y2="21" />
          <line x1="3" y1="12" x2="8" y2="12" />
          <line x1="16" y1="12" x2="21" y2="12" />
        </>
      )}
      {icon === 'aws-cognito' && (
        <>
          <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
          <circle cx="12" cy="10" r="2.5" />
          <path d="M8.5 16c.8-1.5 2.1-2.2 3.5-2.2s2.7.7 3.5 2.2" />
        </>
      )}
      {/* GCP & DevOps / General */}
      {icon === 'gcp-gke' && (
        <>
          <polygon points="12 2 20.5 7 20.5 17 12 22 3.5 17 3.5 7" />
          <polygon points="12 7 16.5 9.5 16.5 14.5 12 17 7.5 14.5 7.5 9.5" />
        </>
      )}
      {icon === 'gcp-cloudrun' && (
        <>
          <polygon points="5 4 19 12 5 20 8 12" />
          <line x1="16" y1="5" x2="21" y2="12" />
          <line x1="16" y1="19" x2="21" y2="12" />
        </>
      )}
      {icon === 'gcp-bigquery' && (
        <>
          <circle cx="11" cy="11" r="7" />
          <line x1="16" y1="16" x2="21" y2="21" />
          <line x1="8" y1="14" x2="8" y2="11" />
          <line x1="11" y1="14" x2="11" y2="8" />
          <line x1="14" y1="14" x2="14" y2="10" />
        </>
      )}
      {icon === 'gcp-pubsub' && (
        <>
          <circle cx="12" cy="12" r="3" />
          <circle cx="5" cy="6" r="2" />
          <circle cx="19" cy="6" r="2" />
          <circle cx="5" cy="18" r="2" />
          <circle cx="19" cy="18" r="2" />
          <line x1="6.7" y1="7.5" x2="9.8" y2="10.2" />
          <line x1="17.3" y1="7.5" x2="14.2" y2="10.2" />
          <line x1="6.7" y1="16.5" x2="9.8" y2="13.8" />
          <line x1="17.3" y1="16.5" x2="14.2" y2="13.8" />
        </>
      )}
      {icon === 'k8s' && (
        <>
          <polygon points="12 2 20 6 22 14 16 21 8 21 2 14 4 6" />
          <circle cx="12" cy="12" r="3" />
          <line x1="12" y1="2" x2="12" y2="9" />
          <line x1="20" y1="6" x2="14.5" y2="10.5" />
          <line x1="16" y1="21" x2="13.5" y2="14.5" />
          <line x1="8" y1="21" x2="10.5" y2="14.5" />
          <line x1="4" y1="6" x2="9.5" y2="10.5" />
        </>
      )}
      {icon === 'docker' && (
        <>
          <rect x="4" y="10" width="3.5" height="3.5" />
          <rect x="8.5" y="10" width="3.5" height="3.5" />
          <rect x="13" y="10" width="3.5" height="3.5" />
          <rect x="8.5" y="5.5" width="3.5" height="3.5" />
          <path d="M2 15h19c-.5 4-4 6-9.5 6S2.5 19 2 15z" />
        </>
      )}
      {icon === 'kafka' && (
        <>
          <circle cx="12" cy="12" r="3" />
          <circle cx="12" cy="4" r="2" />
          <circle cx="19" cy="16" r="2" />
          <circle cx="5" cy="16" r="2" />
          <line x1="12" y1="6" x2="12" y2="9" />
          <line x1="17.2" y1="15" x2="14.6" y2="13.5" />
          <line x1="6.8" y1="15" x2="9.4" y2="13.5" />
        </>
      )}
      {icon === 'redis' && (
        <>
          <polygon points="12 3 21 7.5 12 12 3 7.5" />
          <polyline points="3 12 12 16.5 21 12" />
          <polyline points="3 16.5 12 21 21 16.5" />
        </>
      )}
      {icon === 'graphql' && (
        <>
          <polygon points="12 2 20.6 7 20.6 17 12 22 3.4 17 3.4 7" />
          <polygon points="12 4 19 16.5 5 16.5" />
        </>
      )}
      {icon === 'git' && (
        <>
          <circle cx="6" cy="6" r="2.5" />
          <circle cx="6" cy="18" r="2.5" />
          <circle cx="18" cy="12" r="2.5" />
          <line x1="6" y1="8.5" x2="6" y2="15.5" />
          <path d="M8.5 6h4a4 4 0 0 1 4 4" />
        </>
      )}
      {icon === 'terraform' && (
        <>
          <polygon points="3 3 9 6.5 9 13.5 3 10" />
          <polygon points="10.5 7 16.5 10.5 16.5 17.5 10.5 14" />
          <polygon points="10.5 15.5 16.5 19 16.5 22 10.5 18.5" />
          <polygon points="18 7 22 4.5 22 11.5 18 14" />
        </>
      )}
      {icon === 'user' && (
        <>
          <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
          <circle cx="12" cy="7" r="4" />
        </>
      )}
      {icon === 'users' && (
        <>
          <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
          <circle cx="9" cy="7" r="4" />
          <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
          <path d="M16 3.13a4 4 0 0 1 0 7.75" />
        </>
      )}
      {icon === 'bot' && (
        <>
          <rect x="3" y="8" width="18" height="12" rx="2" />
          <path d="M12 8V4H8" />
          <line x1="9" y1="14" x2="9.01" y2="14" />
          <line x1="15" y1="14" x2="15.01" y2="14" />
        </>
      )}
      {icon === 'terminal' && (
        <>
          <polyline points="4 17 10 11 4 5" />
          <line x1="12" y1="19" x2="20" y2="19" />
        </>
      )}
      {icon === 'mail' && (
        <>
          <rect x="2" y="4" width="20" height="16" rx="2" />
          <polyline points="22 6 12 13 2 6" />
        </>
      )}
      {icon === 'bell' && (
        <>
          <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
          <path d="M13.73 21a2 2 0 0 1-3.46 0" />
        </>
      )}
      {icon === 'search' && (
        <>
          <circle cx="11" cy="11" r="8" />
          <line x1="21" y1="21" x2="16.65" y2="16.65" />
        </>
      )}
      {icon === 'webhook' && (
        <>
          <path d="M18 16.98h-5.99c-1.1 0-1.95.94-2.48 1.9A4 4 0 0 1 2 17c.01-.7.2-1.4.57-2" />
          <path d="m6 17 3.13-5.78c.53-.97.1-2.18-.5-3.1a4 4 0 1 1 6.89-4.06" />
          <path d="m12 6 3.13 5.73C15.66 12.7 16.9 13 18 13a4 4 0 0 1 0 8" />
        </>
      )}
      {/* SaaS & Data / Platform */}
      {icon === 'cloudflare' && (
        <>
          <path d="M17.5 18H7a5 5 0 0 1-.8-9.93 6 6 0 0 1 11.45 1.18A3.5 3.5 0 0 1 17.5 18Z" />
          <path d="M8 14l2-3 2 2 3-4" />
        </>
      )}
      {icon === 'datadog' && (
        <>
          <path d="M5 7l3-3 4 2 4-2 3 3-1 6-6 7-6-7z" />
          <circle cx="9.5" cy="11" r="1" />
          <circle cx="14.5" cy="11" r="1" />
        </>
      )}
      {icon === 'grafana' && (
        <>
          <circle cx="12" cy="12" r="8" />
          <path d="M12 4a8 8 0 0 1 7.5 5.2" />
          <circle cx="12" cy="12" r="3" />
          <line x1="12" y1="9" x2="15" y2="6" />
        </>
      )}
      {icon === 'snowflake' && (
        <>
          <line x1="12" y1="2" x2="12" y2="22" />
          <line x1="3.3" y1="7" x2="20.7" y2="17" />
          <line x1="20.7" y1="7" x2="3.3" y2="17" />
          <polyline points="9 5 12 8 15 5" />
          <polyline points="9 19 12 16 15 19" />
        </>
      )}
      {icon === 'databricks' && (
        <>
          <polygon points="12 3 21 7.5 12 12 3 7.5" />
          <polyline points="3 12 12 16.5 21 12" />
          <polyline points="3 16.5 12 21 21 16.5" />
        </>
      )}
      {icon === 'istio' && (
        <>
          <polygon points="12 2 18 16 12 14 6 16" />
          <path d="M5 19h14l-7 3z" />
        </>
      )}
      {icon === 'helm' && (
        <>
          <circle cx="12" cy="12" r="7" />
          <circle cx="12" cy="12" r="2" />
          <line x1="12" y1="2" x2="12" y2="22" />
          <line x1="2" y1="12" x2="22" y2="12" />
        </>
      )}
      {icon === 'stripe' && (
        <>
          <rect x="3" y="4" width="18" height="16" rx="3" />
          <path d="M15 9.5c0-1.1-1.3-1.8-3-1.8s-3 .7-3 1.7c0 2.2 6 1.2 6 3.7 0 1.1-1.3 1.9-3 1.9s-3-.8-3-2" />
        </>
      )}
      {icon === 'twilio' && (
        <>
          <circle cx="12" cy="12" r="9" />
          <circle cx="9" cy="9" r="1.5" />
          <circle cx="15" cy="9" r="1.5" />
          <circle cx="9" cy="15" r="1.5" />
          <circle cx="15" cy="15" r="1.5" />
        </>
      )}
      {icon === 'm365' && (
        <>
          <rect x="3" y="5" width="11" height="14" rx="2" />
          <rect x="14" y="8" width="7" height="10" rx="2" />
          <circle cx="17.5" cy="5.5" r="1.5" />
          <line x1="6.5" y1="10" x2="10.5" y2="10" />
          <line x1="8.5" y1="10" x2="8.5" y2="15" />
        </>
      )}
    </g>
  );
}

export function PaletteIcon({
  icon,
  color,
  size = 15,
}: {
  icon: ArchIconId;
  color: string;
  size?: number;
}) {
  if (icon === 'none') {
    return (
      <span
        className="inline-block shrink-0 rounded-sm border"
        style={{ width: size, height: size, borderColor: color }}
      />
    );
  }
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="shrink-0">
      <SvgIconPaths icon={icon} color={color} size={size} />
    </svg>
  );
}

export function dashArrayFor(style?: LineStyle, fallbackDashed?: boolean): string | undefined {
  if (style === 'dashed' || (!style && fallbackDashed)) return '6 4';
  if (style === 'dotted') return '2 4';
  return undefined;
}

export function SvgNodeShape({
  node,
  stroke,
  strokeWidth,
  isLight = false,
}: {
  node: ArchNode;
  stroke: string;
  strokeWidth: number;
  isLight?: boolean;
}) {
  const { w, h, shape, color } = node;
  const fill =
    node.fill ||
    (shape === 'group'
      ? isLight
        ? 'rgba(226,232,240,0.38)'
        : 'rgba(39,39,42,0.22)'
      : shape === 'note'
        ? isLight
          ? '#fef9c3'
          : 'rgba(234,179,8,0.14)'
        : isLight
          ? '#ffffff'
          : '#18181b');
  const dash =
    shape === 'group'
      ? dashArrayFor(node.borderStyle, true)
      : dashArrayFor(node.borderStyle, false);

  if (shape === 'diamond') {
    const pts = `${w / 2},0 ${w},${h / 2} ${w / 2},${h} 0,${h / 2}`;
    return (
      <polygon
        points={pts}
        fill={fill}
        stroke={stroke}
        strokeWidth={strokeWidth}
        strokeDasharray={dash}
      />
    );
  }

  if (shape === 'hexagon') {
    const inset = Math.min(18, w * 0.14);
    const pts = `${inset},0 ${w - inset},0 ${w},${h / 2} ${w - inset},${h} ${inset},${h} 0,${h / 2}`;
    return (
      <polygon
        points={pts}
        fill={fill}
        stroke={stroke}
        strokeWidth={strokeWidth}
        strokeDasharray={dash}
      />
    );
  }

  if (shape === 'circle') {
    return (
      <ellipse
        cx={w / 2}
        cy={h / 2}
        rx={w / 2}
        ry={h / 2}
        fill={fill}
        stroke={stroke}
        strokeWidth={strokeWidth}
        strokeDasharray={dash}
      />
    );
  }

  if (shape === 'cylinder') {
    const ry = Math.min(10, h * 0.15);
    const d = `M 0 ${ry} A ${w / 2} ${ry} 0 0 1 ${w} ${ry} L ${w} ${h - ry} A ${w / 2} ${ry} 0 0 1 0 ${h - ry} Z`;
    return (
      <g>
        <path d={d} fill={fill} stroke={stroke} strokeWidth={strokeWidth} strokeDasharray={dash} />
        <ellipse
          cx={w / 2}
          cy={ry}
          rx={w / 2}
          ry={ry}
          fill={fill}
          stroke={stroke}
          strokeWidth={strokeWidth}
        />
      </g>
    );
  }

  if (shape === 'cloud') {
    return (
      <g>
        <rect
          width={w}
          height={h}
          rx={h * 0.42}
          fill={fill}
          stroke={stroke}
          strokeWidth={strokeWidth}
          strokeDasharray={dash}
        />
        <rect
          x={3}
          y={3}
          width={w - 6}
          height={h - 6}
          rx={h * 0.38}
          fill="none"
          stroke={color}
          strokeOpacity={0.25}
          strokeWidth={1}
        />
      </g>
    );
  }

  if (shape === 'note') {
    const fold = 14;
    const d = `M 0 0 L ${w - fold} 0 L ${w} ${fold} L ${w} ${h} L 0 ${h} Z`;
    return (
      <g>
        <path d={d} fill={fill} stroke={stroke} strokeWidth={strokeWidth} />
        <path
          d={`M ${w - fold} 0 L ${w - fold} ${fold} L ${w} ${fold}`}
          fill="none"
          stroke={stroke}
          strokeWidth={1.2}
        />
      </g>
    );
  }

  const rx = shape === 'pill' ? h / 2 : shape === 'rounded' ? 12 : 10;
  return (
    <g>
      <rect
        width={w}
        height={h}
        rx={rx}
        fill={fill}
        stroke={stroke}
        strokeWidth={strokeWidth}
        strokeDasharray={dash}
      />
      {(shape === 'card' || shape === 'group') && (
        <rect width={w} height={5} rx={2} fill={color} opacity={0.85} />
      )}
    </g>
  );
}
