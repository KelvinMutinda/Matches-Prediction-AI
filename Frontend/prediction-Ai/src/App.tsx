

import './App.css'
import {Routes, Route} from 'react-router-dom'
import HomePage from './Pages/HomePage'
import Header from './nav/Header'
import Login from './auth/Login'
import Register from './auth/Register'
import ForgotPassword from './auth/ForgotPassword'
import Postprediction from './Pages/Postprediction'

function App() {
  return (
    <Routes>
      <Route path="/" element={<HomePage/>}/>
      <Route path="/header" element={<Header/>}/>
      <Route path="/auth/Login" element={<Login/>}/>
      <Route path="/auth/Register" element={<Register/>}/>
      <Route path="/auth/Forgot-password" element={<ForgotPassword/>}/>
      <Route path="/add/predictions" element={<Postprediction/>}/>
    </Routes>
  )
}

export default App
