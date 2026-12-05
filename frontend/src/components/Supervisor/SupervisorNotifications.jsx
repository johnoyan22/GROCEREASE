import StaffUpdates from '../StaffUpdates';
import { useSupervisor } from './SupervisorContext';

export function SupervisorNotifications() {
  const { basePath } = useSupervisor();
  return <StaffUpdates role="supervisor" title="Notifications" basePath={basePath} />;
}
