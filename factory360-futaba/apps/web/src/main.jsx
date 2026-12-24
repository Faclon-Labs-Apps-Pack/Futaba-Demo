import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import './styles.css';
import { AppProvider, useApp } from './state.jsx';
import { Layout, homeFor } from './components/layout.jsx';
import Login from './pages/Login.jsx';
import Exec from './pages/Exec.jsx';
import Oee from './pages/Oee.jsx';
import Quality from './pages/Quality.jsx';
import Rework from './pages/Rework.jsx';
import Weld from './pages/Weld.jsx';
import Logbook from './pages/Logbook.jsx';
import Setup from './pages/Setup.jsx';

function Root() {
  const { user, booting, config } = useApp();
  if (booting) return <div className="loading">Starting Factory360…</div>;
  if (!user || !config) return <Routes><Route path="*" element={<Login />} /></Routes>;
  return <Routes><Route element={<Layout />}>
    <Route path="/exec" element={<Exec />} />
    <Route path="/oee/:tab" element={<Oee />} />
    <Route path="/quality/:tab" element={<Quality />} />
    <Route path="/rework/:tab" element={<Rework />} />
    <Route path="/weld/:tab" element={<Weld />} />
    <Route path="/logbook/:tab" element={<Logbook />} />
    <Route path="/logbook/:tab/:id" element={<Logbook />} />
    <Route path="/setup/:tab" element={<Setup />} />
    <Route path="*" element={<Navigate to={homeFor(user)} replace />} />
  </Route></Routes>;
}
ReactDOM.createRoot(document.getElementById('root')).render(<React.StrictMode><AppProvider><BrowserRouter><Root /></BrowserRouter></AppProvider></React.StrictMode>);
