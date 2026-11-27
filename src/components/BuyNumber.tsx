import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { api } from '../api';
import { SEARCH_BY } from '../constants';
import {
  DEFAULT_CRITERIA,
  NumberSearchForm,
  toQuery,
  type SearchCriteria,
} from './NumberSearchForm';
import {
  availableNumbersQueryKey,
  getAvailableNumbersQueryOptions,
} from '../queries/query-options/phoneNumbers';
import { getRequirementGroupsQueryOptions } from '../queries/query-options/requirementGroups';
import { useSubOrganizationId } from '../queries/useSubOrganizationId';
import type { AvailableNumber } from '../types';
import {
  EMPTY_VALUE,
  formatCost,
  formatRateCenter,
  formatRegion,
} from '../format';
import { resolvePaperwork, type Paperwork } from '../paperwork';
import { ConfirmPurchase } from './ConfirmPurchase';

interface Props {
  onOrdered: (phoneNumber: string) => void;
}

interface Search {
  nonce: number;
  params: Record<string, unknown>;
  label: string;
  /** The form can move off this country while its results are still listed. */
  countryCode: string;
}

interface OrderVariables {
  number: AvailableNumber;
  countryCode: string;
  requirementGroupId: string | null;
}

export function BuyNumber({ onOrdered }: Props) {
  const [criteria, setCriteria] = useState<SearchCriteria>(DEFAULT_CRITERIA);

  const queryClient = useQueryClient();
  const subOrgId = useSubOrganizationId();

  // A search is an action, not a subscription, so each press gets its own key.
  // That makes repeating a search really re-run it, and means a slow response
  // can never land over the results of a later search.
  const [search, setSearch] = useState<Search | null>(null);

  const [pending, setPending] = useState<AvailableNumber | null>(null);
  const orderInFlight = useRef(false);
  const [actionError, setActionError] = useState<string | null>(null);

  // Never claim the customer has no paperwork just because the call failed or
  // has not come back yet -- that is how an approved group goes unattached.
  const groupsQuery = useQuery(getRequirementGroupsQueryOptions(subOrgId));
  const groupsError = (groupsQuery.error as Error | null)?.message ?? null;

  const searchQuery = useQuery(
    getAvailableNumbersQueryOptions(
      subOrgId,
      search?.nonce ?? 0,
      search?.params ?? {},
      Boolean(search),
    ),
  );

  // Results are dropped the moment a new search starts, because leaving the old
  // rows up while another runs makes a stale list look like a fresh one.
  const results = search && searchQuery.isSuccess ? searchQuery.data : null;
  const resultsFor = results && search ? search.label : '';
  const searching = Boolean(search) && searchQuery.isPending;

  const createOrder = useMutation({
    mutationFn: ({ number, countryCode, requirementGroupId }: OrderVariables) =>
      api.createNumberOrder({
        phone_number: number.phone_number,
        country_code: countryCode,
        requirement_group_id: requirementGroupId ?? undefined,
      }),
    onSuccess: (_response, { number }) => {
      // Take the bought number off the list that is on screen, as before.
      if (search) {
        queryClient.setQueryData<AvailableNumber[]>(
          availableNumbersQueryKey(subOrgId, search.nonce, search.params),
          (current) =>
            (current ?? []).filter(
              (item) => item.phone_number !== number.phone_number,
            ),
        );
      }
      setPending(null);
      onOrdered(number.phone_number);
    },
    onError: (err) => {
      setActionError((err as Error).message);
      setPending(null);
    },
    onSettled: () => {
      orderInFlight.current = false;
    },
  });

  const ordering = createOrder.isPending;
  const error =
    actionError ?? (searchQuery.error as Error | null)?.message ?? null;

  function paperworkFor(
    number: AvailableNumber,
    countryCode: string,
  ): Paperwork {
    if (groupsQuery.isPending) return { state: 'loading' };
    if (groupsError) return { state: 'unknown', error: groupsError };
    return resolvePaperwork(
      groupsQuery.data ?? [],
      countryCode,
      number.phone_number_type,
    );
  }

  function describeSearch(): string {
    const where = criteria.searchValue
      ? ` · ${SEARCH_BY.find((item) => item.value === criteria.searchBy)?.label} ${criteria.searchValue}`
      : '';
    const type = criteria.phone_number_type || 'all types';
    const features = criteria.features.length
      ? ` · ${criteria.features.join(', ')}`
      : '';
    return `${criteria.country_code} ${type}${where}${features}`;
  }

  function handleSearch() {
    setActionError(null);
    const label = describeSearch();
    setSearch((current) => ({
      nonce: (current?.nonce ?? 0) + 1,
      params: toQuery(criteria),
      label,
      countryCode: criteria.country_code,
    }));
  }

  function handleConfirmedOrder(requirementGroupId: string | null) {
    if (!pending || !search || orderInFlight.current) return;
    orderInFlight.current = true;
    setActionError(null);
    createOrder.mutate({
      number: pending,
      countryCode: search.countryCode,
      requirementGroupId,
    });
  }

  return (
    <div className="stack">
      <NumberSearchForm
        criteria={criteria}
        searching={searching}
        onChange={setCriteria}
        onSearch={handleSearch}
      />

      {error && <div className="banner banner--danger">{error}</div>}

      {searching && (
        <div className="card">
          <div className="state">Searching Telnyx…</div>
        </div>
      )}

      {!searching && results !== null && (
        <div className="card">
          <div className="card__header">
            <div>
              <div className="card__title">Available numbers</div>
              <div className="hint">{resultsFor}</div>
            </div>
            <div className="spacer" />
            <span className="badge badge--info">{results.length} found</span>
          </div>
          {results.length === 0 ? (
            <div className="state">
              <div className="state__title">Nothing available</div>
              <div>
                Try a different number type or drop a feature. SMS in particular
                is only offered on certain number types, and which ones varies
                by country.
              </div>
            </div>
          ) : (
            <table className="table">
              <thead>
                <tr>
                  <th>Number</th>
                  <th>Type</th>
                  <th>Location/Rate center</th>
                  <th>Features</th>
                  <th>Upfront</th>
                  <th>Monthly</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {results.map((number) => (
                  <tr key={number.phone_number}>
                    <td className="mono">
                      <strong>{number.phone_number}</strong>
                    </td>
                    <td>
                      <span className="type-pill">
                        {(number.phone_number_type ?? '').replace('_', ' ') ||
                          EMPTY_VALUE}
                      </span>
                    </td>
                    <td>
                      {formatRegion(number.region_information)}
                      {formatRateCenter(number.region_information) !==
                        EMPTY_VALUE && (
                        <div className="hint">
                          {formatRateCenter(number.region_information)}
                        </div>
                      )}
                    </td>
                    <td>
                      <div className="row" style={{ gap: 4, flexWrap: 'wrap' }}>
                        {(number.features ?? []).map((feature) => (
                          <span className="criterion" key={feature.name}>
                            {feature.name}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td>
                      {formatCost(
                        number.cost_information?.upfront_cost,
                        number.cost_information?.currency,
                      )}
                    </td>
                    <td>
                      {formatCost(
                        number.cost_information?.monthly_cost,
                        number.cost_information?.currency,
                      )}
                    </td>
                    <td style={{ textAlign: 'right' }}>
                      <button
                        className="btn btn--primary btn--sm"
                        disabled={ordering}
                        onClick={() => setPending(number)}
                      >
                        Buy
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {pending && search && (
        <ConfirmPurchase
          number={pending}
          countryCode={search.countryCode}
          paperwork={paperworkFor(pending, search.countryCode)}
          busy={ordering}
          onCancel={() => setPending(null)}
          onConfirm={handleConfirmedOrder}
        />
      )}
    </div>
  );
}
