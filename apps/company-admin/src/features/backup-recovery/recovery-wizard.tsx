'use client';

import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  EyeOff,
  Play,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { formatInrFromMinor, generateIdempotencyKey } from '@multi-store-retail-erp/utils';
import {
  apiFetch,
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Input,
  Select,
  useErp,
} from '@multi-store-retail-erp/ui';
import type {
  RecoveryImpactReportDto,
  RestoreJobDto,
  RestorePointsResponse,
  RestoreRequestDto,
} from './backup-recovery.types';

interface StoreOption {
  id: string;
  code: string;
  location_id: string;
  locations?: { name?: string } | null;
}

export function RecoveryWizard({
  initialMethod = 'smart_date_rollback',
  initialScopeType = 'company_date_range',
  stores,
  restorePoints,
  onCompleted,
}: {
  initialMethod?:
    | 'smart_date_rollback'
    | 'transaction_reversal'
    | 'store_wise_recovery'
    | 'point_in_time_recovery'
    | 'full_database_restore';
  initialScopeType?:
    | 'company_date_range'
    | 'single_store'
    | 'multi_store'
    | 'all_stores'
    | 'terminal'
    | 'transaction'
    | 'full_database';
  stores: StoreOption[];
  restorePoints?: RestorePointsResponse;
  onCompleted: () => Promise<void> | void;
}) {
  const { pushToast } = useErp();

  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [method, setMethod] = useState(initialMethod);
  const [scopeType, setScopeType] = useState(initialScopeType);
  const [selectedLocations, setSelectedLocations] = useState<string[]>([]);
  const [fromBusinessDate, setFromBusinessDate] = useState(() =>
    new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10),
  );
  const [toBusinessDate, setToBusinessDate] = useState(() =>
    new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10),
  );
  const [transactionEntityType, setTransactionEntityType] = useState('sales_invoice');
  const [transactionIdsRaw, setTransactionIdsRaw] = useState('');
  const [restorePointId, setRestorePointId] = useState('');
  const [reason, setReason] = useState('');
  const [expandCrossStoreScope, setExpandCrossStoreScope] = useState(false);
  const [allowClosedPeriodOverride, setAllowClosedPeriodOverride] = useState(false);

  const [impact, setImpact] = useState<RecoveryImpactReportDto | null>(null);
  const [submittedRequest, setSubmittedRequest] = useState<RestoreRequestDto | null>(null);
  const [executedJob, setExecutedJob] = useState<RestoreJobDto | null>(null);

  const [adminPassword, setAdminPassword] = useState('');
  const [showAdminPassword, setShowAdminPassword] = useState(false);
  const [confirmationPhrase, setConfirmationPhrase] = useState('');
  const [busy, setBusy] = useState(false);

  function toggleLocation(locId: string) {
    setSelectedLocations((prev) =>
      prev.includes(locId) ? prev.filter((x) => x !== locId) : [...prev, locId],
    );
  }

  function buildPayload() {
    const parsedTxIds = transactionIdsRaw
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    return {
      method,
      scopeType,
      fromBusinessDate: method !== 'full_database_restore' ? fromBusinessDate : undefined,
      toBusinessDate: method !== 'full_database_restore' ? toBusinessDate || fromBusinessDate : undefined,
      locationIds: selectedLocations,
      registerIds: [],
      transactionEntityType: method === 'transaction_reversal' ? transactionEntityType : undefined,
      transactionIds: method === 'transaction_reversal' ? parsedTxIds : [],
      restorePointId: restorePointId || undefined,
      reason: reason.trim(),
      expandCrossStoreScope,
      allowClosedPeriodOverride,
    };
  }

  async function handleGeneratePreview(e: React.FormEvent) {
    e.preventDefault();
    if (reason.trim().length < 5) {
      pushToast({ title: 'Enter a recovery reason (min 5 characters)', variant: 'warning' });
      return;
    }
    setBusy(true);
    try {
      const report = await apiFetch<RecoveryImpactReportDto>('/recovery/preview', {
        method: 'POST',
        body: buildPayload(),
      });
      setImpact(report);
      setSubmittedRequest(null);
      setExecutedJob(null);
      setStep(2);
      pushToast({ title: 'Impact analysis generated', variant: 'success' });
    } catch (err) {
      pushToast({
        title: 'Preview failed',
        description: err instanceof Error ? err.message : 'Unable to preview recovery impact',
        variant: 'error',
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleSubmitRequest() {
    if (!impact) return;
    setBusy(true);
    try {
      const req = await apiFetch<RestoreRequestDto>('/recovery/requests', {
        method: 'POST',
        body: {
          ...buildPayload(),
          planHash: impact.planHash,
          idempotencyKey: generateIdempotencyKey('rec-req'),
        },
      });
      setSubmittedRequest(req);
      setStep(3);
      await onCompleted();
      pushToast({
        title: 'Recovery request submitted',
        description: `Request ${req.id.slice(0, 8)} is pending approval.`,
        variant: 'success',
      });
    } catch (err) {
      pushToast({
        title: 'Submit request failed',
        description: err instanceof Error ? err.message : 'Error submitting request',
        variant: 'error',
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleApproveAndProceed(decision: 'approved' | 'rejected') {
    if (!submittedRequest) return;
    setBusy(true);
    try {
      const updated = await apiFetch<RestoreRequestDto>(
        `/recovery/requests/${submittedRequest.id}/approve`,
        {
          method: 'POST',
          body: { decision, notes: 'Reviewed via Recovery Wizard' },
        },
      );
      setSubmittedRequest(updated);
      await onCompleted();
      pushToast({ title: `Request ${decision}`, variant: 'success' });
    } catch (err) {
      pushToast({
        title: 'Approval decision failed',
        description: err instanceof Error ? err.message : 'Unable to record approval',
        variant: 'error',
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleExecuteRecovery(e: React.FormEvent) {
    e.preventDefault();
    if (!submittedRequest) return;
    setBusy(true);
    try {
      const job = await apiFetch<RestoreJobDto>(
        `/recovery/requests/${submittedRequest.id}/execute`,
        {
          method: 'POST',
          body: {
            adminPassword,
            confirmationPhrase,
            idempotencyKey: generateIdempotencyKey('rec-exec'),
          },
        },
      );
      setExecutedJob(job);
      setAdminPassword('');
      setConfirmationPhrase('');
      setStep(4);
      await onCompleted();
      pushToast({
        title: `Recovery ${job.status}`,
        description: `Safety backup ${job.safetyBackupArtifactId.slice(0, 8)} verified; epoch #${job.postEpoch} active.`,
        variant: job.validationReport.valid ? 'success' : 'warning',
      });
    } catch (err) {
      pushToast({
        title: 'Recovery execution failed',
        description: err instanceof Error ? err.message : 'Execution blocked or failed',
        variant: 'error',
      });
    } finally {
      setBusy(false);
    }
  }

  const requiredPhrase =
    method === 'full_database_restore' ? 'CONFIRM FULL RESTORE' : 'CONFIRM ROLLBACK';

  return (
    <Card className="border-[#2563EB]/30">
      <CardHeader>
        <div className="flex items-center gap-2">
          <ShieldAlert className="h-4 w-4 text-[#2563EB]" />
          <CardTitle>Controlled Recovery &amp; Rollback Wizard</CardTitle>
        </div>
        <div className="flex items-center gap-1.5 text-xs">
          <Badge variant={step === 1 ? 'primary' : 'neutral'}>1. Configure</Badge>
          <Badge variant={step === 2 ? 'primary' : 'neutral'}>2. Impact Analysis</Badge>
          <Badge variant={step === 3 ? 'primary' : 'neutral'}>3. Approve &amp; Re-Auth</Badge>
          <Badge variant={step === 4 ? 'success' : 'neutral'}>4. Validation Report</Badge>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {step === 1 && (
          <form onSubmit={handleGeneratePreview} className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <Select
                id="wiz-method"
                label="Recovery Method"
                value={method}
                onChange={(e) => setMethod(e.target.value as typeof initialMethod)}
              >
                <option value="smart_date_rollback">Smart Date-wise Rollback (Default Reversal)</option>
                <option value="store_wise_recovery">Store-wise Recovery</option>
                <option value="transaction_reversal">Transaction Reversal</option>
                <option value="point_in_time_recovery">Point-in-Time Snapshot Recovery</option>
                <option value="full_database_restore">Full Database Disaster Restore (Emergency)</option>
              </Select>
              <Select
                id="wiz-scope"
                label="Recovery Scope"
                value={scopeType}
                onChange={(e) => setScopeType(e.target.value as typeof initialScopeType)}
              >
                <option value="company_date_range">Company Date Range (All Stores)</option>
                <option value="single_store">Single Store</option>
                <option value="multi_store">Multiple Stores</option>
                <option value="transaction">Specific Transaction IDs</option>
                <option value="full_database">Full Database</option>
              </Select>
              <Select
                id="wiz-snapshot"
                label="Reference Verified Snapshot"
                value={restorePointId}
                onChange={(e) => setRestorePointId(e.target.value)}
              >
                <option value="">Auto Pre-Restore Safety Snapshot</option>
                {(restorePoints?.snapshots ?? []).map((sp) => (
                  <option key={sp.id} value={sp.id}>
                    {sp.label}
                  </option>
                ))}
              </Select>
            </div>

            {method !== 'full_database_restore' && (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <Input
                  id="wiz-from-date"
                  label="Incorrect Business Date (From, IST)"
                  type="date"
                  value={fromBusinessDate}
                  onChange={(e) => setFromBusinessDate(e.target.value)}
                />
                <Input
                  id="wiz-to-date"
                  label="Incorrect Business Date (To, IST)"
                  type="date"
                  value={toBusinessDate}
                  onChange={(e) => setToBusinessDate(e.target.value)}
                />
                <div className="rounded-md border border-blue-200 dark:border-blue-900 bg-blue-50/70 dark:bg-blue-950/40 p-2.5 text-[11px] text-slate-700 dark:text-slate-300 flex items-center">
                  Rolling back from <strong>{fromBusinessDate}</strong> restores business state as of
                  closing time of the preceding IST day while keeping valid later records intact.
                </div>
              </div>
            )}

            {method === 'transaction_reversal' && (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <Select
                  id="wiz-tx-entity"
                  label="Transaction Type"
                  value={transactionEntityType}
                  onChange={(e) => setTransactionEntityType(e.target.value)}
                >
                  <option value="sales_invoice">Sales Invoice</option>
                  <option value="stock_movement">Stock Movement</option>
                  <option value="stock_transfer">Stock Transfer</option>
                </Select>
                <Input
                  id="wiz-tx-ids"
                  label="Transaction UUID(s) (comma-separated)"
                  placeholder="Optional specific UUIDs"
                  value={transactionIdsRaw}
                  onChange={(e) => setTransactionIdsRaw(e.target.value)}
                  containerClassName="md:col-span-2"
                />
              </div>
            )}

            {(scopeType === 'single_store' || scopeType === 'multi_store' || method === 'store_wise_recovery') && (
              <div className="rounded-md border border-[#E2E8F0] dark:border-slate-800 p-3 space-y-2">
                <div className="text-xs font-semibold">Select Target Store(s) (Unaffected stores remain untouched)</div>
                <div className="flex flex-wrap gap-2">
                  {stores.map((st) => {
                    const active = selectedLocations.includes(st.location_id);
                    return (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() => toggleLocation(st.location_id)}
                        className={`px-3 py-1.5 rounded text-xs font-medium border cursor-pointer ${
                          active
                            ? 'bg-[#2563EB] text-white border-[#2563EB]'
                            : 'bg-white dark:bg-slate-900 border-[#E2E8F0] dark:border-slate-700'
                        }`}
                      >
                        {active ? '✓ ' : ''}
                        {st.code} · {st.locations?.name || 'Store'}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <Input
              id="wiz-reason"
              label="Mandatory Audit & Recovery Reason"
              required
              placeholder="e.g. Incorrect promotional billing batch posted on 12-12-2026; roll back to 11-12-2026 closing"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />

            <div className="flex flex-wrap gap-4 text-xs">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={expandCrossStoreScope}
                  onChange={(e) => setExpandCrossStoreScope(e.target.checked)}
                />
                Approve Cross-Store Transfer Scope Expansion if dependencies exist
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={allowClosedPeriodOverride}
                  onChange={(e) => setAllowClosedPeriodOverride(e.target.checked)}
                />
                Accountant-Reviewed Override for Filed GST / Closed FY Period
              </label>
            </div>

            <Button type="submit" disabled={busy}>
              <Play className="h-3.5 w-3.5" />
              {busy ? 'Analyzing Impact...' : 'Generate Impact Analysis'}
            </Button>
          </form>
        )}

        {step === 2 && impact && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
              <div className="rounded-lg border border-[#E2E8F0] dark:border-slate-800 p-3">
                <div className="text-[11px] text-slate-500">Invoices to Reverse</div>
                <div className="text-lg font-bold">{impact.affectedCounts.salesInvoices}</div>
              </div>
              <div className="rounded-lg border border-[#E2E8F0] dark:border-slate-800 p-3">
                <div className="text-[11px] text-slate-500">Reversible Sales Value</div>
                <div className="text-lg font-bold">{formatInrFromMinor(impact.affectedSalesTotalMinor)}</div>
              </div>
              <div className="rounded-lg border border-[#E2E8F0] dark:border-slate-800 p-3">
                <div className="text-[11px] text-slate-500">Preserved Later Bills</div>
                <div className="text-lg font-bold text-[#16A34A]">
                  {impact.preservedSubsequentInvoicesCount}
                </div>
              </div>
              <div className="rounded-lg border border-[#E2E8F0] dark:border-slate-800 p-3">
                <div className="text-[11px] text-slate-500">Stock Movements</div>
                <div className="text-lg font-bold">{impact.affectedCounts.stockMovements}</div>
              </div>
              <div className="rounded-lg border border-[#E2E8F0] dark:border-slate-800 p-3">
                <div className="text-[11px] text-slate-500">Pending Offline Sync</div>
                <div className="text-lg font-bold text-[#F59E0B]">
                  {impact.affectedCounts.pendingSyncEvents}
                </div>
              </div>
            </div>

            <div className="rounded-md border border-blue-200 dark:border-blue-900 bg-blue-50/60 dark:bg-blue-950/30 p-3 text-xs space-y-1">
              <div>
                <strong>Plan Hash:</strong> <span className="font-mono">{impact.planHash}</span>
              </div>
              <div>
                <strong>Strategy:</strong> {impact.recommendedAction}
              </div>
              {impact.targetWindow && (
                <div>
                  <strong>Target State:</strong> Preceding Close{' '}
                  {impact.targetWindow.precedingCloseBusinessDate} 23:59:59 IST ({impact.targetWindow.precedingCloseUtcIso})
                </div>
              )}
            </div>

            {[...impact.nonCashSettlementWarnings, ...impact.statutoryWarnings, ...impact.downstreamDependencies].length > 0 && (
              <div className="rounded-md border border-amber-300 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 p-3 text-xs space-y-1">
                <div className="font-semibold flex items-center gap-1.5 text-amber-900 dark:text-amber-200">
                  <AlertTriangle className="h-3.5 w-3.5" />
                  Financial, Gateway &amp; Statutory Safety Notices
                </div>
                {[...impact.nonCashSettlementWarnings, ...impact.statutoryWarnings, ...impact.downstreamDependencies].map(
                  (w, idx) => (
                    <div key={idx} className="text-amber-900 dark:text-amber-200">
                      • {w}
                    </div>
                  ),
                )}
              </div>
            )}

            {impact.blockedReasons.length > 0 && (
              <div className="rounded-md border border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/30 p-3 text-xs text-red-700 dark:text-red-300 space-y-1">
                <div className="font-semibold">Execution Blocked Until Resolved:</div>
                {impact.blockedReasons.map((b, i) => (
                  <div key={i}>• {b}</div>
                ))}
              </div>
            )}

            <div className="flex gap-2">
              <Button variant="outline" onClick={() => setStep(1)}>
                Back to Scope
              </Button>
              <Button
                disabled={busy || impact.blockedReasons.length > 0}
                onClick={() => void handleSubmitRequest()}
              >
                {busy ? 'Submitting...' : 'Submit Recovery Request'}
              </Button>
            </div>
          </div>
        )}

        {step === 3 && submittedRequest && (
          <div className="space-y-4">
            <div className="rounded-md border border-[#E2E8F0] dark:border-slate-800 p-3 text-xs flex flex-wrap items-center justify-between gap-2">
              <div>
                <strong>Request ID:</strong> <span className="font-mono">{submittedRequest.id}</span> ·{' '}
                Status: <Badge variant={submittedRequest.status === 'approved' ? 'success' : 'warning'}>{submittedRequest.status}</Badge>
                {submittedRequest.requiresDualControl && (
                  <Badge variant="warning" className="ml-2">
                    Dual-Control Approval Required
                  </Badge>
                )}
              </div>
              {submittedRequest.status === 'pending_approval' && (
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy}
                    onClick={() => void handleApproveAndProceed('rejected')}
                  >
                    Reject
                  </Button>
                  <Button
                    size="sm"
                    disabled={busy}
                    onClick={() => void handleApproveAndProceed('approved')}
                  >
                    Approve Request
                  </Button>
                </div>
              )}
            </div>

            {submittedRequest.status === 'approved' && (
              <form onSubmit={handleExecuteRecovery} className="space-y-3 rounded-lg border border-[#E2E8F0] dark:border-slate-800 p-4">
                <div className="text-xs font-semibold flex items-center gap-1.5">
                  <ShieldCheck className="h-4 w-4 text-[#2563EB]" />
                  Step 8–11: Re-authenticate Password, Verify Safety Backup &amp; Execute
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="wiz-admin-password"
                      className="block text-[11px] font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-300 mb-1"
                    >
                      Administrator Password Re-Authentication
                    </label>
                    <div className="relative">
                      <Input
                        id="wiz-admin-password"
                        required
                        type={showAdminPassword ? 'text' : 'password'}
                        placeholder="Enter current password"
                        value={adminPassword}
                        onChange={(e) => setAdminPassword(e.target.value)}
                        className="pr-9"
                      />
                      <button
                        type="button"
                        onClick={() => setShowAdminPassword((p) => !p)}
                        aria-label={showAdminPassword ? 'Hide password' : 'Show password'}
                        className="absolute right-2.5 top-2 text-slate-400 cursor-pointer"
                      >
                        {showAdminPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                  </div>
                  <Input
                    id="wiz-confirm-phrase"
                    label={`Type exact confirmation phrase: ${requiredPhrase}`}
                    required
                    placeholder={requiredPhrase}
                    value={confirmationPhrase}
                    onChange={(e) => setConfirmationPhrase(e.target.value)}
                  />
                </div>
                <Button type="submit" variant="danger" disabled={busy}>
                  {busy ? 'Creating Safety Backup & Executing...' : 'Create Safety Backup & Execute Recovery'}
                </Button>
              </form>
            )}
          </div>
        )}

        {step === 4 && executedJob && (
          <div className="space-y-3">
            <div className="rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50/70 dark:bg-emerald-950/30 p-4 text-xs space-y-2">
              <div className="flex items-center gap-2 font-semibold text-[#16A34A]">
                <CheckCircle2 className="h-4 w-4" />
                Recovery Completed — Validation Report
              </div>
              <div>
                <strong>Job ID:</strong> <span className="font-mono">{executedJob.id}</span> ·{' '}
                <strong>Safety Backup Artifact:</strong>{' '}
                <span className="font-mono">{executedJob.safetyBackupArtifactId}</span>
              </div>
              <div>
                <strong>Recovery Epoch Bumped:</strong> #{executedJob.preEpoch} → #{executedJob.postEpoch} ·{' '}
                <strong>Subsequent Invoices Preserved:</strong>{' '}
                {executedJob.validationReport.preservedSubsequentInvoicesCount} ·{' '}
                <strong>Quarantined Sync Events:</strong>{' '}
                {executedJob.validationReport.quarantinedSyncEventsCount}
              </div>
              <div>{executedJob.validationReport.notes}</div>
            </div>
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                setStep(1);
                setImpact(null);
                setSubmittedRequest(null);
                setExecutedJob(null);
              }}
            >
              Start Another Recovery Operation
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
