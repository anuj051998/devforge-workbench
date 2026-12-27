import { FileCode2, Play, Upload } from 'lucide-react';
import { useState } from 'react';
import type { GrpcServiceInfo, KeyValuePair } from '../../../shared/types';
import { api } from '../../api';
import { CodeEditor } from '../../components/CodeEditor';
import { JsonHighlight } from '../../components/JsonHighlight';
import { KeyValueEditor } from '../../components/KeyValueEditor';
import { ResizableSplit } from '../../components/ResizableSplit';
import { AppCollapsible, AppSelect } from '../../components/shared/ui';
import { ErrorGuideCallout } from '../../components/shared/ErrorGuideCallout';
import { ToolHistoryDrawer } from '../../components/shared/ToolHistoryDrawer';
import { useToast } from '../../components/ToastProvider';
import { usePersistedToolState } from '../../state/toolStateStore';

const GRPC_NONE = '__none__';

const SAMPLE_PROTO = `syntax = "proto3";
package helloworld;

service Greeter {
  rpc SayHello (HelloRequest) returns (HelloReply);
}

message HelloRequest {
  string name = 1;
}

message HelloReply {
  string message = 1;
}`;

export function GrpcPage() {
  const [target, setTarget] = usePersistedToolState('grpc', 'target', '127.0.0.1:50051');
  const [useTls, setUseTls] = usePersistedToolState('grpc', 'useTls', false);
  const [protoPath, setProtoPath] = usePersistedToolState('grpc', 'protoPath', '');
  const [protoContent, setProtoContent] = usePersistedToolState('grpc', 'protoContent', SAMPLE_PROTO);
  const [services, setServices] = usePersistedToolState<GrpcServiceInfo[]>('grpc', 'services', []);
  const [selectedService, setSelectedService] = usePersistedToolState('grpc', 'selectedService', '');
  const [selectedMethod, setSelectedMethod] = usePersistedToolState('grpc', 'selectedMethod', '');
  const [payloadJson, setPayloadJson] = usePersistedToolState('grpc', 'payloadJson', '{\n  "name": "DevForgeWorkbench"\n}');
  const [metadata, setMetadata] = usePersistedToolState<KeyValuePair[]>('grpc', 'metadata', []);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = usePersistedToolState<{ durationMs: number; response: unknown } | null>('grpc', 'result', null);
  const [error, setError] = useState('');
  const { notify } = useToast();

  const handleInspect = async () => {
    setError('');
    try {
      const res = await api.inspectProto(
        protoPath.trim() ? undefined : protoContent,
        protoPath.trim() || undefined
      );
      setServices(res.services);
      if (res.services.length > 0) {
        setSelectedService(res.services[0].fullName);
        setSelectedMethod(res.services[0].methods[0]?.name ?? '');
      }
      notify(`Loaded ${res.services.length} gRPC service(s)`, 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to load .proto';
      setError(msg);
      notify(msg, 'error');
    }
  };

  const handleInvoke = async () => {
    if (!selectedService || !selectedMethod) return;
    setLoading(true);
    setError('');
    try {
      const res = await api.invokeGrpc({
        target,
        serviceFullName: selectedService,
        methodName: selectedMethod,
        payloadJson,
        metadata,
        useTls,
        protoPath: protoPath.trim() || undefined,
        protoContent: protoPath.trim() ? undefined : protoContent,
      });
      setResult(res);
      notify(`gRPC call succeeded (${res.durationMs}ms)`, 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'gRPC invocation failed';
      setError(msg);
      notify(msg, 'error');
    } finally {
      setLoading(false);
    }
  };

  const activeSvc = services.find((s) => s.fullName === selectedService);

  return (
    <div className="flex h-full flex-1 flex-col overflow-hidden bg-zinc-950 p-5 text-xs">
      <div className="mb-4 flex items-center gap-2 border-b border-zinc-800 pb-3">
        <FileCode2 className="h-5 w-5 text-sky-400" />
        <div>
          <h1 className="text-base font-bold text-zinc-100">gRPC Studio</h1>
          <p className="text-zinc-500">
            Load a <code className="text-zinc-300">.proto</code> definition, inspect services/methods, and invoke gRPC endpoints.
          </p>
        </div>
      </div>

      {/* Target + Method Bar */}
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <input
          type="text"
          value={target}
          onChange={(e) => setTarget(e.target.value)}
          placeholder="127.0.0.1:50051"
          className="w-56 rounded border border-zinc-700 bg-zinc-900 px-3 py-2 font-mono text-zinc-100"
        />
        <label className="inline-flex items-center gap-1.5 rounded border border-zinc-800 bg-zinc-900/50 px-2.5 py-2 text-zinc-300">
          <input
            type="checkbox"
            checked={useTls}
            onChange={(e) => setUseTls(e.target.checked)}
            className="accent-indigo-500"
          />
          TLS
        </label>
        <AppSelect
          ariaLabel="gRPC Service"
          value={selectedService || GRPC_NONE}
          onValueChange={(val) => {
            const nextSvc = val === GRPC_NONE ? '' : val;
            setSelectedService(nextSvc);
            const svc = services.find((s) => s.fullName === nextSvc);
            setSelectedMethod(svc?.methods[0]?.name ?? '');
          }}
          options={[
            { value: GRPC_NONE, label: 'Select Service (Load .proto first)' },
            ...services.map((s) => ({ value: s.fullName, label: s.fullName })),
          ]}
          className="h-9 flex-1 font-mono"
        />
        <AppSelect
          ariaLabel="gRPC Method"
          value={selectedMethod || GRPC_NONE}
          onValueChange={(val) => setSelectedMethod(val === GRPC_NONE ? '' : val)}
          options={[
            { value: GRPC_NONE, label: 'Select Method' },
            ...(activeSvc?.methods ?? []).map((m) => ({ value: m.name, label: m.name })),
          ]}
          className="h-9 w-48 font-mono"
        />
        <button
          type="button"
          disabled={loading || !selectedService || !selectedMethod}
          onClick={handleInvoke}
          className="inline-flex items-center gap-1.5 rounded bg-indigo-600 px-4 py-2 font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
        >
          <Play className="h-3.5 w-3.5 fill-current" />
          {loading ? 'Calling...' : 'Invoke'}
        </button>
        <ToolHistoryDrawer
          tool="grpc"
          onSelect={(item) => {
            const req = item.request as { target?: string; serviceFullName?: string; methodName?: string; payloadJson?: string } | undefined;
            const res = item.response as { durationMs: number; response: unknown } | undefined;
            if (req?.target) setTarget(req.target);
            if (req?.serviceFullName) setSelectedService(req.serviceFullName);
            if (req?.methodName) setSelectedMethod(req.methodName);
            if (req?.payloadJson) setPayloadJson(req.payloadJson);
            if (res) setResult(res);
          }}
        />
      </div>

      {error && (
        <div className="mb-3 overflow-hidden rounded border border-rose-500/40">
          <ErrorGuideCallout error={error} />
        </div>
      )}

      <ResizableSplit
        storageKey="lp-split-grpc"
        className="flex-1 overflow-hidden"
        leftClassName="pr-3"
        rightClassName="pl-3"
        left={
          <div className="flex h-full flex-col gap-3 overflow-y-auto pr-1">
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={protoPath}
                onChange={(e) => setProtoPath(e.target.value)}
                placeholder="Optional local .proto file path"
                className="flex-1 rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 font-mono text-zinc-100"
              />
              <label className="inline-flex cursor-pointer items-center gap-1 rounded border border-zinc-700 bg-zinc-800 px-2.5 py-1.5 text-zinc-200 hover:bg-zinc-700">
                <Upload className="h-3.5 w-3.5" />
                .proto
                <input
                  type="file"
                  accept=".proto"
                  className="hidden"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (!f) return;
                    setProtoPath('');
                    setProtoContent(await f.text());
                  }}
                />
              </label>
              <button
                type="button"
                onClick={handleInspect}
                className="rounded bg-emerald-600 px-3 py-1.5 font-semibold text-white hover:bg-emerald-500"
              >
                Load .proto
              </button>
            </div>

            <CodeEditor
              rows={7}
              ariaLabel="Proto definition"
              value={protoContent}
              onChange={setProtoContent}
            />

            <div>
              <div className="mb-1 flex items-center justify-between">
                <span className="font-semibold text-zinc-400">Request Message JSON</span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      try {
                        setPayloadJson(JSON.stringify(JSON.parse(payloadJson), null, 2));
                      } catch {
                        notify('Invalid JSON payload', 'error');
                      }
                    }}
                    className="rounded border border-zinc-800 bg-zinc-900 px-2 py-0.5 text-[11px] text-zinc-300 hover:bg-zinc-800"
                  >
                    Format
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setPayloadJson('{\n  "id": "{{$guid}}",\n  "name": "{{$randomFullName}}"\n}')
                    }
                    className="rounded border border-zinc-800 bg-zinc-900 px-2 py-0.5 text-[11px] text-indigo-300 hover:bg-zinc-800"
                  >
                    Sample JSON
                  </button>
                </div>
              </div>
              <CodeEditor
                rows={6}
                ariaLabel="gRPC request JSON"
                value={payloadJson}
                onChange={setPayloadJson}
              />
            </div>

            <AppCollapsible title={`gRPC Metadata (${metadata.length})`}>
              <KeyValueEditor items={metadata} onChange={setMetadata} />
            </AppCollapsible>
          </div>
        }
        right={
          <div className="flex h-full flex-col overflow-hidden rounded-lg border border-zinc-800 bg-zinc-900/30">
            <div className="flex items-center justify-between border-b border-zinc-800 px-3 py-2">
              <span className="font-semibold text-zinc-300">gRPC Response</span>
              {result && (
                <span className="font-mono text-emerald-400">{result.durationMs} ms</span>
              )}
            </div>
            <div className="flex-1 overflow-auto p-3">
              {result ? (
                <JsonHighlight code={JSON.stringify(result.response, null, 2)} />
              ) : (
                <div className="py-12 text-center text-zinc-500">
                  Load a .proto file, pick a service/method, and click Invoke.
                </div>
              )}
            </div>
          </div>
        }
      />
    </div>
  );
}
