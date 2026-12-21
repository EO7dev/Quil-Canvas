import React, { useState } from "react";
import { createRoot } from "react-dom/client";
import { Card } from "./Card.jsx";
import { Card as Other } from "./other.jsx";
import { Unmapped } from "./Unmapped.jsx";
import "./scope.css";

const page = location.pathname.split("/")[1];
const flags = new URLSearchParams(location.search);
const styles = flags.has("module") ? await import("./card.module.css") : null;
if (flags.has("generated")) {
  const sheet = document.createElement("style");
  sheet.textContent = ".unrelated { color: blue }";
  document.head.appendChild(sheet);
}

function Billing() {
  return (
    <>
      <Card id="b1" />
      <Card id="b2" />
      <Card id="b3" override={flags.has("override")} />
      {flags.has("hidden") && (
        <div hidden>
          <Card id="latent" />
        </div>
      )}
    </>
  );
}
function Reports() {
  return (
    <>
      <Card id="r1" />
      <Card id="r2" />
    </>
  );
}
function Label() {
  return <button>Duplicate</button>;
}
function Layout() {
  const [count, setCount] = useState(0);
  return (
    <>
      <header>Workspace</header>
      <main id={page}>
        {page === "billing" ? <Billing /> : <Reports />}
        <Other />
        <div id="probe" key={count}>
          Probe
        </div>
        <button id="remount" onClick={() => setCount(count + 1)}>
          Count {count}
        </button>
        <div id="alias">Alias</div>
        {styles && (
          <div id="module" className={styles.default.card}>
            Module
          </div>
        )}
        <Unmapped />
        <Label />
        <Label />
        {Array.from({ length: 20 }, (_, i) => (
          <section key={i}>Invoice</section>
        ))}
      </main>
    </>
  );
}
createRoot(document.getElementById("root")).render(<Layout />);
