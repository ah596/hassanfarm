import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { AppLayout } from './components/Layout';
import Login from './pages/Login';
import Register from './pages/Register';
const Dashboard = lazy(() => import('./pages/Dashboard'));
const Animals = lazy(() => import('./pages/Animals'));
const AddAnimal = lazy(() => import('./pages/AddAnimal'));
const AnimalDetails = lazy(() => import('./pages/AnimalDetails'));
const Expenses = lazy(() => import('./pages/Expenses'));
const Feed = lazy(() => import('./pages/Feed'));
const Medicine = lazy(() => import('./pages/Medicine'));
const Sales = lazy(() => import('./pages/Sales'));
const ProfitCalculator = lazy(() => import('./pages/ProfitCalculator'));
const Reports = lazy(() => import('./pages/Reports'));
const Settings = lazy(() => import('./pages/Settings'));
const Pregnancy = lazy(() => import('./pages/Pregnancy'));
import ModuleSelect from './pages/ModuleSelect';
const Crops = lazy(() => import('./pages/Crops'));
const CropDashboard = lazy(() => import('./pages/CropDashboard'));
const CropReports = lazy(() => import('./pages/CropReports'));
const Dairy = lazy(() => import('./pages/Dairy'));
const DairySupplier = lazy(() => import('./pages/DairySupplier'));
import CowLoader from './components/CowLoader';

function Protected({ children }) {
  const { user, loading, startupError, retryStartup, logout } = useAuth();
  const location = useLocation();
  if (loading && (location.pathname === '/farm' || location.pathname.startsWith('/farm/'))) return <CowLoader label="Loading Farm..." fullPage />;
  if (loading) return <div className="p-10 text-center text-[#304f41]" role="status">Preparing your modules...</div>;
  if (!user) return <Navigate to="/login" replace />;
  if (startupError) return <div className="p-10 text-center"><p role="alert">{startupError}</p><button className="m-3 rounded-lg bg-[#083c2f] px-5 py-2 text-white" onClick={retryStartup}>Retry</button><button onClick={logout}>Sign out</button></div>;
  return children;
}

function HomeRedirect() {
  const { user } = useAuth();
  return <Navigate to={user ? '/' : '/login'} replace />;
}

export default function App() {
  return (
    <AuthProvider>
      <Suspense fallback={<CowLoader label="Loading..." fullPage />}><Routes>
        <Route path="/" element={<Protected><ModuleSelect /></Protected>} />
        <Route path="/farm" element={<Protected><AppLayout /></Protected>}>
          <Route index element={<Dashboard />} />
          <Route path="animals" element={<Animals />} />
          <Route path="animals/new" element={<AddAnimal />} />
          <Route path="animals/:id" element={<AnimalDetails />} />
          <Route path="pregnancy" element={<Pregnancy />} />
          <Route path="expenses" element={<Expenses />} />
          <Route path="feed" element={<Feed />} />
          <Route path="medicine" element={<Medicine />} />
          <Route path="sales" element={<Sales />} />
          <Route path="profit-calculator" element={<ProfitCalculator />} />
          <Route path="reports" element={<Reports />} />
          <Route path="settings" element={<Settings />} />
        </Route>
        <Route path="/crops" element={<Protected><AppLayout /></Protected>}>
          <Route index element={<Crops />} />
          <Route path="reports" element={<CropReports />} />
          <Route path=":seasonId" element={<CropDashboard />} />
        </Route>
        <Route path="/dairy" element={<Protected><AppLayout /></Protected>}>
          <Route index element={<Dairy />} />
          <Route path=":supplierId" element={<DairySupplier />} />
        </Route>
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />
        <Route path="*" element={<HomeRedirect />} />
      </Routes></Suspense>
    </AuthProvider>
  );
}
