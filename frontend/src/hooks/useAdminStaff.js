import { useCallback, useEffect, useState } from 'react';
import { getAdminStaffAssignments } from '../services/api';

const initialState = { staff: [], stores: [], summary: null, pagination: null, loading: true, error: '', errorStatus: null };

export default function useAdminStaff({ q = '', role = 'all', approval = 'all', page = 1 } = {}) {
  const [state, setState] = useState(initialState);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;

    getAdminStaffAssignments({ q, role, approval, page, signal: controller.signal })
      .then((data) => {
        if (!Array.isArray(data.staff) || !Array.isArray(data.stores) || !data.pagination || !data.summary) {
          throw new Error('Unexpected staff response.');
        }
        if (active) {
          setState({ staff: data.staff, stores: data.stores, summary: data.summary, pagination: data.pagination, loading: false, error: '', errorStatus: null });
        }
      })
      .catch((error) => {
        if (!active || error.name === 'AbortError') return;
        const message = error.status === 401
          ? 'Your session has expired. Please sign in again.'
          : error.status === 403
            ? 'Only an Admin can manage staff accounts and store assignments.'
            : 'Could not load staff and stores. Check your connection and retry.';
        setState({ ...initialState, loading: false, error: message, errorStatus: error.status });
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [q, role, approval, page, version]);

  const reload = useCallback(() => {
    setState(initialState);
    setVersion((current) => current + 1);
  }, []);

  return { ...state, reload };
}
