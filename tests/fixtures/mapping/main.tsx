import React from "react";
import { createRoot } from "react-dom/client";
import { Row } from "./Row.jsx";
import { Heading } from "./Heading.js";
import { Label } from "./Label.ts";
import { Vendor } from "./Vendor.jsx";
import { Transformed } from "./Transformed.jsx";
import "./styles.css";
function Demo() {
  return (
    <main>
      <Heading />
      <Label />
      <div id="unique" className="card">
        Unique
      </div>
      <section id="container">
        <button>Inherited</button>
      </section>
      <Vendor />
      <Transformed />
      {Array.from({ length: 20 }, (_, index) => (
        <Row key={index} index={index} />
      ))}
    </main>
  );
}
createRoot(document.getElementById("root")!).render(<Demo />);
