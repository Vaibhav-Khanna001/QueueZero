import { Route, Routes } from 'react-router-dom'
import { HomeRedirect } from './auth/ProtectedRoute'
import { Layout } from './components/Layout'
import { NotFoundPage } from './pages/NotFoundPage'

export default function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<HomeRedirect />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  )
}
