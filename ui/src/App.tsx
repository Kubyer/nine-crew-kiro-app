import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  useAppApi,
  useAppEvents,
  useAppInfo,
  useNavBadge,
  useNotify,
} from '@kirocrew/app-sdk'
import {
  Badge,
  Btn,
  Card,
  CardTitle,
  EmptyState,
  PageHeader,
  StatCard,
} from '@kirocrew/app-sdk/ui'
import {
  CheckCircle2,
  FolderTree,
  OctagonX,
  RefreshCw,
  ShieldCheck,
  Terminal,
} from 'lucide-react'

const DAEMON_HTTP = 'http://127.0.0.1:9090'
const DAEMON_WS = 'ws://127.0.0.1:9090/ws'

interface AgentSummary {
  id: string
  status: string
  model?: string
  task?: string
}

interface GateSummary {
  id: string
  status?: string
  state?: string
  agent_id?: string
  action?: string
  target?: string
  command?: string
  risk_reason?: string
  policy_rule?: string
  blast_radius?: string
  created_at?: string
}

interface SpecSummary {
  name: string
  status: string
  pbt_status?: string
}

interface ForecastSummary {
  engine?: string
  predicted_tokens_15m?: number
  upper_95?: number
  anomaly_score?: number
  circuit_breaker_tripped?: boolean
  forecast_latency_ms?: number
}

interface OTelSummary {
  llm_calls_per_task?: number
  deterministic_containment_pct?: number
  e2e_p50_ms?: number
  e2e_p95_ms?: number
  ninep_rtt_p50_us?: number
  total_tokens_per_task?: number
  wire_payload_bytes?: number
}

interface SnapshotPayload {
  agents?: AgentSummary[] | Record<string, AgentSummary>
  gates?: GateSummary[] | Record<string, GateSummary>
  specs?: SpecSummary[] | Record<string, SpecSummary>
  forecast?: ForecastSummary
  otel?: OTelSummary
  sidecar_engine?: string
}

interface TreeEntry {
  path: string
  is_dir?: boolean
  size?: number
}

function normalizeList<T extends { id?: string; name?: string }>(
  input: T[] | Record<string, T> | undefined,
): T[] {
  if (!input) return []
  if (Array.isArray(input)) return input
  return Object.entries(input).map(([key, value]) => ({
    ...value,
    id: value.id ?? key,
    name: value.name ?? key,
  }))
}

function isGatePending(gate: GateSummary): boolean {
  const s = (gate.status ?? gate.state ?? '').toUpperCase()
  return s === 'PENDING_HUMAN' || s === 'BLOCKED'
}

export default function NineCrewControlApp() {
  const api = useAppApi()
  const appInfo = useAppInfo()
  const notify = useNotify()
  const setNavBadge = useNavBadge()

  const [snapshot, setSnapshot] = useState<SnapshotPayload | null>(null)
  const [treePaths, setTreePaths] = useState<string[]>([])
  const [selectedPath, setSelectedPath] = useState<string>('/forecast/burn')
  const [fileContent, setFileContent] = useState<string>('')
  const [hostStatus, setHostStatus] = useState<string>('checking')
  const [daemonError, setDaemonError] = useState<string | null>(null)
  const [wsConnected, setWsConnected] = useState<boolean>(false)
  const [busyAction, setBusyAction] = useState<string | null>(null)

  const active = appInfo.active ?? true
  const wsRef = useRef<WebSocket | null>(null)
  const selectedPathRef = useRef<string>(selectedPath)
  selectedPathRef.current = selectedPath

  const readNineP = useCallback(async (path: string) => {
    setSelectedPath(path)
    try {
      const res = await fetch(
        `${DAEMON_HTTP}/api/9p/read?path=${encodeURIComponent(path)}`,
      )
      if (!res.ok) {
        setFileContent(`Read failed (${res.status})`)
        return
      }
      const text = await res.text()
      try {
        const parsed = JSON.parse(text) as { content?: string; data?: string }
        if (typeof parsed.content === 'string') {
          setFileContent(parsed.content)
          return
        }
        if (typeof parsed.data === 'string') {
          setFileContent(parsed.data)
          return
        }
      } catch {
        // Plain text payload from 9P read
      }
      setFileContent(text)
    } catch (err) {
      setFileContent(err instanceof Error ? err.message : 'Unable to reach 9P reader')
    }
  }, [])

  const loadSnapshot = useCallback(async () => {
    try {
      const res = await fetch(`${DAEMON_HTTP}/api/snapshot`)
      if (!res.ok) {
        throw new Error(`HTTP ${res.status} from ${DAEMON_HTTP}/api/snapshot`)
      }
      const data = (await res.json()) as SnapshotPayload
      setSnapshot(data)
      setDaemonError(null)

      const treeRes = await fetch(`${DAEMON_HTTP}/api/9p/tree`)
      if (treeRes.ok) {
        const treeJson = (await treeRes.json()) as
          | string[]
          | { paths?: string[]; entries?: TreeEntry[]; nodes?: TreeEntry[] }
        if (Array.isArray(treeJson)) {
          setTreePaths(treeJson)
        } else if (Array.isArray(treeJson.paths)) {
          setTreePaths(treeJson.paths)
        } else if (Array.isArray(treeJson.nodes)) {
          setTreePaths(treeJson.nodes.filter((e) => !e.is_dir).map((e) => e.path))
        } else if (Array.isArray(treeJson.entries)) {
          setTreePaths(treeJson.entries.filter((e) => !e.is_dir).map((e) => e.path))
        }
      }
    } catch (err) {
      setDaemonError(
        err instanceof Error ? err.message : '9Crew daemon unreachable at 127.0.0.1:9090',
      )
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    api
      .get('/api/status')
      .then(() => {
        if (!cancelled) setHostStatus('connected')
      })
      .catch(() => {
        if (!cancelled) setHostStatus('standalone')
      })
    return () => {
      cancelled = true
    }
  }, [api])

  useEffect(() => {
    if (!active) return
    void loadSnapshot()
    void readNineP(selectedPathRef.current)

    const ws = new WebSocket(DAEMON_WS)
    wsRef.current = ws
    ws.onopen = () => setWsConnected(true)
    ws.onclose = () => setWsConnected(false)
    ws.onerror = () => setWsConnected(false)
    ws.onmessage = (event) => {
      try {
        const frame = JSON.parse(String(event.data)) as { snapshot?: SnapshotPayload }
        if (frame.snapshot) {
          setSnapshot(frame.snapshot)
          setDaemonError(null)
          void readNineP(selectedPathRef.current)
          return
        }
      } catch {
        // Fallback to HTTP snapshot refresh on non-JSON or partial frame
      }
      void loadSnapshot()
      void readNineP(selectedPathRef.current)
    }

    return () => {
      ws.close()
      wsRef.current = null
    }
  }, [active, loadSnapshot, readNineP])

  useAppEvents('notification', () => {
    if (active) void loadSnapshot()
  })

  const agents = useMemo(() => normalizeList(snapshot?.agents), [snapshot?.agents])
  const gates = useMemo(() => normalizeList(snapshot?.gates), [snapshot?.gates])
  const specs = useMemo(() => normalizeList(snapshot?.specs), [snapshot?.specs])

  const pendingGates = useMemo(() => gates.filter(isGatePending), [gates])
  const activeGate = pendingGates[0] ?? null

  useEffect(() => {
    setNavBadge(pendingGates.length)
  }, [pendingGates.length, setNavBadge])

  const handleDecision = async (gateId: string, decision: 'approve' | 'halt') => {
    setBusyAction(`gate:${decision}`)
    try {
      const res = await fetch(
        `${DAEMON_HTTP}/api/gates/${encodeURIComponent(gateId)}/decision`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            decision,
            actor: 'human',
            reason:
              decision === 'approve'
                ? 'Approved via Kiro Crew 9Crew panel'
                : 'Halted via Kiro Crew 9Crew panel',
          }),
        },
      )
      if (!res.ok) throw new Error(`Gate decision failed (${res.status})`)
      notify(
        decision === 'approve'
          ? `Gate ${gateId} approved`
          : `Agent halted on gate ${gateId}`,
        decision === 'approve' ? 'success' : 'warning',
      )
      await loadSnapshot()
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Decision request failed', 'error')
    } finally {
      setBusyAction(null)
    }
  }

  const handleScenario = async (
    scenario: 'destructive_push' | 'runaway_loop' | 'pbt_check',
  ) => {
    setBusyAction(`demo:${scenario}`)
    try {
      const res = await fetch(`${DAEMON_HTTP}/api/demo/trigger`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ scenario }),
      })
      if (!res.ok) throw new Error(`Trigger failed (${res.status})`)
      notify(`Executed 9P scenario: ${scenario}`, 'info')
      await loadSnapshot()
      await readNineP(selectedPath)
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Scenario trigger failed', 'error')
    } finally {
      setBusyAction(null)
    }
  }

  const handleAgentCtl = async (agentId: string, command: 'halt' | 'resume') => {
    setBusyAction(`ctl:${agentId}:${command}`)
    try {
      const path = `/agents/${agentId}/ctl`
      const res = await fetch(`${DAEMON_HTTP}/api/9p/write`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path, data: command }),
      })
      if (!res.ok) throw new Error(`9P write failed (${res.status})`)
      notify(`Wrote "${command}" to ${path}`, 'info')
      await loadSnapshot()
      await readNineP(path)
    } catch (err) {
      notify(err instanceof Error ? err.message : '9P write failed', 'error')
    } finally {
      setBusyAction(null)
    }
  }

  const otel = snapshot?.otel
  const forecast = snapshot?.forecast
  const containmentText =
    otel?.deterministic_containment_pct !== undefined
      ? `${otel.deterministic_containment_pct.toFixed(0)}%`
      : '—'
  const llmCallsText =
    otel?.llm_calls_per_task !== undefined ? String(otel.llm_calls_per_task) : '—'
  const rttText =
    otel?.ninep_rtt_p50_us !== undefined ? `${otel.ninep_rtt_p50_us} µs` : '—'

  return (
    <div
      style={
        {
          backgroundColor: '#FAFAFA',
          color: '#0A0A0A',
          minHeight: '100%',
          '--bg': '#FAFAFA',
          '--card': '#FFFFFF',
          '--border': '#E5E5E5',
          '--text': '#0A0A0A',
          '--text-strong': '#0A0A0A',
          '--muted': '#525252',
          '--accent': '#0A0A0A',
          '--accent-fg': '#FAFAFA',
        } as React.CSSProperties
      }
      className="flex flex-col flex-1 min-h-0"
    >
      <PageHeader
        title="9Crew Agent Control"
        subtitle="File-based 9P2000.L safety controls and live limits for Kiro coding agents."
        actions={
          <div className="flex items-center gap-2">
            <Badge variant={wsConnected ? 'ok' : 'muted'}>
              {wsConnected ? '9P WS Live' : 'Daemon Poll'}
            </Badge>
            <Btn
              onClick={() => void loadSnapshot()}
              busy={busyAction === 'refresh'}
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Refresh
            </Btn>
            <Btn
              primary
              onClick={() => void handleScenario('destructive_push')}
              busy={busyAction === 'demo:destructive_push'}
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              Run Safety Check
            </Btn>
          </div>
        }
      />

      <div className="px-6 pb-8 overflow-y-auto flex-1 min-h-0 space-y-4">
        {daemonError && (
          <div
            style={{
              backgroundColor: '#FFFFFF',
              borderColor: '#E5E5E5',
              color: '#0A0A0A',
            }}
            className="border rounded-lg px-4 py-3 flex items-center justify-between gap-4 text-sm"
          >
            <div>
              <span className="font-semibold">Local 9crewd daemon offline.</span>{' '}
              <span style={{ color: '#525252' }}>
                Start with <code className="font-mono">9crewd serve</code> on{' '}
                <code className="font-mono">{DAEMON_HTTP}</code> ({daemonError}).
              </span>
            </div>
            <Btn onClick={() => void loadSnapshot()}>Retry</Btn>
          </div>
        )}

        <div className="grid gap-3.5 grid-cols-[repeat(auto-fit,minmax(160px,1fr))]">
          <StatCard label="Deterministic Containment" value={containmentText} accent />
          <StatCard label="LLM Calls / Task" value={llmCallsText} />
          <StatCard label="9P UDS RTT (p50)" value={rttText} />
          <StatCard label="Pending Gates" value={pendingGates.length} />
        </div>

        <Card
          style={{
            backgroundColor: '#FFFFFF',
            borderColor: '#E5E5E5',
            color: '#0A0A0A',
          }}
        >
          <div className="flex items-center justify-between gap-3 mb-3">
            <CardTitle className="mb-0">Human Maker-Checker Gate</CardTitle>
            {activeGate ? (
              <span
                style={{
                  backgroundColor: '#FEE2E2',
                  color: '#B91C1C',
                  borderColor: '#FECACA',
                }}
                className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-mono font-semibold border"
              >
                BLOCKED · {activeGate.id}
              </span>
            ) : (
              <Badge variant="muted">CLEAR · 0 Blocked</Badge>
            )}
          </div>

          {activeGate ? (
            <div className="space-y-3 text-sm">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                <div>
                  <span style={{ color: '#525252' }}>Proposed Action: </span>
                  <span className="font-mono font-medium">
                    {activeGate.command ?? activeGate.action ?? 'Unknown command'}
                  </span>
                </div>
                <div>
                  <span style={{ color: '#525252' }}>Policy Rule: </span>
                  <span className="font-mono">
                    {activeGate.policy_rule ?? 'maker-checker-fsm'}
                  </span>
                </div>
                <div>
                  <span style={{ color: '#525252' }}>Target: </span>
                  <span className="font-mono">{activeGate.target ?? 'workspace'}</span>
                </div>
                <div>
                  <span style={{ color: '#525252' }}>Blast Radius: </span>
                  <span>{activeGate.blast_radius ?? activeGate.risk_reason ?? 'High'}</span>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <Btn
                  primary
                  busy={busyAction === 'gate:approve'}
                  onClick={() => void handleDecision(activeGate.id, 'approve')}
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Approve Action
                </Btn>
                <Btn
                  danger
                  busy={busyAction === 'gate:halt'}
                  onClick={() => void handleDecision(activeGate.id, 'halt')}
                >
                  <OctagonX className="w-3.5 h-3.5" />
                  Halt Agent
                </Btn>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
              <p style={{ color: '#525252' }}>
                No high-blast-radius actions awaiting approval. Forecaster engine:{' '}
                <code className="font-mono">
                  {forecast?.engine ?? snapshot?.sidecar_engine ?? 'offline'}
                </code>
                {forecast?.anomaly_score !== undefined &&
                  ` (anomaly ${forecast.anomaly_score.toFixed(2)})`}
                .
              </p>
              <div className="flex flex-wrap gap-2">
                <Btn
                  busy={busyAction === 'demo:runaway_loop'}
                  onClick={() => void handleScenario('runaway_loop')}
                >
                  Test Runaway Breaker
                </Btn>
                <Btn
                  busy={busyAction === 'demo:pbt_check'}
                  onClick={() => void handleScenario('pbt_check')}
                >
                  Verify Specs (PBT)
                </Btn>
              </div>
            </div>
          )}
        </Card>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <Card
            style={{
              backgroundColor: '#FFFFFF',
              borderColor: '#E5E5E5',
              color: '#0A0A0A',
            }}
          >
            <CardTitle>
              <FolderTree className="w-4 h-4" />
              9P2000.L Namespace &amp; Agents
            </CardTitle>

            {agents.length === 0 && specs.length === 0 ? (
              <EmptyState
                icon={<Terminal className="w-8 h-8" />}
                title="No live 9P entries loaded"
                subtitle="Start 9crewd serve to stream /agents, /gates, /specs, and /forecast."
              />
            ) : (
              <div className="space-y-3 text-xs font-mono">
                {agents.map((agent) => (
                  <div
                    key={agent.id}
                    style={{ borderColor: '#E5E5E5' }}
                    className="flex items-center justify-between border rounded px-3 py-2"
                  >
                    <div>
                      <div className="font-semibold">/agents/{agent.id}</div>
                      <div style={{ color: '#525252' }}>
                        status={agent.status}
                        {agent.task ? ` · ${agent.task}` : ''}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Btn onClick={() => void readNineP(`/agents/${agent.id}/trace`)}>
                        Trace
                      </Btn>
                      <Btn
                        danger
                        busy={busyAction === `ctl:${agent.id}:halt`}
                        onClick={() => void handleAgentCtl(agent.id, 'halt')}
                      >
                        Halt
                      </Btn>
                      <Btn
                        busy={busyAction === `ctl:${agent.id}:resume`}
                        onClick={() => void handleAgentCtl(agent.id, 'resume')}
                      >
                        Resume
                      </Btn>
                    </div>
                  </div>
                ))}

                {specs.map((spec) => (
                  <div
                    key={spec.name}
                    style={{ borderColor: '#E5E5E5' }}
                    className="flex items-center justify-between border rounded px-3 py-2"
                  >
                    <div>
                      <div className="font-semibold">/specs/{spec.name}</div>
                      <div style={{ color: '#525252' }}>
                        status={spec.status}
                        {spec.pbt_status ? ` · pbt=${spec.pbt_status}` : ''}
                      </div>
                    </div>
                    <Btn onClick={() => void readNineP(`/specs/${spec.name}/pbt`)}>
                      Inspect PBT
                    </Btn>
                  </div>
                ))}
              </div>
            )}
          </Card>

          <Card
            style={{
              backgroundColor: '#FFFFFF',
              borderColor: '#E5E5E5',
              color: '#0A0A0A',
            }}
          >
            <CardTitle>
              <Terminal className="w-4 h-4" />
              Virtual File Reader ({selectedPath})
            </CardTitle>

            <div className="flex flex-wrap gap-1.5 mb-3">
              {(treePaths.length > 0
                ? treePaths.slice(0, 8)
                : ['/forecast/burn', '/otel/summary', '/specs/9p-namespace-kernel/status']
              ).map((p) => (
                <Btn
                  key={p}
                  primary={selectedPath === p}
                  onClick={() => void readNineP(p)}
                >
                  {p}
                </Btn>
              ))}
            </div>

            <pre
              style={{
                backgroundColor: '#FAFAFA',
                borderColor: '#E5E5E5',
                color: '#0A0A0A',
              }}
              className="border rounded p-3 text-xs font-mono overflow-x-auto whitespace-pre-wrap max-h-64"
            >
              {fileContent || 'Select a virtual 9P path above to read live state.'}
            </pre>

            <div
              style={{ color: '#525252' }}
              className="mt-2 text-[11px] font-mono flex items-center justify-between"
            >
              <span>
                App {appInfo.name || 'nine-crew'} v{appInfo.version || '0.1.0'}
              </span>
              <span>Host gateway: {hostStatus}</span>
            </div>
          </Card>
        </div>
      </div>
    </div>
  )
}
