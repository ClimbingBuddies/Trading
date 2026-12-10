# Daily Trading reliability and recovery

Version 3, 17 November 2026. Applies to the single existing hosted Trading controller in Cody's account.

## Independent monitor

Supabase cron `trading-pipeline-watchdog-v1` reconciles durable records every 15 minutes even if the local computer is off. A morning is due by 10:15 Australia/Perth, following the single 08:00 Perth controller run and its 90-minute operating budget. Enforcement begins 5 October 2026. Opportunity remains daily; US shared research is due only for the applicable New York trading day. Missing or expired calendar trust raises a blocker rather than manufacturing a holiday skip.

`private.trading_pipeline_mornings` saves each day's latest reconciliation. `private.trading_pipeline_incidents` retains deduplicated per-day failures and recovery timestamps. Unresolved previous mornings remain visible; a successful later morning does not erase them. The monitor does not generate research, rewrite calls, evaluate hypothetical trades or access private notes.

The authenticated `trading_pipeline_status_v1` projection provides shared operational counts and sanitized blocker codes only. Monitoring tables and mutation functions are inaccessible to anonymous users, authenticated users and the service role. The privileged controller uses the private SQL boundary.

## Controller receipts and budgets

Before executing the selected stage, commit `select private.claim_trading_stage_v1('[STAGE]','[EXACT_GITHUB_COMMIT_SHA]');` and retain its returned UUID. After inspecting the subsystem's saved receipt, commit `select private.finish_trading_stage_v1('[ATTEMPT_UUID]','[completed|partial|blocked|failed]','[SANITIZED_REASON_OR_NULL]');`. Start and finish must use separate committed transactions so crashes leave visible evidence. Do not record secrets, source text or private notes in a reason code.

Stages: opportunity, external, market, publication, evaluation; preflight records an invocation with no eligible analytical stage. At most two attempts per analytical stage per Perth morning, or six preflight receipts. Recent running attempts block overlapping work. After 45 minutes inspect the real task and subsystem before retrying; age alone is not permission to race work or change a frozen cutoff. Record unfinished attempts truthfully, never fabricate completion.

If an independent earlier stage exhausts its retry budget, preserve its blocker and move to the next independently eligible stage. Never bypass actual External Opinion/Market Assessment prerequisites. Supported instruments can publish from a truthful terminal partial research run while unsupported symbols retain explicit coverage blockers.

## What completion means

The monitor verifies a successful complete Opportunity receipt; terminal scheduled external research; fresh independent scheduled Market Assessments for the target NY date; assessment usage in the immutable shared publication registry; and successful per-call evaluation receipts from the accepted scheduled evaluator revision after publication. It does not trust the task's active setting or a completion message. WAIT is a valid published call. Zero new BUY calls can be healthy.

Evaluator receipts distinguish actual invocation source (`spec_revision`) from the database-captured approved release (`evaluator_revision`). The core monitor compares the latter to the enabled accepted release, retaining scheduled origin, same-day completion and post-publication ordering requirements. A legacy receipt with null evaluator identity retains only the former exact source-to-accepted-revision comparison; no historical identity is inferred or backfilled. New failed or blocked evaluations do not become successes through this change. Recovery uses [the guarded rollback](../scripts/rollback-evaluator-receipt-provenance.sql), preserving the additive column and all recorded history.

Coverage limitations remain PARTIAL, never COMPLETE. Calendar expiry warnings begin 48 hours before expiry. The browser warns if monitor evidence is missing, malformed, from the future or more than 30 minutes old. Hosted research depends on its account's tools, permissions, quota and fresh repository sources; the database monitor independently detects silence. It does not require the operator's local computer to remain on.

## Recovery

### An ended controller with an open External Opinion receipt

Retrieve the original scheduled invocation and its recorded start, end, exact source SHA and External attempt UUID from the hosted result. A task can end with a database receipt still marked running. Keep these identifiers in the protected operational record.

1. Check the original rejection and the effective task connection. Compare the Supabase tool's selected connection with the owner-approved name, connection entry and Trading project. Record whether the rejection came from approval review or from the database. Recorded grants and a successful tracker read cannot clear a controller rejection. Respect the rejected operation and the existing scope. If the two identity records disagree, give the owner the fault issue and the original operation time for review with the platform.
2. In an authorized read-only diagnostic context, use [external-review-interruption.sql](../scripts/external-review-interruption.sql) from the verified source. Fill its four typed inputs from the original result. It matches the exact attempt and looks for a single scheduled subsystem review started within that attempt's hosted window on its New York review date. If the row was reused, the match may be unavailable. Verify the match against any original subsystem receipt before acting. The query reads run counters and source-family checkpoints. Report each level separately. For a missing or ambiguous match, use existing protected history to resolve identity.
3. Verify hosted execution has ended and check for active workers and later attempts to the same review. Treat this diagnostic as a description of saved state only. A source family may report a failure after saving observations. Preserve those observations and checkpoints. The standard finalizer rebuilds consensus, changes completion time and recomputes coverage from available data. Never use it merely to clear yesterday's running flag. Historical counters and the number of distinct instruments checked require their own evidence.
4. On the next legitimate invocation, apply the existing connection, overlap, session-date and admission checks. Inspect the prior interruption separately from today's work. A prior-date claim and review have date-scoped identities. If current work is independently eligible, there is no live overlap and current authority is verified, continue with the actual current New York date. When the target is the same review and its receipt is still running, preserve it for authorized reconciliation before continuing. An unresolved historical incident stays visible. The tracker remains read-only.


### Missing receipts and other recovery cases

After a missing initial receipt, inspect the hosted run result when available and the latest **comments** on the progress and controller incidents as well as their descriptions. A controller can start and have its first claim rejected before any attempt exists in Trading. Report that distinctly from a disabled schedule or an unknown run state. Record the rejection reason, task role, last successful comparable invocation and whether any write committed. Leave rejected operations stopped while the owner reviews the runtime's effective authority.

1. Inspect the incident, invocation UUID, source SHA and actual subsystem records.
2. Classify missing invocation, stalled worker, missing prices, missing research, unpublished assessment, unevaluated call or unsupported instrument.
3. Restore the failed dependency; queue only missing daily bars through the existing history queue. Verify the exchange calendar from official sources before importing a new immutable revision.
4. Resume the existing same-session lifecycle where permitted. Respect publication idempotency and SERIALIZABLE evaluation. Do not backdate missed decisions, shift entry dates, overwrite costs/benchmarks or force Buy/Sell calls.
5. Rerun reconciliation. Same-day incidents resolve only when their saved evidence recovers. Older incidents remain historical failures pending administrator review; do not backfill completion claims.

## Acceptance checks

- Missing invocation after 10:15 creates a controller-not-seen blocker.
- Before the deadline no overdue-research incident is claimed.
- Perth/NY dates, weekends, holidays and DST are handled explicitly.
- Overlapping claims fail and retry budgets are enforced.
- Repeated monitoring does not duplicate incident identities.
- Anonymous access and private mutation access are rejected; no private notes are exposed.
- Monitor execution leaves calls, outcomes and private notes unchanged.
- Browser shows saved counts and stale-monitor warnings without sample results.
- Genuine scheduled run and populated dashboard reconcile before Stage 1 acceptance.
- External notification delivery is tested after the owner selects a channel and destination.

The first eight checks can be tested now using local or rollback-only fixtures. The genuine scheduled-flow check remains UNVERIFIED until an actual run exists. Dashboard alerts are implemented; external delivery must not be claimed before configured and tested. Observation and prediction-quality scoring begin only after Stage 1 acceptance.

## Single daily unattended run

Run once daily at 08:00 Australia/Perth, scoped only to Trading. Execute eligible stages sequentially, each with a separate claim and terminal receipt; the database's two-attempt budget is a safety ceiling, not an instruction to schedule retries. Inspect overlap before any work and do not race an active worker. Do not wait indefinitely for approval, prices or a failed tool. Stop new work after 90 minutes, finalize safe receipts and report partial/blocked outcomes. An unreturned write requires durable-state inspection before replay. Permission failures do not authorize bypassing access controls. The 10:15 watchdog deadline and cloud monitor frequency remain unchanged.

## Independent current ASX health

For unexplained `CURRENT_ADMISSION_CHANGED`, retrieve `scripts/asx-convergence-lineage-diff.sql` at the same source SHA and execute its table-only SELECT. It returns aggregate categories without application-function calls or generated analytical invocations. It distinguishes notes from analytical/lifecycle row changes, but does not certify raw-session admission, arithmetic or dispatch permission. Use the saved watchdog for current health. A rejected application-function diagnostic is not permission to bypass safety review; use this distinct table-only path or report the remaining check unverified.

Controller 1.16 uses the existing watchdog to dispatch bounded ASX alert checks and persist an independent current coverage summary. Current source/result matching is due from 10:15 Perth until Sydney date rollover, regardless of the US market-due flag. Unresolved current incidents resolve only during a healthy due check; alert failures warn at all times. Historical morning completion and prior incidents retain their original semantics. See [ASX alert and monitoring contract](asx-alert-monitoring.md) for queue states, permissions, recovery and acceptance limits.

## Calendar renewal handoff and partial research

On every existing tracker invocation, compare both calendar expiry times with the current clock, even before the watchdog deadline and on US holidays. Read the latest Nasdaq row in `private.shared_market_calendars` and the ASX date-only row in `market_convergence.asx_calendars_v1`. Check the ASX research query at the operational commit for the same revision and hash. Treat a missing row, mismatched artifact, expired trust, or end of usable coverage as a specific blocker. The watchdog puts the ASX 48-hour warning in its morning incident list as well as the ASX summary.

At the first crossing of 48 hours the tracker updates the existing calendar incident (issue #35) and notifies Cody, the development operator. Record which calendar needs review, the due date and the outstanding action. A previously logged expiry for an older revision does not suppress this handoff. Escalate once on expiry if a verified replacement is still absent. The tracker stays read-only in Trading. The development operator obtains the project lock, checks fresh exchange dates and status notices, prepares and independently reviews the immutable artifacts, then imports and reads back each revision. For ASX, also publish the matching readiness query. Verify the next watchdog snapshot before marking recovery. Preserve earlier missed days.

Report `CONTROLLER_NOT_SEEN` only after the deadline without a receipt. Inspect the hosted task history when available. Calendar expiry and `EXTERNAL_REVIEW_PARTIAL` are separate findings even when they occur together. For a partial review check its private ledgers and report aggregate checked, blocked and unvisited scope, the actual elapsed time and the recorded stop reason. If an older review lacks budget telemetry, leave its stop reason unverified.
