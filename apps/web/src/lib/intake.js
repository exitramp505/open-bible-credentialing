// This module never stores applicant information in browser storage.
export async function submitIntake(answers, key, fetcher = fetch) {
  const response = await fetcher('/api/submit-getting-acquainted', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Idempotency-Key': key },
    body: JSON.stringify(answers)
  });
  let result;
  try { result = await response.json(); }
  catch { throw new Error('Could not save your form. Please retry.'); }
  if (!response.ok) throw new Error(result.errors?.join(' ') || result.error || 'Could not save your form. Please retry.');
  if (!result.displayId || result.workflowState !== 'awaiting_routing' || result.demo) {
    throw new Error('No saved receipt was returned. Please retry.');
  }
  return result;
}
