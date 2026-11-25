---
description: Operate and audit the 9Crew Plan 9 (9P2000.L) synthetic filesystem, maker-checker gates, and local burn-rate circuit breakers
always: false
---

# 9Crew 9P Operational Skill (`nine-crew-9p`)

Use this skill when inspecting live agent state, triaging blocked maker-checker gates, checking property-based test (PBT) spec coverage, or auditing runaway token forecasts exposed by `9crewd`.

## Synthetic `9P2000.L` Namespace Layout

All virtual files live under `NINECREW_9P_SOCK` (default `/tmp/9crew-9p.sock`) and are exposed through the `nine-crew` MCP server (`9crewd mcp-stdio`):

- `/agents/<id>/status` — Current agent state (`idle`, `running`, `blocked`, `halted`), model, and active task.
- `/agents/<id>/ctl` — Writable control file accepting `halt`, `resume`, `reset`, or `ping`.
- `/agents/<id>/trace` — Structured OpenTelemetry span tail for the agent.
- `/agents/<id>/metrics` — Rolling token velocity, tool calls/min, cumulative tokens, and latency.
- `/gates/<id>/proposal` — Read-only pending dangerous action payload (`action`, `target`, `risk_reason`, `policy_rule`, `blast_radius`, `created_at`).
- `/gates/<id>/decision` — Writable maker-checker gate (`approve` or `halt`, or JSON `{"decision":"approve|halt","actor":"human","reason":"..."}`).
- `/specs/<name>/status` — `.kiro/specs/<name>` verification state (`pass`, `fail`, `pending`) and requirement coverage.
- `/specs/<name>/pbt` — Property-Based Testing (PBT) invariant ledger and last counterexample/shrink status.
- `/forecast/burn` — Latest local time-series forecast (`engine`, `predicted_tokens_15m`, `upper_95`, `anomaly_score`, `circuit_breaker_tripped`, `forecast_latency_ms`).
- `/otel/summary` — Aggregate OTel ledger (`llm_calls_per_task`, `deterministic_containment_pct`, `e2e_p50_ms`, `e2e_p95_ms`, `ninep_rtt_p50_us`, `total_tokens_per_task`).

## MCP Tools (`nine-crew`)

1. `9p_ls(path)` — List synthetic directory entries.
2. `9p_read(path)` — Read any virtual file over binary `9P2000.L` UDS.
3. `9p_write(path, data)` — Write control commands (`halt`, `resume`, `reset`, `ping`) or gate decisions (`approve`, `halt`).
4. `gate_propose(agent_id, action, target, command)` — Submit a proposed tool action through the deterministic Go policy FSM before execution.
5. `forecast_check(agent_id, series)` — Query the local M5 Pro UDS forecaster (`/tmp/9crew-forecast.sock` or pure-Go Holt-Winters fallback) for runaway burn anomalies.
6. `otel_ledger()` — Retrieve live containment and latency telemetry.

## Operator Triage Procedure

1. List `/gates` with `9p_ls("/gates")` and read any active `/gates/<id>/proposal`.
2. Inspect `/forecast/burn` and `/agents/<id>/trace` before deciding.
3. Never auto-approve `PENDING_HUMAN` actions involving `.env`, credentials, `rm -rf`, `git push --force`, `.kiro/` deletion, or `chmod 777`. Present the exact blast-radius summary and ask the human operator to confirm `approve` or `halt`.
4. To freeze a looping worker immediately, write `halt` to `/agents/<id>/ctl`.
