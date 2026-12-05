/**
 * Discriminated union of background job envelopes dispatched to worker-python.
 */
export type JobEnvelope =
  | {
      type: 'POLICY_INGEST';
      tenantId: string;
      policyDocumentId: string;
      storageKey: string;
      enqueuedAt: string;
    }
  | {
      type: 'CONTRACT_AUDIT';
      tenantId: string;
      auditJobId: string;
      contractId: string;
      storageKey: string;
      enqueuedAt: string;
    };

/**
 * Queue port interface abstracting Redis lists and AWS SQS.
 */
export interface QueueProvider {
  enqueue(job: JobEnvelope): Promise<void>;
}
