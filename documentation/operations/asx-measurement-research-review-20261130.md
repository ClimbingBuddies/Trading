# ASX measurement, research access and provider review — 30 November 2026

Status: reviewed implementation proposal; ASX measured outcomes are not enabled. The approved operational source remains the Decision Lab branch. Both contributors retain equal project input and Cody operates the AI execution. This review does not select a paid plan or change analytical methodology.

## What the scheduled workflow now proves

Protected readback on 30 November before the 08:00 Perth controller found genuine subsequent invocations using the released source. Opportunity has completed on recent mornings, while publication and evaluation retained explicit blockers. The latest available External Opinion review was terminal partial: 7 of 59 instruments checked, all five source families incomplete. All five saved their coverage ledger and runtime reader observations. Selected original HTML reading worked; full-byte/hash retrieval was explicitly untested. This establishes adoption of collection telemetry, not a proven PDF-capable runtime.

The current monitor is fresh. Nasdaq calendar trust expired on 21 November; the ASX research/convergence calendar has also expired and currently blocks all active ASX admission. Those are new prerequisite failures after the earlier notes repair, not recurrence of the notes-only comparison bug. No measured ASX configuration is enabled. Historical success and research-only publication cannot establish current measured coverage.

## Proposed ASX performance design

The purpose is to answer whether a saved AI action subsequently helped, relative to holding the security and an Australian market benchmark. It must use prospective publications and independently admitted subsequent prices.

| Component | Proposed implementation boundary | Acceptance evidence |
| --- | --- | --- |
| Benchmark | VAS as the default broad Australian equity candidate, pinned in AUD per new call. An alternative benchmark requires an explicit methodology decision. | Issuer/security identity, same-currency venue, source entitlement and complete benchmark price history verified before enabling a pilot. |
| Timing | Preserve the existing first-session-opening-after-publication rule, with fills at that session's verified close. Specify the exact ASX phase policy before generating a fill calendar. | Publication at auction boundaries, holidays, early closes, Sydney DST, market pauses and missing intended-session prices all tested. |
| Prices | Add an explicit provider-aware ASX snapshot path. Preserve original payload, session date convention, load time, close/adjusted close and audit provenance for both security and benchmark. | Actual provider payload to stored observation to snapshot to outcome tests. No relabelling Yahoo as Tiingo or silently mixing stock and benchmark feeds. |
| Returns | Initially retain existing 0.1% cost per side, 5/20-session action trials and conservative corporate-action blocking. | BUY/HOLD/REDUCE/WAIT/AVOID/SELL mechanics, losing outcomes, exact retries and pinned evidence revisions tested. |
| Launch | One bounded prospective pilot after methodology/provider approval and release review; expand only after source, publisher, evaluator and authenticated display reconcile. | No conversion of historical research-only recommendations into backdated measured calls. |

VAS tracks the S&P/ASX 300 before fees, expenses and tax; it is a candidate for broad-market comparison, not a claim that the ETF price equals an index or that it is suitable for every specialist exposure. [Vanguard factsheet](https://fund-docs.vanguard.com/ETF-Vanguard_Australian_Shares_Index_ETF_8205_FS_VAS.pdf).

The current [ASX phase timetable](https://www.asx.com.au/markets/market-resources/trading-hours-calendar/cash-market-trading-hours) includes a randomised opening auction, a closing auction and post-close trading. A single fixed 10:00–16:00 template would misrepresent the boundary. Proposed conservative adapter policy: use the earliest eligible opening boundary for the publication cutoff and wait until the relevant closing-price/trading phase is complete before admitting an EOD bar. This is a proposal needing explicit phase/price-source acceptance, not a fabricated exact auction timestamp.

Existing `scripts/shared-market-inputs.sql` and `scripts/shared-input-source-validation.sql` admit Tiingo-specific payload/date conventions. `scripts/shared-snapshot-validation.sql` checks calendar, currency, chronology and pinned evidence; `scripts/shared-action-performance.sql` blocks changing adjustment factors. Implement the new provider transport behind that validation boundary; do not weaken it to obtain returns. Dividend-inclusive total return or automatic corporate-action handling would be a separate methodology version.

## Research access: repair the observable gap first

The dominant measured failure is unvisited scope, not a proven absence of a PDF tool. Recent ledgers leave 55–58 instruments unvisited per source family. Several visited records also report content/as-of conflicts or existing claims rather than reusable new material. Buying a reader alone would not establish complete collection or source integrity.

The read-only [source diagnostic](../../scripts/research-source-failures.sql) now exposes checked, blocked, unvisited, malformed and duplicate ledger counts plus capability-metadata presence. It returns no raw capability text, source URLs or instrument identities. Presence of metadata is not a successful fetch or complete scope certification. The active run's frozen scope remains authoritative; a UUID/count check alone cannot prove ledger membership or evidence validity.

Next reader implementation, if actual scheduled evidence proves it is needed: a restricted hosted operation accepting a public issuer URL from an approved origin/link chain; explicit redirect revalidation, timeout and byte/page limits; denial of private-network addresses and credential-bearing URLs; MIME validation; complete-content hash only after complete fetch; bounded extraction with page/truncation evidence; truthful upstream status and failure classes. No authentication bypass, arbitrary proxy, public rehosting or automatic source-domain expansion. Tool attachment to the hosted task and a genuine scheduled receipt are separate deployment gates. Do not assume that this desktop's tools can be called by the cloud task.

## Provider decision prepared

| Route | Technical fit and published cost starting point | Unresolved project requirement |
| --- | --- | --- |
| Tiingo | Existing US integration has the least code change. Individual Power advertises $30/month; exception-capable account categories start at $250/month. | Starter durable storage, two-contributor display and AI evaluation are not cleared by unused quota or a basic upgrade. An Enterprise License is separate from a subscription; applicable account notice/effective date remains unverified. |
| Twelve Data | Existing quote integration; ASX EOD/history is documented. Pro starts at $99/month for qualifying internal use; Venture at $149/month for commercial use. ASX internal add-on advertised from $120/year, not a project quote or automatically required non-display fee. | Exact subscription/exchange registration, audience classification, adjustment payloads and audit retention must be established. Basic ASX quote/last-trade support is not equivalent to EOD support. |
| Existing Yahoo ASX history | Source admission can support the current research path, with explicit quarantine/correction evidence. | That technical result alone does not establish permission or a measurement-ready corporate-action/benchmark feed. No new measurement gate is cleared here. |

Sources checked on 30 November: [Tiingo pricing](https://www.tiingo.com/pricing), [Tiingo terms §§1.6–1.7](https://www.tiingo.com/tos/), [Twelve Data internal pricing](https://twelvedata.com/pricing), [business pricing](https://twelvedata.com/pricing-business), [ASX product requirements](https://support.twelvedata.com/en/articles/13001919-australian-equities-market-data), [terms](https://twelvedata.com/terms). The latter terms show an update dated 28 November. Account-specific applicability was not inspected. Provider rules and exchange conditions need to be evaluated for the precise use; absence of an AI-specific clause is not affirmative permission for all uses.

Twelve Data permits internal storage subject to tier/timeframes and exchange restrictions; its published termination policy generally requires deletion within 30 days, with compliance audit exceptions. An ordinary immutable application audit cannot simply be presumed to qualify. Thus migration may require a specific retention arrangement, just as preserving reconstructible raw evidence under Tiingo needs an applicable right.

Recommendation: defer purchasing until the actual scope is covered: two authorised contributors, private hosted display, US/ASX equity and ETF history, no-training inference, measured AI outcomes, original and adjusted bars, immutable evidence/backups and post-cancellation retention. Prefer the existing integration when those requirements can be established; compare Twelve Data only with equivalent rights and actual payloads. No provider enquiry was sent and no account, plan, credential or stored history changed.

## Next work, in order

1. **Start immediately: calendar trust and renewal reliability.** Independently reverify official Nasdaq and ASX sources, prepare new immutable revisions, and test the renewal procedure before guarded import. Inspect why warnings did not lead to renewal; make the existing workflow produce an actionable due stage without creating another schedule. Date-only ASX research trust and timestamped fill calendars remain separate.
2. **Start immediately: bounded research coverage execution review.** Measure where the existing budget is consumed and ensure unvisited scope and source-integrity faults receive concrete recovery actions. Use the next legitimate invocation; do not replay same-date analytical work.
3. **Wait for concrete decisions before enabling ASX measurement:** approve the benchmark/phase policy and a provider route with applicable terms and cost. Local adapter design and synthetic tests can proceed before purchase; live ingestion/publication requires those prerequisites.

These next steps are prioritised by the current evidence. Overnight waiting alone cannot renew expired trust or resolve a provider decision. Full unattended and authenticated-display acceptance remains open.

## Verification and recovery

The diagnostic's actual SQL passed 11 local PostgreSQL scenarios in read-only transactions: missing/legacy/malformed metadata, private-text suppression, partial output, ledger counts, case-normalised UUID deduplication, capability-presence limits and latest-execution selection. Protected live readback reconciled all five latest source families to their stored 59-row ledgers, with no invalid or duplicate instrument rows. Eighty local documentation targets resolve. Independent source/code review is required before publication. This is a source-only diagnostic and proposal release; no database migration, analytical write, provider request or frontend deployment is needed. Recovery is a normal source revert of this bounded change; stored history is unaffected.
