import React from "react";
import { createRoot } from "react-dom/client";

function App() {
  return <main><h1>Incident Tracker</h1><p>Application setup in progress.</p></main>;
}

createRoot(document.getElementById("root")).render(
  <React.StrictMode><App /></React.StrictMode>
);
