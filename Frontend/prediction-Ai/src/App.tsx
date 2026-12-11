import './App.css'
import { Routes, Route, Navigate } from 'react-router-dom'

import { AuthProvider } from './context/AuthContext'
import { ProtectedRoute, GuestRoute } from './components/ProtectedRoute'

import Header from './nav/Header'
import HomePage from './Pages/HomePage'
import Results from './Pages/Results'
import Postprediction from './Pages/Postprediction'
import AdminDashboard from './Admin/AdminDashboard'
import Login from './auth/Login'
import Register from './auth/Register'
import ForgotPassword from './auth/ForgotPassword'
import PitchOracle from "./Pages/PitchOracle";
// ...


function App() {
  return (
    <AuthProvider>
      {/* Header shows on every page */}
      <Header />

      <Routes>
        {/* Only for logged-out users */}
        <Route element={<GuestRoute />}>
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />
          <Route path="/forgot-password" element={<ForgotPassword />} />
          
        </Route>

        {/* Any logged-in user */}
        <Route element={<ProtectedRoute />}>
          <Route path="/" element={<HomePage />} />
          <Route path="/results" element={<Results />} />
        </Route>

        {/* Admins only */}
        <Route element={<ProtectedRoute adminOnly />}>
          <Route path="/admin" element={<AdminDashboard />} />
          <Route path="/oracle" element={<PitchOracle />} />
          <Route path="/admin/post-prediction" element={<Postprediction />} />
        </Route>

        {/* Unknown address: Home, or Login if logged out */}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </AuthProvider>
  )
}

export default App