import type { RequirementGroup } from './types';

export type Paperwork =
  | { state: 'loading' }
  | { state: 'unknown'; error: string }
  | { state: 'approved'; group: RequirementGroup }
  | { state: 'in-review' | 'declined' | 'none' };

/**
 * Only an approved ordering group for the number's own country and type can be
 * attached to its order, so anything else would just fail at Telnyx. Groups
 * still in review or declined are reported anyway: buying now means the order
 * waits on paperwork the customer has already started.
 */
export function resolvePaperwork(
  groups: RequirementGroup[],
  countryCode: string,
  phoneNumberType: string,
): Paperwork {
  const matching = groups.filter(
    (group) =>
      group.action === 'ordering' &&
      group.country_code === countryCode &&
      group.phone_number_type === phoneNumberType,
  );

  const approved = matching.find((group) => group.status === 'approved');
  if (approved) return { state: 'approved', group: approved };
  if (matching.some((group) => group.status === 'pending-approval')) {
    return { state: 'in-review' };
  }
  if (matching.some((group) => group.status === 'declined')) {
    return { state: 'declined' };
  }
  return { state: 'none' };
}
