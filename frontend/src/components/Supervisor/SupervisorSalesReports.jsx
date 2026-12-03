import ReportsWorkspace from '../reports/ReportsWorkspace';
import { useSearchParams } from 'react-router-dom';
export function SupervisorSalesReports() {
  const [params] = useSearchParams();
  return <ReportsWorkspace role="supervisor" initialType={params.get('type') ?? undefined} />;
}
