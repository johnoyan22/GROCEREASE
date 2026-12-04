import { Route, Routes, Navigate } from 'react-router-dom';
import ProtectedRoute from '../components/auth/ProtectedRoute';

import VerifyEmailPage from '../pages/auth/VerifyEmailPage';

import LandingPage from '../pages/public/LandingPage';
import LoginPage from '../pages/auth/LoginPage';
import Register from '../pages/shopper/Register';
import ShopperDashboard from '../pages/shopper/ShopperDashboard';

import InventoryDashboard from '../pages/inventory/InventoryDashboard';
import InventoryProfile from '../pages/inventory/InventoryProfile';
import ProductManagement from '../pages/inventory/ProductManagement';
import StockManagement from '../pages/inventory/StockManagement';
import StoreOrders from '../pages/inventory/StoreOrders';
import StockVerificationRequests from '../pages/inventory/StockVerificationRequests';
import LowStockMonitoring from '../pages/inventory/LowStockMonitoring';
import SubmitStockUpdate from '../pages/inventory/SubmitStockUpdate';
import InventoryNotifications from '../pages/inventory/InventoryNotifications';
import InventoryReports from '../pages/inventory/InventoryReports';
import SupervisorApp from '../components/Supervisor/SupervisorApp';

import AdminLayout from '../components/admin/AdminLayout';
import AdminDashboard from '../pages/admin/AdminDashboard';
import AccountManagement from '../pages/admin/AccountManagement';
import RoleManagement from '../pages/admin/RoleManagement';
import StaffManagement from '../pages/admin/StaffManagement';
import StoreManagement from '../pages/admin/StoreManagement';
import FinancialSetup from '../pages/admin/FinancialSetup';
import WorkerIncentiveWorkspace from '../components/worker-incentives/WorkerIncentiveWorkspace';
import CopManagement from '../pages/admin/CopManagement';
import TransactionRecords from '../components/orders/TransactionRecords';
import ReportModule from '../pages/admin/ReportModule';
import Settings from '../pages/admin/Settings';

function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<LandingPage />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<Register />} />
      <Route path="/verify-email" element={<VerifyEmailPage />} />

    <Route element={<ProtectedRoute allowedRoles={['shopper']} requireVerifiedEmail/>}>
      <Route path="/shopper/dashboard" element={<ShopperDashboard />} />
      <Route path="/shopper/payment-methods" element={<Navigate to="/shopper/dashboard?tab=Settings" replace />} />
    </Route>

      <Route element={<ProtectedRoute allowedRoles={['inventory_worker']}/>}>
        <Route path="/inventory/dashboard" element={<InventoryDashboard />} />
        <Route path="/inventory/profile" element={<InventoryProfile />} />
        <Route path="/inventory/products" element={<ProductManagement />} />
        <Route path="/inventory/stock" element={<StockManagement />} />
        <Route path="/inventory/orders" element={<StoreOrders />} />
        <Route path="/inventory/verifications" element={<StockVerificationRequests />} />
        <Route path="/inventory/low-stock" element={<LowStockMonitoring />} />
        <Route path="/inventory/stock-update" element={<SubmitStockUpdate />} />
        <Route path="/inventory/notifications" element={<InventoryNotifications />} />
        <Route path="/inventory/reports" element={<InventoryReports />} />
        <Route path="/inventory/activity" element={<Navigate to="/inventory/reports?type=availability" replace />} />
      </Route>

      <Route element={<ProtectedRoute allowedRoles={['supervisor']}/>}>
        <Route path="/supervisor/*" element={<SupervisorApp />} />
        <Route path="/staff/*" element={<SupervisorApp basePath="/staff" />} />
      </Route>

      <Route element={<ProtectedRoute allowedRoles={['admin']}/>}>
        <Route path="/admin" element={<Navigate to="/admin/dashboard" replace />} />
        <Route path="/admin/dashboard" element={<AdminLayout><AdminDashboard /></AdminLayout>} />
        <Route path="/admin/accounts" element={<AdminLayout><AccountManagement /></AdminLayout>} />
        <Route path="/admin/tax" element={<Navigate to="/admin/reports" replace />} />
        <Route path="/admin/cashiers" element={<Navigate to="/admin/staff?cashiers=1" replace />} />
        <Route path="/admin/staff" element={<AdminLayout><StaffManagement /></AdminLayout>} />
        <Route path="/admin/stores" element={<AdminLayout><StoreManagement /></AdminLayout>} />
        <Route path="/admin/roles" element={<AdminLayout><RoleManagement /></AdminLayout>} />
        <Route path="/admin/financial" element={<AdminLayout><FinancialSetup /></AdminLayout>} />
        <Route path="/admin/worker-incentives" element={<AdminLayout><WorkerIncentiveWorkspace role="admin" /></AdminLayout>} />
        <Route path="/admin/cop" element={<AdminLayout><CopManagement /></AdminLayout>} />
        <Route path="/admin/transactions" element={<AdminLayout><TransactionRecords role="admin" /></AdminLayout>} />
        <Route path="/admin/reports" element={<AdminLayout><ReportModule /></AdminLayout>} />
        <Route path="/admin/settings" element={<AdminLayout><Settings /></AdminLayout>} />
      </Route>

      <Route path="*" element={<LandingPage />} />
    </Routes>
  );
}

export default AppRoutes;
