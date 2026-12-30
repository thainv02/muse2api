export interface BulkResetTarget {
  id: string
  label: string
}

export interface BulkResetResult {
  ok: number
  failed: { label: string; error: string }[]
  /** Accounts never attempted because the run stopped early. */
  notRun: number
}

// Muse deletes the old VM before leasing a new one. These errors mean the old VM may already be gone
// with no replacement, so continuing would likely strand every remaining account the same way.
// Messages may arrive translated (VI) or in canonical English.
const LEASE_FAILURE_RE =
  /New VM lease rejected|cấp (?:được )?VM mới|new VM was not assigned|during (?:post-reset session|lease-vm|access diagnose|confirm new VM)/i

export function isLeaseFailure(message: string): boolean {
  return LEASE_FAILURE_RE.test(message)
}

/** Reset accounts one by one, continuing past harmless failures but stopping once a new VM cannot be leased. */
export async function runBulkResetVm(
  targets: BulkResetTarget[],
  resetOne: (id: string) => Promise<unknown>,
  onProgress?: (index: number, target: BulkResetTarget) => void
): Promise<BulkResetResult> {
  const result: BulkResetResult = { ok: 0, failed: [], notRun: 0 }
  for (let i = 0; i < targets.length; i += 1) {
    const target = targets[i]
    onProgress?.(i, target)
    try {
      await resetOne(target.id)
      result.ok += 1
    } catch (err) {
      const error = err instanceof Error ? err.message : "Error"
      result.failed.push({ label: target.label, error })
      if (isLeaseFailure(error)) {
        result.notRun = targets.length - i - 1
        break
      }
    }
  }
  return result
}
