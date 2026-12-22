import { Route, Routes } from 'react-router-dom'
import { GuestRoute, HomeRedirect, ProtectedRoute } from './auth/ProtectedRoute'
import { Layout } from './components/Layout'
import { AppointmentsPage } from './pages/AppointmentsPage'
import { DashboardLayout } from './pages/dashboard/DashboardLayout'
import { InsightsPage } from './pages/dashboard/InsightsPage'
import { PatientHistoryPage } from './pages/dashboard/PatientHistoryPage'
import { SchedulePage } from './pages/dashboard/SchedulePage'
import { DoctorPage } from './pages/DoctorPage'
import { DoctorsPage } from './pages/DoctorsPage'
import { LoginPage } from './pages/LoginPage'
import { NotFoundPage } from './pages/NotFoundPage'
import { RacePage } from './pages/RacePage'
import { RegisterPage } from './pages/RegisterPage'

export default function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<HomeRedirect />} />
        <Route path="/race" element={<RacePage />} />
        <Route element={<GuestRoute />}>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
        </Route>
        <Route element={<ProtectedRoute role="PATIENT" />}>
          <Route path="/doctors" element={<DoctorsPage />} />
          <Route path="/doctors/:id" element={<DoctorPage />} />
          <Route path="/appointments" element={<AppointmentsPage />} />
        </Route>
        <Route element={<ProtectedRoute role="DOCTOR" />}>
          <Route path="/dashboard" element={<DashboardLayout />}>
            <Route index element={<SchedulePage />} />
            <Route path="insights" element={<InsightsPage />} />
            <Route path="patients/:id" element={<PatientHistoryPage />} />
          </Route>
        </Route>
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  )
}
