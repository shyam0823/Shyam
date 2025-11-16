// SidebarOnlyLayout.jsx
import React from 'react';
import SideBar  from "./lobbie/SideBar.jsx";
import { Outlet } from 'react-router-dom';

function SidebarOnlyLayout() {
  return (
    <div style={{ display: 'flex', height: '100vh' }}>
      <SideBar />
      <div style={{ flex: 1, background: "#f7f7f7" }}>
        <Outlet />
      </div>
    </div>
  );
}

export default SidebarOnlyLayout;
